import { parentPort, workerData } from 'node:worker_threads'
import { Engine } from './engine.mjs'
import { ArtNet } from './artnet.mjs'
import { DjLinkReceiver } from './djlink.mjs'
import { mixerLevels } from './pioneer-clock.mjs'
import { WizardTest } from './wizard-output.mjs'
import { requireThat } from './model.mjs'
const engine=new Engine(workerData,performance.now())
const transport=new ArtNet()
const djLink=new DjLinkReceiver()
let hostInterfaces=[]
let midi=null
function configureDjLink(){
  const selected=hostInterfaces.find(info=>info.name===engine.project.djLink?.interface)
  djLink.interfaces=hostInterfaces.filter(info=>info.usb&&info.kind==='ethernet').map(info=>info.name)
  djLink.configure(engine.project.djLink,Boolean(selected&&!selected.eligible))
}
configureDjLink()
let next=performance.now(), lastStatus=0, timer, ticks=0, measuredAt=next, hz=0, late=0
let interval=1000/engine.project.settings.rate
let closeAfter=0
let wizardTest=null
let updateLocked=false
let wizardPositions={}
function stopWizardTest(now) {
  if(!wizardTest)return
  if(transport.ready)transport.frames(wizardTest.render(now,true).frames,wizardTest.project.settings,now)
  wizardTest=null
  wizardPositions={}
  closeAfter=now+150
}
const safeStop = transmit => {
  engine.blackout=true
  engine.flash=engine.smoke=engine.preview=engine.strobe=engine.calibration=null
  engine.render(performance.now())
  if(transmit && transport.ready) transport.frames(engine.frames,engine.project.settings,performance.now())
}
function tick() {
  const now=performance.now()
  if(now-next>interval*2){late++; next=now}
  djLink.update(now)
  const link=engine.project.djLink
  const levels=link?.follow&&link.midiClock&&midi?.state==='listening'&&midi.name===link.midiInput?
    mixerLevels(midi.values):null
  const receivedBpm=djLink.monitor.clock(now,link?.player,levels)
  engine.useDjLinkTempo(now,link?.follow?receivedBpm:null,djLink.monitor.midiBeat??null)
  const telemetry=engine.render(now)
  if(wizardTest&&now>=wizardTest.lease)stopWizardTest(now)
  if(engine.live) transport.frames(engine.frames,engine.project.settings,now)
  else if(wizardTest){
    const output=wizardTest.render(now)
    wizardPositions=output.positions
    transport.frames(output.frames,wizardTest.project.settings,now)
  }
  else {
    transport.tick(now)
    if(transport.socket && !transport.discovering && now>=closeAfter)transport.stop()
  }
  ticks++
  if(now-measuredAt>1000){hz=ticks*1000/(now-measuredAt); ticks=0; measuredAt=now}
  if(now-lastStatus>=90){
    lastStatus=now
    parentPort.postMessage({type:'status',data:{...telemetry,djLink:djLink.status(now),net:transport.status(engine.live),hz,late,
      wizardTest:wizardTest?{active:true,positions:wizardPositions}:null,
      frames:Object.fromEntries([...engine.frames].map(([u,b])=>[u,Array.from(b)]))}})
  }
  next+=interval
  timer=setTimeout(tick,Math.max(0,next-performance.now()))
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
      setTimeout(()=>{transport.stop();parentPort.close()},180)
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
        updateLocked=prepare
        parentPort.postMessage({type:'result',id:message.id,result:{ok:true}})
        return
      }
      if(updateLocked)requireThat(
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
      if(engine.live!==wasLive){
        if(engine.live) transport.start()
        else {safeStop(true); closeAfter=now+150}
      }
      parentPort.postMessage({type:'result',id:message.id,result})
    }
  }catch(error){
    if(message.id) parentPort.postMessage({type:'result',id:message.id,error:error.message})
    else throw error
  }
})
tick()
