import { parentPort, workerData } from 'node:worker_threads'
import { Engine } from './engine.mjs'
import { ArtNet } from './artnet.mjs'
import { adapters, artRoute, verifyRoute } from './desktop-network.mjs'
import { DjLinkReceiver } from './djlink.mjs'
import { mixerLevels } from './pioneer-clock.mjs'
import { WizardTest } from './wizard-output.mjs'
import { requireThat } from './model.mjs'
import { djLinkAdapter } from './host-monitor.mjs'
import { LIVE_TEST_LEASE_MS, createLiveTest, liveTestReport, sampleLiveTest } from './live-test.mjs'
const engine=new Engine(workerData.config??workerData,performance.now())
const testPort=name=>{const port=Number(process.env[name]);return Number.isInteger(port)&&port>0?port:undefined}
const transport=new ArtNet({bindPort:testPort('DMX_ARTNET_TEST_BIND_PORT'),destinationPort:testPort('DMX_ARTNET_TEST_DEST_PORT')})
const desktop=process.env.DMX_DESKTOP==='1'
let route=null, routeError='', nextCheck=0
function checkDesktop(now){
  if(!route&&!transport.binding)return
  if(now<nextCheck)return
  nextCheck=now+1000
  try{
    const rows=adapters()
    if(route)verifyRoute(route,rows,engine.project.settings)
    if(transport.binding){
      const card=artRoute(rows,transport.binding.id,transport.binding.target)
      requireThat(card.netmask===transport.binding.netmask,'Maschera cambiata')
      if(engine.live)verifyRoute(transport.binding,rows,engine.project.settings)
    }
  }catch(error){
    routeError=error.message
    route=null
    if(transport.discovering){transport.scan.running=false;transport.scan.error=routeError}
    transport.stop()
    transport.binding=null
    safeOutput=null
    if(engine.live){
      liveTest=null
      engine.command({type:'mode',value:'simulation'},now)
    }
  }
}
const djLink=new DjLinkReceiver()
let hostInterfaces=[]
let midi=null
function configureDjLink(){
  const link=engine.project.djLink
  const selected=djLinkAdapter(link,hostInterfaces)
  djLink.interfaces=hostInterfaces.filter(info=>info.usb&&info.kind==='ethernet').map(info=>info.name)
  const configured=Boolean(link?.interface||link?.interfaceMac)
  djLink.configure({interface:selected?.name??link?.interface??'',ifindex:selected?.ifindex},configured&&!selected?.eligible)
  if(configured&&!selected)djLink.monitor.state='missing'
}
configureDjLink()
let next=performance.now(), lastStatus=0, timer, ticks=0, measuredAt=next, hz=0, late=0
// Salute del motore in Live, nel journal: intervallo massimo tra frame, frame in ritardo, transizioni e passi del beat.
const health={at:next,previous:next,maxGap:0,late:0,beats:null,backwards:0,maxBeatStep:0}
let interval=1000/engine.project.settings.rate
let closeAfter=0
// Il frame sicuro viaggia su UDP: lo si ripete per questa finestra prima di chiudere il socket.
const SAFE_REPEAT_MS=300
const RECOVERY_WAIT_MS=90_000
let safeOutput=null
let restartAt=0
let fault=null
let lastTelemetry=null
const copyFrames=frames=>new Map([...frames].map(([universe,data])=>[universe,Uint8Array.from(data)]))
function holdSafeOutput(frames,settings,now) {
  safeOutput={frames:copyFrames(frames),settings,until:now+SAFE_REPEAT_MS}
  closeAfter=safeOutput.until
  if(transport.ready)transport.frames(safeOutput.frames,settings,now)
}
function reportFault(error,now) {
  const message=error instanceof Error?error.message:String(error)
  const report=!fault||now-fault.reportedAt>=1000
  fault={message,at:Date.now(),count:(fault?.count??0)+1,reportedAt:report?now:fault.reportedAt}
  if(report)parentPort.postMessage({type:'fault',message,stack:error instanceof Error?error.stack:undefined,count:fault.count})
}
let wizardTest=null
// Riga del journal: anche al processo principale, per la sezione Sviluppatore.
function journal(entry){
  console.log(JSON.stringify(entry))
  try{parentPort.postMessage({type:'log',entry})}catch{}
}
// Test live (modalità sviluppatore): istantanea dello stato all'avvio, ripristinata alla fine, allo stop,
// alla disconnessione del dispositivo o se il lease non viene rinnovato.
let liveTest=null
function finishLiveTest(now,reason){
  const test=liveTest
  if(!test)return null
  liveTest=null
  const net=transport.status(engine.live)
  const report={...liveTestReport(test,{now,interval,net,late,faults:fault?.count??0,live:engine.live}),reason,restored:false,restoreError:/** @type {string|null} */(null)}
  try{
    engine.restoreRecovery(test.state,now)
    engine.blackout=test.state.blackout
    report.restored=true
  }catch(error){
    report.restoreError=error instanceof Error?error.message:String(error)
    reportFault(error,now)
  }
  publishRecovery(now,true)
  const {frames,artnet}=report
  journal({time:new Date().toISOString(),event:'live_test',reason,restored:report.restored,
    duration:report.duration,commands:report.commands,frames:frames.frames,jitter:frames.jitter,maxGap:frames.maxGap,
    missed:frames.missed,artnetErrors:artnet.errors})
  return report
}
// Il blocco per aggiornamento scade da solo: nessun errore lato server può lasciare Live bloccato per sempre.
const UPDATE_LOCK_MS=600000
let updateLocked=0
let wizardPositions={}
let recoveryEnabled=workerData.recoveryEnabled===true, recoveryRevision=workerData.revision
let recoveryPending=null, recoveryNotice='', recoveryWire='', lastRecovery=-Infinity, powerPreparing=false
function publishRecovery(now,force=false){
  if(!recoveryEnabled||recoveryPending||powerPreparing||(!force&&now-lastRecovery<300))return
  lastRecovery=now
  const state=engine.captureRecovery()
  const wire=JSON.stringify([recoveryRevision,state])
  if(wire===recoveryWire)return
  recoveryWire=wire
  parentPort.postMessage({type:'recoveryState',revision:recoveryRevision,state})
}
function stopWizardTest(now) {
  if(!wizardTest)return
  holdSafeOutput(wizardTest.render(now,true).frames,wizardTest.project.settings,now)
  wizardTest=null
  wizardPositions={}
}
function blackoutFrames(now) {
  engine.blackout=true
  engine.flash=engine.smoke=engine.preview=engine.strobe=engine.calibration=null
  try{
    engine.render(now)
    return engine.frames
  }catch(error){
    // Ultima difesa se anche il rendering del blackout fallisce: tutti i canali a zero.
    reportFault(error,now)
    return new Map([...engine.frames.keys()].map(universe=>[universe,new Uint8Array(512)]))
  }
}
const safeStop = transmit => {
  const now=performance.now()
  const frames=blackoutFrames(now)
  if(transmit)holdSafeOutput(frames,engine.project.settings,now)
}
function tick() {
  const now=performance.now()
  if(now-next>interval*2){late++; next=now}
  try{
    step(now)
  }catch(error){
    reportFault(error,now)
    try{stopWizardTest(now)}catch(inner){reportFault(inner,now);wizardTest=null;wizardPositions={}}
    try{
      // In Live il blackout resta agganciato finché l'operatore non lo toglie.
      if(engine.live){safeStop(true);safeOutput.until=Infinity}
      else safeStop(false)
    }catch(inner){reportFault(inner,now)}
  }
  ticks++
  if(liveTest){
    try{
      sampleLiveTest(liveTest,now,engine.flash)
      if(now>liveTest.lease)finishLiveTest(now,'lease')
    }catch(error){reportFault(error,now)}
  }
  reportHealth(now)
  if(now-measuredAt>1000){hz=ticks*1000/(now-measuredAt); ticks=0; measuredAt=now}
  if(now-lastStatus>=90&&lastTelemetry){
    lastStatus=now
    try{
      parentPort.postMessage({type:'status',data:{...lastTelemetry,djLink:djLink.status(now),net:transport.status(engine.live),hz,late,
        ...(desktop?{desktopRoute:{id:route?.id??'',error:routeError}}:{}),
        wizardTest:wizardTest?{active:true,positions:wizardPositions}:null,
        liveTest:liveTest?{client:liveTest.client}:null,recoveryPending:Boolean(recoveryPending),recoveryNotice,
        fault:fault?{message:fault.message,at:fault.at,count:fault.count,active:safeOutput?.until===Infinity}:null},
        frames:engine.frames})
    }catch(error){reportFault(error,now)}
  }
  next+=interval
  timer=setTimeout(tick,Math.max(0,next-performance.now()))
}
function reportHealth(now){
  health.maxGap=Math.max(health.maxGap,now-health.previous)
  health.previous=now
  const beats=engine.clock?.at(now)
  if(typeof beats==='number'){
    if(health.beats!==null){
      const delta=beats-health.beats
      if(delta<0)health.backwards++
      health.maxBeatStep=Math.max(health.maxBeatStep,delta)
    }
    health.beats=beats
  }
  const elapsed=now-health.at
  const anomaly=health.maxGap>interval*2.5||health.backwards>0||(engine.transitions??0)>0
  if(elapsed<10000||!engine.live||!anomaly&&elapsed<60000){if(!engine.live){health.at=now;health.maxGap=0;engine.transitions=0;health.backwards=0;health.maxBeatStep=0}return}
  journal({time:new Date().toISOString(),event:'engine',hz:Math.round(hz*10)/10,late:late-health.late,
    maxGap:Math.round(health.maxGap),transitions:engine.transitions??0,beatBackwards:health.backwards,
    maxBeatStep:Math.round(health.maxBeatStep*1000)/1000,bpm:engine.clock?.bpm})
  health.at=now;health.maxGap=0;health.late=late;health.backwards=0;health.maxBeatStep=0;engine.transitions=0
}
function step(now) {
  if(desktop)checkDesktop(now)
  djLink.update(now)
  const link=engine.project.djLink
  // Con deck Automatico i fader MIDI scelgono il deck; senza MIDI vale la selezione Pro DJ Link.
  const levels=link?.follow&&!link.player&&midi?.state==='listening'&&midi.name===link.midiInput?
    mixerLevels(midi.values):null
  const receivedBpm=djLink.monitor.clock(now,link?.player,levels)
  engine.useDjLinkTempo(now,link?.follow?receivedBpm:null,link?.follow?djLink.monitor.midiBeat??null:null)
  if((engine.live||wizardTest||recoveryPending)&&!transport.socket&&now>=restartAt){
    // Porta UDP non aperta (per esempio EADDRINUSE o rete non pronta): nuovo tentativo ogni 2 s.
    restartAt=now+2000
    transport.start()
  }
  if(recoveryPending&&!powerPreparing){
    const settings=engine.project.settings
    transport.tick(now)
    transport.poll(settings,now,true)
    if(now-recoveryPending.since>=RECOVERY_WAIT_MS){
      recoveryPending=null
      recoveryNotice='Il nodo Art-Net non ha confermato tutti gli universi entro 90 secondi. Attiva l’uscita a mano.'
      publishRecovery(now,true)
    }else if(transport.confirmsOutputs(settings.ip,engine.frames,recoveryPending.since)){
      engine.live=true
      engine.blackout=recoveryPending.blackout
      recoveryPending=null
      recoveryNotice='Show e uscita Art-Net ripristinati.'
      publishRecovery(now,true)
    }
  }
  if(safeOutput?.until===Infinity){
    // Dopo un errore del motore si resta in blackout e si continua a trasmettere il frame sicuro.
    try{lastTelemetry=engine.render(now)}catch{}
    if(transport.ready)transport.frames(safeOutput.frames,safeOutput.settings,now)
    return
  }
  lastTelemetry=engine.render(now)
  publishRecovery(now)
  if(wizardTest&&now>=wizardTest.lease)stopWizardTest(now)
  if(engine.live){
    safeOutput=null
    transport.frames(engine.frames,engine.project.settings,now)
  }
  else if(wizardTest){
    safeOutput=null
    const output=wizardTest.render(now)
    wizardPositions=output.positions
    transport.frames(output.frames,wizardTest.project.settings,now)
  }
  else if(safeOutput&&now<safeOutput.until){
    if(transport.ready)transport.frames(safeOutput.frames,safeOutput.settings,now)
  }
  else {
    safeOutput=null
    transport.tick(now)
    if(transport.socket && !recoveryPending && !transport.discovering && now>=closeAfter){
      transport.stop()
      transport.binding=null
    }
  }
}
parentPort.on('message',message=>{
  const now=performance.now()
  try{
    if(message.type==='hostInterfaces'){hostInterfaces=message.interfaces;configureDjLink();return}
    if(message.type==='pioneerMidi'){midi=message.value;return}
    if(message.type==='release'){
      if(wizardTest?.client===message.client)stopWizardTest(now)
      if(liveTest?.client===message.client)finishLiveTest(now,'disconnect')
      engine.release(message.client,now);return
    }
    if(message.type==='deskChange'){finishLiveTest(now,'desk');engine.changeDesk(now,message.view);publishRecovery(now,true);return}
    if(message.type==='shutdown'){
      clearTimeout(timer)
      djLink.stop()
      stopWizardTest(now)
      safeStop(engine.live)
      const repeat=setInterval(()=>{
        if(safeOutput&&transport.ready)transport.frames(safeOutput.frames,safeOutput.settings,performance.now())
      },25)
      setTimeout(()=>{clearInterval(repeat);transport.stop();parentPort.close()},SAFE_REPEAT_MS)
      return
    }
    if(message.type==='config'){
      stopWizardTest(now)
      // Cambio di show durante il test: l'istantanea non vale più per il nuovo show.
      if(liveTest&&message.config.active!==engine.projectId){
        liveTest=null
        journal({time:new Date().toISOString(),event:'live_test',reason:'show',restored:false})
      }
      recoveryPending=null
      recoveryRevision=message.revision
      engine.configure(message.config,now,message.restore===true)
      if(desktop){nextCheck=0;checkDesktop(now)}
      configureDjLink()
      interval=1000/engine.project.settings.rate
      publishRecovery(now,true)
      return
    }
    if(message.type==='command'){
      const {type}=message.command
      if(type==='hostRecovery'){
        recoveryEnabled=message.command.enabled
        if(!recoveryEnabled){recoveryPending=null;recoveryNotice=''}
        recoveryWire=''
        publishRecovery(now,true)
        parentPort.postMessage({type:'result',id:message.id,result:{ok:true}})
        return
      }
      if(type==='cancelRecovery'||type==='preparePower'||type==='releasePower'){
        if(type==='preparePower')requireThat(!wizardTest&&updateLocked<=now,'Ferma la prova del wizard o attendi l’aggiornamento')
        if(type==='cancelRecovery'){
          if(recoveryPending)recoveryNotice='Ripristino Art-Net annullato.'
          recoveryPending=null
        }
        else {
          if(type==='preparePower')finishLiveTest(now,'power')
          powerPreparing=type==='preparePower'
        }
        publishRecovery(now,true)
        parentPort.postMessage({type:'result',id:message.id,result:{
          state:type==='preparePower'&&recoveryEnabled&&!recoveryPending?engine.captureRecovery():null,
          revision:recoveryRevision}})
        return
      }
      requireThat(!powerPreparing,'Spegnimento o riavvio in corso')
      if(type==='liveTest'){
        const {action}=message.command
        const owner=Boolean(liveTest)&&liveTest.client===message.client
        let result={ok:true}
        if(action==='start'){
          requireThat(typeof message.client==='string'&&message.client,'Test live disponibile solo da un dispositivo collegato')
          requireThat(!liveTest||owner,'Test live già in corso su un altro dispositivo')
          requireThat(!wizardTest&&!recoveryPending&&updateLocked<=now,'Chiudi la prova del wizard, il ripristino o l’aggiornamento prima del test')
          if(liveTest)liveTest.lease=now+LIVE_TEST_LEASE_MS
          else liveTest=createLiveTest({client:message.client,now,state:engine.captureRecovery(),net:transport.status(engine.live),
            late,faults:fault?.count??0,live:engine.live,rate:engine.project.settings.rate})
          result={ok:true,live:engine.live,rate:engine.project.settings.rate}
        }else if(action==='renew'){
          requireThat(owner,'Test live concluso: lo stato precedente è stato ripristinato')
          liveTest.lease=now+LIVE_TEST_LEASE_MS
        }else if(action==='stop'){
          result={ok:true,report:owner?finishLiveTest(now,message.command.reason==='aborted'?'aborted':'completed'):null}
        }else requireThat(false,'Azione del test live non valida')
        parentPort.postMessage({type:'result',id:message.id,result})
        return
      }
      if(desktop){
        const c=message.command
        if(type==='desktopRoute'){
          requireThat(!engine.live&&!safeOutput&&!transport.discovering,'Ferma prima la trasmissione o attendi la fine della ricerca.')
          if(c.action==='scan'){
            const card=artRoute(adapters(),c.id)
            requireThat(card.netmask===c.netmask,'Maschera cambiata')
            transport.stop()
            transport.binding=card
            transport.discover(card.broadcast,now)
          }else if(c.action==='allow'){
            const card=verifyRoute(c,adapters(),engine.project.settings)
            route={...card,target:c.target}
          }else route=null
          nextCheck=0
          routeError=''
          parentPort.postMessage({type:'result',id:message.id,result:{ok:true}})
          return
        }
        requireThat(type!=='discoverArtNet','Avvia la ricerca dalla scheda dedicata nel Desktop Manager.')
        requireThat(!(type==='wizardTest'&&c.action!=='stop'),'Prova fisica del wizard non disponibile su Desktop.')
        if(type==='mode'&&c.value==='live'){
          requireThat(!transport.discovering&&!safeOutput,'Attendi la fine della ricerca o del blackout.')
          verifyRoute(route,adapters(),engine.project.settings)
        }
      }
      if(liveTest&&liveTest.client===message.client)liveTest.commands++
      if(['prepareUpdate','releaseUpdate'].includes(message.command?.type)){
        const prepare=message.command.type==='prepareUpdate'
        if(prepare)requireThat(!engine.live&&!wizardTest&&!recoveryPending,'Chiudi la prova del wizard e spegni Art-Net o annulla il ripristino prima di aggiornare')
        updateLocked=prepare?now+UPDATE_LOCK_MS:0
        parentPort.postMessage({type:'result',id:message.id,result:{ok:true}})
        return
      }
      if(updateLocked>now)requireThat(
        !(message.command?.type==='mode'&&message.command.value==='live')&&
        !(message.command?.type==='wizardTest'&&message.command.action!=='stop'),'Aggiornamento in corso')
      if(message.command?.type==='wizardTest'){
        const {action,project,profiles,point}=message.command
        const owner=wizardTest?.client===message.client
        if(action==='stop'){
          if(owner)stopWizardTest(now)
        }else if(action==='renew'){
          requireThat(owner,'Prova Art-Net conclusa. Riattivala dal wizard.')
          wizardTest.lease=now+3000
        }else{
          requireThat(!engine.live,'Spegni Art-Net dello show corrente prima di avviare la prova')
          requireThat(action==='start'?(!wizardTest||owner):owner,
            wizardTest?'Prova in uso su un altro dispositivo':'Prova Art-Net conclusa. Riattivala dal wizard.')
          if(wizardTest){
            const route=({profile,mode,universe,address})=>[profile,mode,universe,address].join('/')
            const updated=new Set(project.patch.map(route))
            if(wizardTest.project.patch.some(f=>!updated.has(route(f)))&&transport.ready){
              transport.frames(wizardTest.render(now,true).frames,wizardTest.project.settings,now)
            }
          }
          const test=wizardTest??new WizardTest(message.client)
          test.update(project,profiles,point,now)
          recoveryPending=null
          wizardTest=test
          transport.start()
        }
        parentPort.postMessage({type:'result',id:message.id,result:{ok:true}})
        return
      }
      if(wizardTest){
        requireThat(!['mode','discoverArtNet'].includes(message.command?.type),'Ferma la prova Art-Net del wizard prima di cambiare uscita')
        if(['blackout','resetLive'].includes(message.command?.type)){
          stopWizardTest(now)
          engine.blackout=true
          if(message.command.type==='blackout'){
            parentPort.postMessage({type:'result',id:message.id,result:{ok:true}})
            return
          }
        }
      }
      if(message.command?.type==='discoverArtNet'){
        transport.discover(message.command.broadcast,now)
        parentPort.postMessage({type:'result',id:message.id,result:{ok:true}})
        return
      }
      const wasLive=engine.live
      const result=engine.command(message.command,now,message.client)
      if(['mode','blackout','resetLive'].includes(type)){recoveryPending=null;recoveryNotice=''}
      if(safeOutput?.until===Infinity&&message.command?.type==='blackout'&&message.command.value===false)safeOutput=null
      if(engine.live!==wasLive){
        if(engine.live){
          if(desktop){transport.stop();transport.binding=route}
          transport.start()
        }else{
          safeStop(true)
          if(desktop)route=null
        }
      }
      if(type!=='renew'&&(type!=='livePad'||message.command.phase===undefined))publishRecovery(now,true)
      parentPort.postMessage({type:'result',id:message.id,result})
    }
  }catch(error){
    if(message.id) parentPort.postMessage({type:'result',id:message.id,error:error.message})
    else {
      // Un errore su un messaggio interno non deve terminare il worker: blackout sicuro e segnalazione.
      reportFault(error,now)
      try{safeStop(engine.live)}catch(inner){reportFault(inner,now)}
    }
  }
})
if(!desktop&&workerData.recovered){
  try{
    const state=workerData.recovered
    engine.restoreRecovery(state,next)
    if(state.live&&engine.liveReady()&&!engine.project.settings.broadcast){
      recoveryPending={since:next,blackout:state.blackout}
    }
  }catch(error){
    recoveryNotice='Stato Live salvato incompatibile. Il controller è in simulazione.'
    reportFault(error,next)
  }
}
// La vista Manuale non c'è più: il controllo è sempre sulla Live, anche ripartendo da uno stato salvato con la vecchia vista.
engine.liveV2=true
tick()
