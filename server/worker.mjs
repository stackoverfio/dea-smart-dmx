import { parentPort, workerData } from 'node:worker_threads'
import { Engine } from './engine.mjs'
import { ArtNet } from './artnet.mjs'
import { DjLinkReceiver } from './djlink.mjs'
import { mixerLevels } from './pioneer-clock.mjs'
import { WizardTest } from './wizard-output.mjs'
import { requireThat } from './model.mjs'
import { djLinkAdapter } from './host-monitor.mjs'
const engine=new Engine(workerData,performance.now())
const testPort=name=>{const port=Number(process.env[name]);return Number.isInteger(port)&&port>0?port:undefined}
const transport=new ArtNet({bindPort:testPort('DMX_ARTNET_TEST_BIND_PORT'),destinationPort:testPort('DMX_ARTNET_TEST_DEST_PORT')})
const djLink=new DjLinkReceiver()
let hostInterfaces=[]
let midi=null
function configureDjLink(){
  const link=engine.project.djLink
  const selected=djLinkAdapter(link,hostInterfaces)
  djLink.interfaces=hostInterfaces.filter(info=>info.usb&&info.kind==='ethernet').map(info=>info.name)
  const configured=Boolean(link?.interface||link?.interfaceMac)
  djLink.configure({interface:selected?.name??link?.interface??''},configured&&!selected?.eligible)
  if(configured&&!selected)djLink.monitor.state='missing'
}
configureDjLink()
let next=performance.now(), lastStatus=0, timer, ticks=0, measuredAt=next, hz=0, late=0
let interval=1000/engine.project.settings.rate
let closeAfter=0
// Il frame sicuro viaggia su UDP: lo si ripete per questa finestra prima di chiudere il socket.
const SAFE_REPEAT_MS=300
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
// Il blocco per aggiornamento scade da solo: nessun errore lato server può lasciare Live bloccato per sempre.
const UPDATE_LOCK_MS=600000
let updateLocked=0
let wizardPositions={}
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
  if(now-measuredAt>1000){hz=ticks*1000/(now-measuredAt); ticks=0; measuredAt=now}
  if(now-lastStatus>=90&&lastTelemetry){
    lastStatus=now
    try{
      parentPort.postMessage({type:'status',data:{...lastTelemetry,djLink:djLink.status(now),net:transport.status(engine.live),hz,late,
        wizardTest:wizardTest?{active:true,positions:wizardPositions}:null,
        fault:fault?{message:fault.message,at:fault.at,count:fault.count,active:safeOutput?.until===Infinity}:null,
        frames:Object.fromEntries([...engine.frames].map(([u,b])=>[u,Array.from(b)]))}})
    }catch(error){reportFault(error,now)}
  }
  next+=interval
  timer=setTimeout(tick,Math.max(0,next-performance.now()))
}
function step(now) {
  djLink.update(now)
  const link=engine.project.djLink
  const levels=link?.follow&&link.midiClock&&midi?.state==='listening'&&midi.name===link.midiInput?
    mixerLevels(midi.values):null
  const receivedBpm=djLink.monitor.clock(now,link?.player,levels)
  engine.useDjLinkTempo(now,link?.follow?receivedBpm:null,djLink.monitor.midiBeat??null)
  if((engine.live||wizardTest)&&!transport.socket&&now>=restartAt){
    // Porta UDP non aperta (per esempio EADDRINUSE o rete non pronta): nuovo tentativo ogni 2 s.
    restartAt=now+2000
    transport.start()
  }
  if(safeOutput?.until===Infinity){
    // Dopo un errore del motore si resta in blackout e si continua a trasmettere il frame sicuro.
    try{lastTelemetry=engine.render(now)}catch{}
    if(transport.ready)transport.frames(safeOutput.frames,safeOutput.settings,now)
    return
  }
  lastTelemetry=engine.render(now)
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
    if(transport.socket && !transport.discovering && now>=closeAfter)transport.stop()
  }
}
parentPort.on('message',message=>{
  const now=performance.now()
  try{
    if(message.type==='hostInterfaces'){hostInterfaces=message.interfaces;configureDjLink();return}
    if(message.type==='pioneerMidi'){midi=message.value;return}
    if(message.type==='release'){
      if(wizardTest?.client===message.client)stopWizardTest(now)
      engine.release(message.client,now);return
    }
    if(message.type==='deskChange'){engine.changeDesk(now,message.view);return}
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
      engine.configure(message.config,now,message.restore===true)
      configureDjLink()
      interval=1000/engine.project.settings.rate
      return
    }
    if(message.type==='command'){
      if(['prepareUpdate','releaseUpdate'].includes(message.command?.type)){
        const prepare=message.command.type==='prepareUpdate'
        if(prepare)requireThat(!engine.live&&!wizardTest,'Chiudi la prova del wizard e spegni Art-Net prima di aggiornare')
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
      if(safeOutput?.until===Infinity&&message.command?.type==='blackout'&&message.command.value===false)safeOutput=null
      if(engine.live!==wasLive){
        if(engine.live) transport.start()
        else safeStop(true)
      }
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
tick()
