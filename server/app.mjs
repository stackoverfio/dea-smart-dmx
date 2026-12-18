import { liveChangeError, liveShows } from './live-lock.mjs'
import http from 'node:http'
import https from 'node:https'
import { Worker } from 'node:worker_threads'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { execFile } from 'node:child_process'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve, dirname, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { openStorage } from './storage.mjs'
import { liveStream } from './live-stream.mjs'
import { upgrade } from './socket.mjs'
import { requireThat, validateConfig, autoAddress, reserveSmokeShortcut } from './model.mjs'
import { updateLegacyCatalog } from './catalog.mjs'
import { importers } from './fixture.mjs'
import { applyShowAction, capturesLive, guidedPatch, makeGuidedShow } from './shows.mjs'
import { fixturesFromPlan, planPatch } from './patch.mjs'
import { updatePatchDefaults } from './patch-defaults.mjs'
import { inspectLink, HostMonitor, djLinkAdapter } from './host-monitor.mjs'
import { PioneerMidi } from './pioneer-midi.mjs'
import { installedVersion, OtaController } from './ota.mjs'
import { PcOta } from './pc-ota.mjs'
import { makePassword, matchesPassword, PasswordBusyError, sameSecret, validPassword } from './password.mjs'
import { SessionStore, SESSION_DAYS, MAX_SESSIONS, publicId, cleanIp } from './sessions.mjs'
import { recoveryForBoot } from './show-recovery.mjs'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../public')
const data=resolve(process.env.DMX_DATA??'data')
await mkdir(data,{recursive:true})
const secretFile=resolve(data,'access-key')
try{await writeFile(secretFile,randomBytes(18).toString('base64url')+'\n',{flag:'wx',mode:0o600})}
catch(error){if(error.code!=='EEXIST') throw error}
const accessKey=(await readFile(secretFile,'utf8')).trim()
if(accessKey.length<16) throw new Error('Chiave di accesso non valida')
const secure=Boolean(process.env.DMX_TLS_CERT&&process.env.DMX_TLS_KEY)
if(Boolean(process.env.DMX_TLS_CERT)!==Boolean(process.env.DMX_TLS_KEY)) throw new Error('Configurare entrambi i file TLS')
const storage=openStorage(resolve(data,'controller.sqlite'))
let {config,revision}=storage.load()
updatePatchDefaults(config)
// Ultimi eventi del journal, per la sezione Sviluppatore delle impostazioni.
const recentLogs=[]
const remember=entry=>{recentLogs.push(entry);if(recentLogs.length>150)recentLogs.shift()}
const log=(event,extras={})=>{
  const entry={time:new Date().toISOString(),event,...extras}
  console.log(JSON.stringify(entry))
  remember(entry)
}
// Il campionamento ogni 20 ms entra nella misura: si sottrae per avere il solo ritardo.
const LOOP_RESOLUTION_MS=20
const loopDelay=monitorEventLoopDelay({resolution:LOOP_RESOLUTION_MS})
loopDelay.enable()
function eventLoopStats(){
  const ms=value=>Number.isFinite(value)?Math.max(0,Math.round((value/1e6-LOOP_RESOLUTION_MS)*100)/100):null
  const stats={mean:ms(loopDelay.mean),p99:ms(loopDelay.percentile(99)),max:ms(loopDelay.max)}
  loopDelay.reset()
  return stats
}
const sessions=new SessionStore(storage), clients=new Map(), pending=new Map(), limits=new Map(), clientLogs=new Map()
const currentPasswordHash=()=>storage.password()?.hash??null
let knownPasswordHash=currentPasswordHash()
const authStatus=()=>({passwordConfigured:currentPasswordHash()!==null})
const sessionToken=req=>req.headers.cookie?.match(/(?:^|;\s*)dmx_session=([\w-]+)/)?.[1]
const connectedSessions=()=>new Set([...clients.values()].map(c=>c.session))
// La sessione scade solo dopo N giorni senza uso e mai finché il dispositivo è collegato.
const signed=req=>{
  const session=sessions.find(sessionToken(req))
  const now=Date.now()
  if(!session||sessions.expired(session,now,connectedSessions().has(session.id))||
    session.passwordHash!==null&&session.passwordHash!==currentPasswordHash())return null
  sessions.touch(session,now,req.socket.remoteAddress)
  return session.id
}
// Il cookie dura quanto consentito dai browser: la scadenza vera la decide il server.
const sessionCookie=token=>'dmx_session='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=34560000'+secureCookie
function disconnectSession(id) {
  sessions.remove(id)
  for(const c of clients.values()) if(c.session===id)c.socket.close(1008)
}
function devices(current) {
  const connected=new Map()
  const latency=new Map()
  for(const c of clients.values()){
    connected.set(c.session,(connected.get(c.session)??0)+1)
    if(manager&&c.socket.latency()!==null)latency.set(c.session,c.socket.latency())
  }
  return {sessionDays:sessions.days,sessionDayOptions:SESSION_DAYS,devices:[...sessions.items.values()]
    .sort((a,b)=>b.lastSeen-a.lastSeen)
    .map(s=>({id:publicId(s.id),name:s.name,agent:s.agent,ip:s.ip,created:s.created,lastSeen:s.lastSeen,
      ...(manager?{latency:latency.get(s.id)??null}:{}),
      connections:connected.get(s.id)??0,current:s.id===current,password:s.passwordHash!==null}))}
}
async function authenticate(candidate,ip,record=storage.password()) {
  if(sameSecret(candidate,accessKey)){
    limits.delete(ip)
    return {passwordHash:null}
  }
  const now=Date.now()
  const prior=limits.get(ip)
  const attempt=prior?.until>now?prior:{count:0,until:now+60000}
  if(attempt.count>=8)throw new PasswordBusyError()
  attempt.count++
  limits.set(ip,attempt)
  if(!await matchesPassword(candidate,record) || record.hash!==currentPasswordHash())return null
  attempt.count--
  return {passwordHash:record.hash}
}
const allowedOrigin=req=>!req.headers.origin || req.headers.origin===(secure?'https://':'http://')+req.headers.host
const secureCookie=secure?'; Secure':''
function json(res,code,payload,headers={}) {
  res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers})
  res.end(JSON.stringify(payload))
}
async function body(req,maxBytes=4*1024*1024) {
  requireThat(req.headers['content-type']?.split(';')[0]==='application/json','Richiesto application/json')
  let size=0, parts=[]
  for await (const chunk of req) {
    size+=chunk.length
    if(size>maxBytes) throw new Error('Richiesta troppo grande')
    parts.push(chunk)
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'))
}
let lastStatus=performance.now(), latest=null, live=false, shutting=false, serial=0, modeChange=false
let latestFrames=new Map()
const dmxFrames=()=>Object.fromEntries([...latestFrames].map(([universe,slots])=>[universe,Array.from(slots)]))
// Una sola vista di controllo: la Live. Il desk resta per compatibilità con i client già aperti.
let desk={view:'live2',revision:0}
const installedPi=process.platform==='linux'&&data==='/var/lib/smart-dmx'
const powerDirectory='/run/smart-dmx-power'
const bootId=installedPi?await readFile('/proc/sys/kernel/random/boot_id','utf8').then(value=>value.trim()).catch(()=>null):null
let recoveryEnabled=Boolean(bootId)&&storage.setting('recoveryEnabled')==='true'
let recovered=null, powerPending=false
if(recoveryEnabled){
  try{
    recovered=recoveryForBoot(JSON.parse(String(storage.setting('recoveryState')??'null')),bootId,revision,config.active)
  }catch(error){log('recovery_read_error',{message:error.message})}
}
const hostControls=()=>({power:installedPi&&process.env.RUNTIME_DIRECTORY===powerDirectory,
  recoveryAvailable:Boolean(bootId),recoveryEnabled,powerPending})
let recoveryGuard=recovered?.live===true&&!config.projects[config.active].settings.broadcast
function saveRecovery(state,stateRevision){
  if(recoveryEnabled&&stateRevision===revision&&state?.projectId===config.active){
    storage.setSetting('recoveryState',JSON.stringify({version:1,bootId,revision,state}))
  }
}
// Solo status e host si possono perdere: il successivo li sostituisce. Gli altri messaggi chiudono un client troppo lento.
const push=(type,value)=>{
  let wire
  const droppable=type==='status'||type==='host'
  for(const c of clients.values()){
    if(c.stream){
      if(type==='status'){
        const packet=c.stream.next(value,performance.now(),c.detail)
        if(packet){
          if(c.monitor)packet.frames=dmxFrames()
          c.socket.send(JSON.stringify(packet))
        }
        continue
      }
      if(type==='pioneerMidi'&&!c.detail)continue
      if(type==='host'&&!c.detail){
        if(value.at-c.hostAt<10000)continue
        c.hostAt=value.at
      }
    }
    wire??=JSON.stringify({type,value})
    if(type==='pioneerMidi')c.socket.sendLatest(wire)
    else c.socket.send(wire,droppable)
  }
}
// Schermo locale (kiosk): accesso senza password solo da 127.0.0.1 e con il token che legge l'utente del kiosk.
// Il file del token esiste solo se il kiosk è attivato; senza file la pagina rimanda al login normale.
const KIOSK_NAME='Schermo locale'
// Vero solo per la sessione dello schermo collegato al Pi: decide overlay e comandi che hanno senso lì.
const localScreen=(id,req)=>{const s=sessions.items.get(id);return Boolean(s&&s.name===KIOSK_NAME&&s.passwordHash===null&&loopback(req.socket.remoteAddress))}
const loopback=ip=>/^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(String(ip??''))
let desktopTicket='', desktopSession='', manager=null
export function installDesktop(instance){
  manager=instance
  instance.attach(handler,handleUpgrade,command=>dispatch({ ...command,type:'desktopRoute' },null))
}
const localDesktop=req=>manager&&loopback(req.socket.remoteAddress)&&req.socket.localAddress==='127.0.0.1'&&
  req.headers.host==='127.0.0.1:'+req.socket.localPort
export function issueDesktopTicket(){
  desktopTicket=randomBytes(32).toString('base64url')
  const timer=setTimeout(()=>{desktopTicket=''},60000)
  timer.unref()
  return desktopTicket
}
async function kioskToken(){
  const file=process.env.DMX_KIOSK_TOKEN
  if(!file)return null
  const token=(await readFile(file,'utf8').catch(()=>'')).trim()
  return token.length>=16?token:null
}
async function kioskLogin(req,res){
  const done=headers=>{res.writeHead(303,{Location:manager?'/desktop/':'/','Cache-Control':'no-store',...headers});res.end()}
  if(!manager&&signed(req)){done();return}
  if(manager&&!localDesktop(req)){json(res,403,{});return}
  const host=String(req.headers.host??'').replace(/:\d+$/,'')
  const candidate=new URL(req.url,'http://local').searchParams.get('t')??''
  const local=loopback(req.socket.remoteAddress)&&(host==='127.0.0.1'||host==='localhost')
  const token=local?(desktopTicket||await kioskToken()):null
  if(!token||!sameSecret(candidate,token)){
    if(token||candidate)log('kiosk_login_refused',{ip:cleanIp(req.socket.remoteAddress)})
    done();return
  }
  desktopTicket=''
  // Una sola sessione per lo schermo locale: ogni riavvio del browser sostituisce la precedente.
  for(const s of [...sessions.items.values()])if(s.name===KIOSK_NAME&&s.passwordHash===null)disconnectSession(s.id)
  refreshSessions()
  if(sessions.size>=MAX_SESSIONS){const oldest=sessions.oldest();if(oldest)sessions.remove(oldest.id)}
  const {token:value,session}=sessions.create({passwordHash:null,ip:req.socket.remoteAddress,agent:req.headers['user-agent']})
  session.name=KIOSK_NAME
  if(manager)desktopSession=session.id
  sessions.update(session)
  log('kiosk_login')
  done({'Set-Cookie':sessionCookie(value)})
}
function refreshSessions(now=Date.now()) {
  const hash=currentPasswordHash()
  const connected=connectedSessions()
  for(const s of [...sessions.items.values()]) {
    if(connected.has(s.id))sessions.touch(s,now)
    else if(sessions.expired(s,now,false) || s.passwordHash!==null && s.passwordHash!==hash)sessions.remove(s.id)
  }
  for(const c of clients.values()) if(!sessions.get(c.session)) c.socket.close(1008)
  if(hash!==knownPasswordHash){
    knownPasswordHash=hash
    push('auth',{passwordConfigured:hash!==null})
  }
}
const worker=new Worker(new URL('./worker.mjs',import.meta.url),{workerData:{config,revision,recoveryEnabled,recovered}})
const hostMonitor=new HostMonitor(data)
const midi=new PioneerMidi(status=>{
  if(shutting)return
  push('pioneerMidi',status)
  worker.postMessage({type:'pioneerMidi',value:status})
},process.platform==='linux')
const selectMidi=()=>midi.select(config.projects[config.active].djLink?.midiInput??'')
selectMidi()
let installingWindows=false
const ota=process.platform==='win32'&&process.env.DMX_DESKTOP==='1'&&process.arch==='x64'?
  new PcOta(data,'windows-v'+installedVersion,()=>{if(!shutting){installingWindows=true;stop()}}):new OtaController(data,installedPi)
let otaStarting=false, otaWire=''
function pushUpdates(){
  const status=ota.status(), wire=JSON.stringify(status)
  if(otaWire!==wire){otaWire=wire;push('updates',status)}
}
let updateLockHeld=false
async function releaseUpdateLock(){
  if(!updateLockHeld)return
  await dispatch({type:'releaseUpdate'})
  updateLockHeld=false
}
async function sampleUpdates(){
  await ota.refresh()
  if(shutting)return
  // Rilascia il blocco di Live se l'aggiornamento è fallito o se un rilascio precedente non è riuscito.
  if(updateLockHeld&&!otaStarting&&!['pending','installed'].includes(ota.job?.state))await releaseUpdateLock()
  pushUpdates()
}
const otaTimer=setInterval(()=>sampleUpdates().catch(error=>log('ota_error',{message:error.message})),5000)
let hostTimer
async function sampleHost(){
  void midi.sample()
  try{
    const reading=await hostMonitor.sample(config.projects[config.active].settings)
    if(shutting)return
    push('host',reading)
    worker.postMessage({type:'hostInterfaces',interfaces:reading.interfaces})
  }catch(error){
    if(!shutting)log('host_metrics_error',{message:error.message})
  }finally{
    if(!shutting)hostTimer=setTimeout(sampleHost,2200)
  }
}
sampleHost()
worker.on('message',m=>{
  if(m.type==='status'){
    latest=m.data
    recoveryGuard=m.data.recoveryPending===true
    latestFrames=m.frames
    // Lo stato Live segue il worker: un timeout sul comando di modalità non deve far credere di essere in simulazione.
    if(!modeChange)live=m.data.net?.mode==='live'
    lastStatus=performance.now()
    push('status',latest)
    const monitors=[...clients.values()].filter(client=>client.monitor&&!client.stream)
    if(monitors.length){
      const wire=JSON.stringify({type:'dmxFrames',value:dmxFrames()})
      for(const client of monitors)client.socket.send(wire,true)
    }
  } else if(m.type==='log'){
    if(m.entry&&typeof m.entry==='object')remember(m.entry)
  } else if(m.type==='recoveryState'){
    try{saveRecovery(m.state,m.revision)}catch(error){log('recovery_write_error',{message:error.message})}
  } else if(m.type==='fault'){
    log('engine_fault',{message:m.message,count:m.count,stack:m.stack})
  } else if(m.type==='result'){
    const command=pending.get(m.id)
    if(command){
      pending.delete(m.id)
      clearTimeout(command.timer)
      if(m.error) command.reject(new Error(m.error))
      else command.resolve(m.result)
    }
  }
})
worker.on('error',error=>log('engine_error',{message:error.message}))
worker.on('exit',code=>{if(!shutting){log('engine_exit',{code});process.exit(1)}})
const watchdog=setInterval(()=>{
  if(!shutting && performance.now()-lastStatus>4500){
    log('watchdog_timeout');process.exit(1)
  }
  const now=Date.now()
  refreshSessions(now)
  for(const [ip,l] of limits) if(l.until<now)limits.delete(ip)
},1000)
function dispatch(command,client) {
  return new Promise((resolve,reject)=>{
    const id=++serial
    const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Motore senza risposta'))},2000)
    pending.set(id,{resolve,reject,timer})
    worker.postMessage({type:'command',id,command,client})
  })
}
const snapshot=()=>({config,revision,auth:authStatus(),desk,hostControls:hostControls(),liveShows:liveShows(config)})
function replace(c,expected,restore=false) {
  requireThat(!powerPending,'Spegnimento o riavvio in corso')
  requireThat(!modeChange,'Attendere il cambio della modalità')
  requireThat(expected===revision,'Configurazione modificata in un altro client. Ricaricare prima di salvare.')
  validateConfig(c)
  reserveSmokeShortcut(c)
  const selected=c.projects[c.active].djLink
  const previous=config.projects[config.active].djLink
  if((selected?.interface||selected?.interfaceMac)&&
      (selected.interface!==previous?.interface||selected.interfaceMac!==previous?.interfaceMac)){
    const adapter=djLinkAdapter(selected,hostMonitor.reading?.interfaces??[])
    requireThat(!adapter||adapter.eligible,'Seleziona un adattatore Ethernet USB dedicato a Pro DJ Link.')
  }
  updateLegacyCatalog(c)
  updatePatchDefaults(c,config)
  if(live||recoveryGuard){
    const error=liveChangeError(config,c,{restore,recovery:recoveryGuard})
    requireThat(!error,error??'')
  }
  requireThat(storage.save(c,revision),'Revisione del database non più attuale')
  config=c; revision++
  selectMidi()
  worker.postMessage({type:'config',config,restore,revision})
  // Un solo snapshot per notifica e risposta: liveShows e lo stato host si calcolano una volta.
  const result=snapshot()
  push('config',result)
  return result
}
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'}
async function handle(req,res) {
  const path=new URL(req.url,'http://local').pathname
  const method=req.method
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
  if(manager&&path.startsWith('/desktop/')){
    if(!localDesktop(req)||!desktopSession||signed(req)!==desktopSession||!allowedOrigin(req)){
      json(res,403,{error:'Manager disponibile solo nella finestra locale.'});return
    }
    if(path==='/desktop/state'){
      if(method==='POST'){
        requireThat(req.headers.origin==='http://'+req.headers.host,'Origine non autorizzata')
        const change=await body(req,4096)
        requireThat(!shutting&&signed(req)===desktopSession,'Sessione terminata')
        await manager.change(change)
      }else requireThat(method==='GET','Metodo non consentito')
      const {ip,broadcast,rate}=config.projects[config.active].settings
      json(res,200,{...manager.status(),version:installedVersion,hz:latest?.hz,late:latest?.late,
        net:latest?.net,route:latest?.desktopRoute,blackout:latest?.blackout,ip,broadcast,rate,
        devices:devices(desktopSession).devices});return
    }
    if(method==='GET'){
      const file=await manager.asset(path)
      if(file){res.writeHead(200,{'Content-Type':file.type,'Cache-Control':'no-store'});res.end(file.content);return}
    }
    json(res,404,{});return
  }
  if(path==='/health' && method==='GET'){json(res,latest?200:503,{ok:Boolean(latest)});return}
  // Per la pagina di avvio del kiosk (file://), che non può leggere JSON da un'altra origine: un'immagine carica solo a motore pronto.
  if(path==='/health.svg' && method==='GET'){
    res.writeHead(latest?200:503,{'Content-Type':'image/svg+xml','Cache-Control':'no-store'})
    res.end('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');return
  }
  if(path==='/kiosk' && method==='GET'){await kioskLogin(req,res);return}
  if(path.startsWith('/api/')){
    if(!allowedOrigin(req)){json(res,403,{error:'Origine non autorizzata'});return}
    if(path==='/api/login' && method==='POST'){
      const {key}=await body(req,4096)
      const paired=manager&&!localDesktop(req)&&manager.consume(key)
      const identity=paired?{passwordHash:currentPasswordHash()}:await authenticate(key,req.socket.remoteAddress)
      if(!identity){json(res,401,{error:'Password o chiave del server errata'});return}
      refreshSessions()
      if(sessions.size>=MAX_SESSIONS){
        if(manager||identity.passwordHash!==null){json(res,429,{error:'Troppe sessioni attive'});return}
        const oldest=sessions.oldest()
        if(oldest)sessions.remove(oldest.id)
        refreshSessions()
      }
      const {token}=sessions.create({passwordHash:identity.passwordHash,ip:req.socket.remoteAddress,agent:req.headers['user-agent']})
      json(res,200,{ok:true},{'Set-Cookie':sessionCookie(token)})
      return
    }
    const session=signed(req)
    if(!session){json(res,401,{error:'Accesso richiesto'});return}
    if(path==='/api/client-log' && method==='POST'){
      // Diagnostica dai dispositivi (errori dell'interfaccia, chiusure del WebSocket) nel journal del Pi.
      const input=await body(req,2048)
      const now=Date.now(), last=clientLogs.get(session)??{at:now,count:0}
      if(now-last.at>60000){last.at=now;last.count=0}
      if(++last.count<=20){
        clientLogs.set(session,last)
        log('client',{session:session.slice(0,8),ip:req.socket.remoteAddress,kind:String(input?.kind??'').slice(0,40),
          detail:String(input?.detail??'').slice(0,600),agent:String(req.headers['user-agent']??'').slice(0,160)})
      }
      json(res,200,{ok:true});return
    }
    if(path==='/api/auth/password' && method==='PUT'){
      const {current,password}=await body(req,4096)
      requireThat(validPassword(password),'Usa una password da 12 a 128 caratteri')
      requireThat(!sameSecret(password,accessKey),'Scegli una password diversa dalla chiave del server')
      const previous=storage.password()
      const identity=await authenticate(current,req.socket.remoteAddress,previous)
      if(!identity){json(res,401,{error:'Password attuale o chiave del server errata'});return}
      const record=await makePassword(password)
      if(signed(req)!==session){json(res,401,{error:'Sessione terminata'});return}
      requireThat(storage.setPassword(record,previous?.hash??null),'La password è cambiata in un altro client. Riprova.')
      const caller=sessions.get(session)
      if(caller.passwordHash!==null){caller.passwordHash=record.hash;sessions.update(caller)}
      refreshSessions()
      log('password_updated')
      json(res,200,authStatus())
      return
    }
    if(path==='/api/config' && method==='GET'){json(res,200,{...snapshot(),stream:1});return}
    if(path==='/api/host' && method==='GET'){json(res,200,hostMonitor.reading);return}
    if(path==='/api/host/recovery' && method==='PUT'){
      const {enabled,confirm}=await body(req,1024)
      requireThat(bootId&&!powerPending,'Ripristino non disponibile')
      requireThat(typeof enabled==='boolean'&&(!enabled||confirm===true),'Conferma il ripristino automatico')
      recoveryEnabled=enabled
      storage.setSetting('recoveryEnabled',enabled)
      if(!enabled)storage.setSetting('recoveryState','')
      await dispatch({type:'hostRecovery',enabled})
      push('hostControls',hostControls())
      json(res,200,hostControls());return
    }
    if(path==='/api/host/recovery/cancel' && method==='POST'){
      requireThat(!powerPending,'Spegnimento o riavvio in corso')
      await dispatch({type:'cancelRecovery'})
      json(res,200,{ok:true});return
    }
    if(path==='/api/host/terminal' && method==='POST'){
      // Solo dallo schermo del Pi: porta il monitor sul terminale (tty2), l'interfaccia resta aperta su tty7.
      requireThat(localScreen(session,req),'Il terminale si apre solo dallo schermo collegato al Raspberry Pi')
      requireThat(hostControls().power,'Disponibile dall’installazione Raspberry Pi')
      await new Promise((resolve,reject)=>execFile('/usr/bin/systemctl',['is-active','--quiet','smart-dmx-terminal.path'],{timeout:1500},
        error=>error?reject(new Error('Servizio del terminale non attivo: reinstalla la versione sul Pi')):resolve(undefined)))
      await writeFile(resolve(powerDirectory,'terminal'),'',{mode:0o600}).catch(error=>{if(error.code!=='EEXIST')throw error})
      log('host_terminal')
      json(res,202,{ok:true});return
    }
    if(path==='/api/host/power' && method==='POST'){
      const {action,confirm}=await body(req,1024)
      requireThat(hostControls().power,'Comandi di alimentazione disponibili dall’installazione Raspberry Pi')
      requireThat(confirm===true&&['poweroff','reboot'].includes(action),'Conferma lo spegnimento o il riavvio')
      requireThat(!powerPending&&!otaStarting&&!updateLockHeld&&ota.job?.state!=='pending','Spegnimento, riavvio o aggiornamento già in corso')
      powerPending=true
      try{
        await new Promise((resolve,reject)=>execFile('/usr/bin/systemctl',
          ['is-active','--quiet','smart-dmx-power@'+action+'.path'],{timeout:1500},error=>{
            if(error)reject(new Error('Servizio di alimentazione non attivo sul Raspberry Pi'))
            else resolve(undefined)
          }))
        const checkpoint=await dispatch({type:'preparePower'})
        saveRecovery(checkpoint.state,checkpoint.revision)
        await writeFile(resolve(powerDirectory,action),'',{flag:'wx',mode:0o600})
      }catch(error){
        powerPending=false
        await dispatch({type:'releasePower'}).catch(()=>{})
        throw error
      }
      log('host_power',{action})
      // Tutti i dispositivi collegati mostrano la schermata di riavvio o spegnimento invece di "connessione persa".
      push('hostPower',{action})
      push('hostControls',hostControls())
      json(res,202,{ok:true});return
    }
    if(path==='/api/updates' && method==='GET'){json(res,200,ota.status());return}
    if(ota instanceof PcOta&&path.startsWith('/api/updates')){
      if(session!==desktopSession||!localDesktop(req)){json(res,403,{error:'Usa il Desktop Manager locale'});return}
      requireThat(path!=='/api/updates/package','Usa una release firmata per questo PC')
      if(path==='/api/updates/check'&&method==='POST'){
        requireThat(!otaStarting&&ota.job?.state!=='pending','Aggiornamento in corso')
        if(Date.now()-ota.checkedAt>30000)ota.checkedAt=0
        ota.refresh().then(pushUpdates).catch(error=>log('ota_error',{message:error.message}))
        json(res,200,ota.status());return
      }
    }
    if(path==='/api/updates/package' && method==='PUT'){
      requireThat(req.headers['content-type']?.split(';')[0]==='application/octet-stream','Richiesto application/octet-stream')
      requireThat(!powerPending&&!otaStarting&&ota.job?.state!=='pending','Aggiornamento, spegnimento o riavvio già in corso')
      requireThat(!modeChange&&!live,'Spegni Art-Net prima di caricare un aggiornamento')
      const expected=req.headers['x-installer-sha256']?String(req.headers['x-installer-sha256']).toLowerCase():null
      let name=''
      try{name=decodeURIComponent(String(req.headers['x-installer-name']??''))}catch{}
      const upload=ota.receive(req,{length:Number(req.headers['content-length']),expected,name})
      pushUpdates()
      try{await upload}finally{pushUpdates()}
      log('ota_upload',{version:ota.upload?.version,sha256:ota.upload?.sha256,verified:ota.upload?.verified})
      json(res,200,ota.status());return
    }
    if(path==='/api/updates/package' && method==='DELETE'){
      await ota.discard()
      pushUpdates()
      json(res,200,ota.status());return
    }
    if(path==='/api/updates/channel' && method==='PUT'){
      const {channel}=await body(req,512)
      requireThat(!otaStarting,'Aggiornamento in corso')
      await ota.setChannel(channel)
      log('ota_channel',{channel:ota.channel})
      pushUpdates()
      ota.refresh().then(pushUpdates).catch(error=>log('ota_error',{message:error.message}))
      json(res,200,ota.status());return
    }
    if(path==='/api/updates' && method==='POST'){
      const {tag,sha256,older}=await body(req,4096)
      requireThat(!powerPending&&!otaStarting&&ota.job?.state!=='pending','Aggiornamento, spegnimento o riavvio già in corso')
      requireThat(!modeChange&&!live,'Spegni Art-Net prima di aggiornare')
      otaStarting=true
      try{
        await dispatch({type:'prepareUpdate'})
        updateLockHeld=true
        if(typeof sha256==='string')await ota.scheduleUpload(sha256)
        else await ota.schedule(tag,{older:older===true})
        pushUpdates()
        json(res,202,ota.status())
      }catch(error){
        await releaseUpdateLock().catch(release=>log('ota_release_error',{message:release.message}))
        throw error
      }finally{otaStarting=false}
      return
    }
    if(path==='/api/config' && method==='PUT'){
      const input=await body(req)
      json(res,200,replace(input.config,input.revision));return
    }
    if(path==='/api/shows' && method==='POST'){
      const input=await body(req)
      requireThat(input.revision===revision,'Configurazione modificata in un altro client. Ricaricare prima di salvare.')
      if(input.action==='guided'){
        const result=makeGuidedShow(config,input)
        if(input.preview===true){json(res,200,result);return}
        const showId=result.active, activate=!live
        if(!activate)result.active=config.active
        json(res,200,{...replace(result,input.revision,activate),showId});return
      }
      const captured=capturesLive(input.action)?await dispatch({type:'captureShow'},null):null
      const next=applyShowAction(config,input.action,input,captured)
      json(res,200,replace(next,input.revision,input.action==='load'));return
    }
    if(path==='/api/shows/test' && method==='POST'){
      const input=await body(req)
      requireThat(clients.get(input.client)?.session===session,'Connessione del client non valida')
      requireThat(['start','update','renew','stop'].includes(input.action),'Azione di prova non valida')
      if(input.action==='stop'){
        json(res,200,await dispatch({type:'wizardTest',action:'stop'},input.client));return
      }
      requireThat(input.revision===revision,'Il patch è cambiato. Aggiorna il wizard.')
      requireThat(!otaStarting&&ota.job?.state!=='pending','Aggiornamento in corso')
      requireThat(!modeChange&&!live,'Spegni Art-Net dello show corrente prima di avviare la prova')
      if(input.action==='renew'){
        json(res,200,await dispatch({type:'wizardTest',action:'renew'},input.client));return
      }
      const project=guidedPatch(config,input.items,input.calibrations,true)
      const profiles=config.fixtures.filter(p=>project.patch.some(f=>f.profile===p.id)).map(({id,demo,modes})=>({id,demo,modes}))
      json(res,200,await dispatch({type:'wizardTest',action:input.action,project,profiles,point:input.point},input.client));return
    }
    if(path==='/api/dev/diagnostics' && method==='GET'){
      const peer=[...clients.values()].find(c=>c.session===session&&c.id===new URL(req.url,'http://local').searchParams.get('client'))
      const link=await inspectLink(hostMonitor.network,peer?.peer)
      const memory=process.memoryUsage()
      json(res,200,{version:installedVersion,node:process.version,pid:process.pid,uptime:Math.round(process.uptime()),
        memory:{rss:memory.rss,heapUsed:memory.heapUsed,heapTotal:memory.heapTotal},eventLoop:eventLoopStats(),
        link,clients:clients.size,sessions:sessions.size,desk,logs:recentLogs.slice(-100)})
      return
    }
    if(path==='/api/status' && method==='GET'){
      json(res,200,latest&&new URL(req.url,'http://local').searchParams.get('frames')!=='0'?
        {...latest,frames:dmxFrames()}:latest)
      return
    }
    if(path==='/api/live-desk' && method==='PUT'){
      const input=await body(req,4096)
      requireThat(!powerPending,'Spegnimento o riavvio in corso')
      requireThat(clients.get(input.client)?.session===session,'Connessione del client non valida')
      requireThat(input.view==='live2','La vista Manuale non c’è più: ricarica l’app')
      requireThat(!modeChange,'Attendere il cambio della modalità')
      if(input.view!==desk.view){
        if(input.revision!==desk.revision){json(res,409,{error:'La vista di controllo è già cambiata'});return}
        desk={view:input.view,revision:desk.revision+1}
        worker.postMessage({type:'deskChange',view:desk.view})
        push('desk',desk)
      }
      json(res,200,desk);return
    }
    if(path==='/api/logout' && method==='POST'){
      requireThat(session!==desktopSession,'Chiudi il controller dal menu Desktop.')
      disconnectSession(session)
      json(res,200,{ok:true},{'Set-Cookie':'dmx_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'+secureCookie})
      return
    }
    if(path==='/api/devices' && method==='GET'){json(res,200,devices(session));return}
    if(path==='/api/devices/settings' && method==='PUT'){
      const {sessionDays}=await body(req,4096)
      sessions.setDays(sessionDays)
      log('session_days',{days:sessionDays})
      json(res,200,devices(session));return
    }
    if(path==='/api/devices/disconnect-others' && method==='POST'){
      for(const s of [...sessions.items.values()])if(s.id!==session&&s.id!==desktopSession)disconnectSession(s.id)
      log('devices_disconnected',{scope:'others'})
      json(res,200,devices(session));return
    }
    const deviceMatch=path.match(/^\/api\/devices\/([\w-]{16})$/)
    if(deviceMatch&&(method==='PUT'||method==='DELETE')){
      const target=sessions.byPublicId(deviceMatch[1])
      if(!target){json(res,404,{error:'Dispositivo non trovato'});return}
      requireThat(target.id!==desktopSession,'La console locale è gestita dal Desktop Manager.')
      if(method==='DELETE'){
        disconnectSession(target.id)
        log('device_disconnected',{device:publicId(target.id)})
      }else{
        const {name}=await body(req,4096)
        requireThat(typeof name==='string'&&name.trim().length<=48,'Nome del dispositivo non valido')
        target.name=name.trim()
        sessions.update(target)
      }
      json(res,200,devices(session));return
    }
    if(path==='/api/fixture-import' && method==='POST'){
      const input=await body(req)
      requireThat(Object.hasOwn(importers,input.format),'Formato non supportato')
      json(res,200,importers[input.format](input.value,input.manufacturer));return
    }
    if(path==='/api/patch-batch' && method==='POST'){
      const input=await body(req)
      requireThat(input.revision===revision,'Il patch è cambiato. Aggiorna l’anteprima degli indirizzi.')
      requireThat(typeof input.commit==='boolean','Operazione Patch non valida')
      const project=config.projects[config.active]
      const placements=planPatch(project,config.fixtures,input.universe,input.items)
      if(!input.commit){json(res,200,{placements,revision});return}
      const next=structuredClone(config)
      const active=next.projects[next.active]
      active.patch.push(...fixturesFromPlan(project,placements))
      json(res,200,{...replace(next,input.revision),placements})
      return
    }
    if(path==='/api/auto-address' && method==='POST'){
      const {fixture}=await body(req)
      json(res,200,{address:autoAddress(config.projects[config.active],config.fixtures,fixture)});return
    }
    if(path==='/api/command' && method==='POST'){
      const input=await body(req)
      requireThat(!powerPending,'Spegnimento o riavvio in corso')
      requireThat(!['desktopRoute','wizardTest','prepareUpdate','releaseUpdate','hostRecovery','cancelRecovery','preparePower','releasePower'].includes(input.command?.type),'Comando riservato')
      if(manager&&input.command?.type==='mode'&&input.command.value==='live')
        requireThat(session===desktopSession&&localDesktop(req),'Accendi Art-Net dalla console locale.')
      const client=clients.get(input.client)
      requireThat(!input.client || client?.session===session,'Connessione del client non valida')
      const view=input.view??'live2'
      const deskMatches=view===desk.view && (input.deskRevision===desk.revision || input.deskRevision===undefined)
      if(!deskMatches || (['livePad','cancelLivePad','releaseLayer','releaseManual'].includes(input.command?.type) && (view!=='live2'||!client))){
        json(res,409,{error:'Comando rifiutato. Il controllo è su '+(desk.view==='live2'?'Live':'Manuale')+'.'});return
      }
      // La sequenza appartiene alla connessione autenticata e vale solo per Tutto On.
      // Un rilascio vecchio non spegne il colpo successivo. Un ON superato non viene riprodotto.
      const seq=input.command?.flashSeq
      if(seq!==undefined){
        const {type,action}=input.command
        requireThat(client&&Number.isSafeInteger(seq)&&seq>0&&
          (['flash','renew','blackout','resetLive'].includes(type)||type==='liveTest'&&action==='stop'),'Sequenza flash non valida')
        if(type==='renew'?seq!==client.flashSeq:type==='flash'&&seq<=(client.flashSeq??0)){
          json(res,200,{ok:true,ignored:true});return
        }
        client.flashSeq=Math.max(client.flashSeq??0,seq)
      }
      const mode=input.command?.type==='mode'
      if(mode) {
        requireThat(input.command.value!=='live'||!otaStarting&&ota.job?.state!=='pending','Aggiornamento in corso')
        requireThat(!modeChange,'Cambio modalità già in corso')
        modeChange=true
      }
      try {
        const response=await dispatch(input.command,client?input.client:null)
        if(mode){live=input.command.value==='live';log('mode',{live})}
        json(res,200,response)
      } catch(error) {
        // Esito incerto: il worker potrebbe aver già acceso Live. Si resta prudenti finché arriva lo stato.
        if(mode&&input.command.value==='live')live=true
        throw error
      } finally { if(mode)modeChange=false }
      return
    }
    json(res,404,{error:'Endpoint sconosciuto'});return
  }
  if(method!=='GET'&&method!=='HEAD'){json(res,405,{error:'Metodo non disponibile'});return}
  const dest=resolve(root,'.'+(path==='/'?'/index.html':decodeURIComponent(path)))
  if(!dest.startsWith(root+sep)||!Object.hasOwn(types,extname(dest))){json(res,404,{error:'Risorsa sconosciuta'});return}
  try{
    const content=await readFile(dest)
    res.writeHead(200,{'Content-Type':types[extname(dest)],'Cache-Control':'no-cache','Content-Length':content.length})
    res.end(method==='HEAD'?undefined:content)
  }catch(error){if(error.code!=='ENOENT')throw error;json(res,404,{error:'Risorsa sconosciuta'})}
}
const handler=(req,res)=>handle(req,res).catch(error=>{
  if(!res.headersSent) json(res,error instanceof PasswordBusyError?429:400,{error:error.message})
  else res.destroy()
})
const server=secure?https.createServer({cert:await readFile(process.env.DMX_TLS_CERT),key:await readFile(process.env.DMX_TLS_KEY)},handler):http.createServer(handler)
function handleUpgrade(req,socket,head){
  // Node rimuove il gestore errori del server dal socket in upgrade: senza questo un reset del client fa uscire il processo.
  socket.on('error',()=>socket.destroy())
  const session=signed(req)
  const requested=/^\/ws\?live=(\d{1,16})$/.exec(req.url)
  const refused=!requested&&req.url!=='/ws'?'url':!session?'session':!allowedOrigin(req)?'origin':clients.size>=32?'clients':''
  if(refused){
    log('ws_refused',{reason:refused,ip:req.socket.remoteAddress,origin:String(req.headers.origin??'').slice(0,80),
      host:String(req.headers.host??'').slice(0,80),clients:clients.size,agent:String(req.headers['user-agent']??'').slice(0,160)})
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return
  }
  const opened=Date.now()
  const id=randomBytes(18).toString('base64url')
  const client={session,id,socket:null,monitor:false,detail:false,hostAt:Date.now(),
    peer:{remoteAddress:req.socket.remoteAddress,remotePort:req.socket.remotePort,localPort:req.socket.localPort},
    stream:requested?liveStream(latest):null}
  const ws=upgrade(req,socket,head,reason=>{
    log('ws_closed',{ip:req.socket.remoteAddress,session:session.slice(0,8),reason,ms:Date.now()-opened,sent:/** @type {any} */(socket).bytesWritten,received:/** @type {any} */(socket).bytesRead})
    clients.delete(id)
    if(!shutting) worker.postMessage({type:'release',client:id})
  },message=>{
    // Misura della latenza dal client: risposta immediata con lo stesso numero.
    if(message.startsWith('ping:')&&message.length<=24){client.socket?.send(JSON.stringify({type:'pong',value:message.slice(5),queue:client.socket.queueStats()}));return true}
    if(client.stream&&/^ack:\d+$/.test(message))return client.stream.ack(Number(message.slice(4)))
    if(client.stream&&(message==='detail:1'||message==='detail:0')){
      if(client.detail===(message==='detail:1'))return true
      client.detail=message==='detail:1'
      if(client.detail&&client.socket){
        client.socket.sendLatest(JSON.stringify({type:'pioneerMidi',value:midi.snapshot()}))
        if(hostMonitor.reading)client.socket.send(JSON.stringify({type:'host',value:hostMonitor.reading}),true)
      }
      return true
    }
    if(message!=='dmx:0'&&message!=='dmx:1')return false
    client.monitor=message==='dmx:1'
    if(client.monitor&&!client.stream&&client.socket)client.socket.send(JSON.stringify({type:'dmxFrames',value:dmxFrames()}),true)
    return true
  })
  if(!ws){log('ws_refused',{reason:'handshake',ip:req.socket.remoteAddress});return}
  client.socket=ws
  clients.set(id,client)
  const hello=JSON.stringify({type:'hello',value:{id,version:installedVersion,ping:true,local:localScreen(session,req),
    ...(manager?{desktop:session===desktopSession&&localDesktop(req)?'local':'lan'}:{}),...snapshot(),
    ...(requested?{stream:1,...(Number(requested[1])===revision?{config:undefined}:{})}:{}),status:latest,host:hostMonitor.reading,
    pioneerMidi:midi.snapshot(),updates:ota.status()}})
  ws.send(hello)
  log('ws_open',{ip:req.socket.remoteAddress,session:session.slice(0,8),clients:clients.size,hello:Buffer.byteLength(hello),
    agent:String(req.headers['user-agent']??'').slice(0,160)})
}
server.on('upgrade',handleUpgrade)
const port=Number(process.env.DMX_PORT??8080), host=process.env.DMX_HOST??'127.0.0.1'
server.listen(port,host,()=>{
  const protocol=secure?'https://':'http://'
  const address=server.address()
  const boundPort=typeof address==='object' && address!==null ? address.port : port
  log('listening',{url:protocol+host+':'+boundPort,keyFile:secretFile})
  if(process.platform==='win32' && process.env.DMX_OPEN_BROWSER==='1'){
    execFile('rundll32.exe',['url.dll,FileProtocolHandler',protocol+'127.0.0.1:'+boundPort],
      {windowsHide:true},error=>{if(error)log('open_browser_error',{message:error.message})})
  }
})
function stop(){
  if(shutting)return
  shutting=true
  manager?.close()
  clearInterval(watchdog)
  clearTimeout(hostTimer)
  midi.stop()
  clearInterval(otaTimer)
  for(const c of clients.values()) c.socket.close()
  server.close()
  worker.postMessage({type:'shutdown'})
  worker.once('exit',code=>{sessions.flush();storage.close();process.exit(installingWindows&&code===0?42:0)})
  setTimeout(()=>process.exit(1),2500).unref()
}
process.on('SIGINT',stop)
process.on('SIGTERM',stop)
export {server,stop}
