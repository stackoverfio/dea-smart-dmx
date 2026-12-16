import test from 'node:test'
import assert from 'node:assert/strict'
import dgram from 'node:dgram'
import { once } from 'node:events'
import { Worker } from 'node:worker_threads'
import { setTimeout as sleep } from 'node:timers/promises'
import { Engine } from '../server/engine.mjs'
import { ArtNet } from '../server/artnet.mjs'
import { recoveryForBoot } from '../server/show-recovery.mjs'
import { DjLinkMonitor } from '../server/djlink.mjs'
import { colorAt } from '../server/effects.mjs'
import { validateConfig, validateLayer, layer, SMOKE_UNLIMITED_MAX } from '../server/model.mjs'
import { addBuiltInProfiles } from '../server/catalog.mjs'
import { demo } from '../test-support/demo.mjs'

async function waitFor(fn,timeout=4000) {
  const end=Date.now()+timeout
  while(Date.now()<end){
    const value=await fn()
    if(value)return value
    await sleep(20)
  }
  throw new Error('Timeout attendendo la condizione')
}

test('Con i limiti fumo disattivati resta un tetto continuo di 20 s, modificabile', ()=>{
  const rig=demo()
  const settings=rig.projects.demo.settings
  settings.smokeLimitsEnabled=false
  validateConfig(rig)
  const hold=(e,until)=>{
    e.command({type:'blackout',value:false},0)
    e.command({type:'smoke',value:true,fixture:'smoke-1'},0,'owner')
    for(let t=300;t<=until;t+=300){e.command({type:'renew'},t,'owner');e.render(t)}
  }
  const e=new Engine(rig,0)
  hold(e,SMOKE_UNLIMITED_MAX-300)
  assert.equal(e.render(SMOKE_UNLIMITED_MAX-200).smoke,'smoke-1')
  e.command({type:'renew'},SMOKE_UNLIMITED_MAX-100,'owner')
  assert.equal(e.render(SMOKE_UNLIMITED_MAX).smoke,null,'Il fumo si ferma al tetto anche con i limiti spenti')
  e.command({type:'smoke',value:true,fixture:'smoke-1'},SMOKE_UNLIMITED_MAX+50,'owner')
  assert.equal(e.render(SMOKE_UNLIMITED_MAX+60).smoke,'smoke-1','Rilasciando e ripremendo riparte subito')

  settings.smokeUnlimitedMax=8000
  validateConfig(rig)
  const custom=new Engine(rig,0)
  hold(custom,7800)
  assert.equal(custom.render(8000).smoke,null)

  settings.smokeUnlimitedMax=200000
  assert.throws(()=>validateConfig(rig),/sicurezza non valide/)
  delete settings.smokeUnlimitedMax
  validateConfig(rig)
})

test('Alternating resta valido con fase negativa molto grande e la direzione colore va validata', ()=>{
  const color={fx:'Alternating',palette:['#ff0000','#0000ff'],white:0,amber:0,uv:0}
  for(const phase of [-4000000.5,-1.5,0,3.2]){
    for(const index of [0,1,2,7])assert.equal(colorAt(color,phase,0,index)?.length,3,'fase '+phase+' indice '+index)
  }
  const l=layer()
  validateLayer(l,['all'].concat(l.move.zone))
  assert.throws(()=>validateLayer({...l,color:{...l.color,reverse:'si'}},[l.move.zone]),/Direzione colore/)
})

test('In unicast un universo già confermato resta trasmesso se il nodo smette di rispondere, con avviso', ()=>{
  const net=new ArtNet()
  net.ready=true
  const sent=[]
  net.send=(packet,ip,frame)=>{if(frame)sent.push(packet.readUInt16LE(14))}
  const settings={ip:'2.0.0.10',broadcast:false,discovery:'2.255.255.255'}
  const frames=new Map([[0,new Uint8Array(512)],[1,new Uint8Array(512)]])
  net.frames(frames,settings,0)
  assert.deepEqual(sent,[],'Un universo mai confermato non viene trasmesso')
  net.nodes.set('2.0.0.10/1',{ip:'2.0.0.10',name:'Nodo',ports:[0],bindIndex:1,seen:100})
  net.frames(frames,settings,100)
  assert.deepEqual(sent,[0])
  assert.equal(net.warning(true),'')
  sent.length=0
  net.frames(frames,settings,20000)
  assert.deepEqual(sent,[0],'Dopo 10 s senza ArtPollReply l’universo continua a uscire')
  assert.match(net.warning(true),/2\.0\.0\.10 non risponde.*universi 0/)
  assert.equal(net.warning(false),'')
  sent.length=0
  net.nodes.set('2.0.0.10/1',{ip:'2.0.0.10',name:'Nodo',ports:[1],bindIndex:1,seen:20050})
  net.frames(frames,settings,20050)
  assert.deepEqual(sent,[1],'Una nuova mappa invalida gli universi ritirati')
  sent.length=0
  net.frames(frames,settings,31000)
  assert.deepEqual(sent,[1],'Durante il silenzio resta valida soltanto l’ultima mappa')
  sent.length=0
  net.frames(frames,{...settings,ip:'2.0.0.11'},31100)
  assert.deepEqual(sent,[],'Cambiando nodo non si eredita la conferma del precedente')
  net.ready=false
  assert.match(net.warning(true),/non aperta/)
})

test('Un beat Pro DJ Link perso non sposta il clock sull’altro deck', ()=>{
  const packet=(player,bpm)=>{
    const p=Buffer.alloc(0x60)
    p.write('Qspt1WmJOL')
    p[10]=0x28
    p.write('XDJ-XZ',11)
    p[0x21]=player
    p.writeUIntBE(0x100000,0x55,3)
    p.writeUInt16BE(bpm*100,0x5a)
    p[0x5c]=1
    return p
  }
  for(const levels of [null,[1,.9]]){
    const monitor=new DjLinkMonitor()
    monitor.state='listening'
    monitor.carrier=true
    const ip='169.254.1.1'
    const selected=[]
    for(let k=0,t=0;k<12;k++){
      t+=500
      if(k!==5)monitor.receive(50001,ip,packet(1,120),t)
      monitor.receive(50001,ip,packet(2,124),t+200)
      monitor.clock(t+250,0,levels)
      if(k>=2)selected.push(monitor.selected)
    }
    assert.deepEqual([...new Set(selected)],[ip+'/1'],levels?'con i fader':'con i soli beat')
  }
})

function workerRig() {
  const rig=demo(), project=rig.projects.demo
  addBuiltInProfiles(rig)
  project.patch=[{...project.patch[0],profile:'amazon-moving-head-9ch',mode:'9ch'}]
  project.groups=[]
  Object.assign(project.settings,{ip:'127.0.0.1',discovery:'127.0.0.1',broadcast:false,manualUnicast:true})
  validateConfig(rig)
  return rig
}
async function startWorker(rig,bindPort,destinationPort) {
  const worker=new Worker(new URL('../server/worker.mjs',import.meta.url),{workerData:rig,
    env:{...process.env,DMX_ARTNET_TEST_BIND_PORT:String(bindPort),DMX_ARTNET_TEST_DEST_PORT:String(destinationPort)}})
  const statuses=[], faults=[]
  let serial=0
  const results=new Map()
  worker.on('message',m=>{
    if(m.type==='status')statuses.push(m.data)
    else if(m.type==='fault')faults.push(m)
    else if(m.type==='result')results.set(m.id,m)
  })
  const command=async command=>{
    const id=++serial
    worker.postMessage({type:'command',id,command,client:'test'})
    const result=await waitFor(()=>results.get(id))
    if(result.error)throw new Error(result.error)
    return result.result
  }
  return {worker,statuses,faults,command}
}
async function receiver() {
  const socket=dgram.createSocket('udp4')
  socket.bind(0,'127.0.0.1')
  await once(socket,'listening')
  const frames=[]
  socket.on('message',packet=>{
    if(packet.length>18&&packet.readUInt16LE(8)===0x5000)frames.push({at:performance.now(),data:Buffer.from(packet.subarray(18))})
  })
  return {socket,frames,port:socket.address().port}
}
async function freePort() {
  const socket=dgram.createSocket('udp4')
  socket.bind(0,'127.0.0.1')
  await once(socket,'listening')
  const {port}=socket.address()
  socket.close()
  return port
}

test('Il recupero mantiene i pad toggle separati e ignora le pressioni e la coda',()=>{
  const rig=demo(), project=rig.projects.demo
  const color={...project.base.color,fx:'Solid',palette:['#ff0088']}
  project.presets=[{id:'magenta',name:'Magenta',keys:['color'],fade:250,layer:{...project.base,color}}]
  project.livePads=[
    {slot:0,name:'Toggle',mode:'toggle',timing:0,entries:[{preset:'magenta',group:'wash'}]},
    {slot:1,name:'Flash',mode:'flash',timing:0,entries:[{preset:'magenta',group:'beam'}]},
    {slot:2,name:'In coda',mode:'toggle',timing:4,entries:[{preset:'magenta',group:'beam'}]}
  ]
  const engine=new Engine(rig,0)
  engine.changeDesk(0,'live2')
  engine.command({type:'blackout',value:false},0)
  engine.command({type:'master',value:.75},0)
  engine.command({type:'groupLevel',groups:['wash'],value:.4},0)
  engine.command({type:'smoke',value:true,fixture:'smoke-1'},0,'test')
  engine.command({type:'livePad',project:'demo',slot:0},0,'test')
  engine.command({type:'livePad',project:'demo',slot:1,phase:'press',pressId:'test-flash'},0,'test')
  engine.command({type:'livePad',project:'demo',slot:2},10,'test')
  assert.ok(engine.pendingPad&&engine.smoke&&engine.activePads.has(1))
  const state=JSON.parse(JSON.stringify(engine.captureRecovery()))
  const checkpoint={version:1,bootId:'boot-a',revision:4,state}
  assert.equal(recoveryForBoot(checkpoint,'boot-a',4,'demo'),null)
  assert.equal(recoveryForBoot(checkpoint,'boot-b',5,'demo'),null)
  assert.equal(recoveryForBoot(checkpoint,'boot-b',4,'other'),null)
  const restored=new Engine(rig,30)
  restored.restoreRecovery(recoveryForBoot(checkpoint,'boot-b',4,'demo'),30)
  assert.equal(restored.liveV2,true)
  assert.equal(restored.blackout,false)
  assert.equal(restored.master,.75)
  assert.equal(restored.levels.get('wash'),.4)
  assert.deepEqual([...restored.activePads.keys()],[0])
  assert.equal(restored.smoke,null)
  assert.equal(restored.pendingPad,null)
  assert.equal(restored.padLayers().get('wash').color.value.palette[0],'#ff0088')
  restored.command({type:'livePad',project:'demo',slot:0},31,'test')
  assert.equal(restored.padLayers().has('wash'),false)
})

test('Dopo un riavvio il worker aspetta la porta DMX del nodo prima di trasmettere', {timeout:10000}, async()=>{
  const rx=await receiver(), rig=workerRig(), bindPort=await freePort()
  const engine=new Engine(rig,0)
  engine.command({type:'mode',value:'live',arm:true},0)
  engine.command({type:'blackout',value:false},0)
  const w=await startWorker({config:rig,recoveryEnabled:true,revision:0,recovered:engine.captureRecovery()},bindPort,rx.port)
  const reply=Buffer.alloc(239)
  reply.write('Art-Net\0')
  reply.writeUInt16LE(0x2100,8)
  reply.writeUInt16BE(1,172)
  try{
    await waitFor(()=>w.statuses.at(-1)?.recoveryPending&&w.statuses.at(-1)?.net.ready)
    assert.equal(w.statuses.at(-1).blackout,true)
    reply[174]=64
    rx.socket.send(reply,bindPort,'127.0.0.1')
    await waitFor(()=>w.statuses.at(-1)?.net.nodes.length)
    assert.equal(w.statuses.at(-1).recoveryPending,true)
    assert.equal(rx.frames.length,0)
    reply[174]=128;reply[190]=1
    rx.socket.send(reply,bindPort,'127.0.0.1')
    await waitFor(()=>w.statuses.at(-1)?.net.nodes[0]?.outputs.includes(1))
    assert.equal(rx.frames.length,0)
    reply[190]=0
    rx.socket.send(reply,bindPort,'127.0.0.1')
    await waitFor(()=>w.statuses.at(-1)?.net.mode==='live'&&rx.frames.length)
    assert.equal(w.statuses.at(-1).blackout,false)
    assert.equal(w.statuses.at(-1).recoveryPending,false)
  }finally{await w.worker.terminate();rx.socket.close()}
})

test('Uscendo da Live il frame di blackout viene ripetuto e poi la trasmissione si chiude', {timeout:10000}, async()=>{
  const rx=await receiver()
  const w=await startWorker(workerRig(),await freePort(),rx.port)
  try{
    await w.command({type:'mode',value:'live',arm:true})
    await w.command({type:'blackout',value:false})
    await waitFor(()=>rx.frames.length>5)
    const switchedAt=performance.now()
    await w.command({type:'mode',value:'simulation'})
    await sleep(800)
    const after=rx.frames.filter(f=>f.at>switchedAt+5)
    assert.ok(after.length>=5,'frame sicuri ripetuti: '+after.length)
    const last=after.at(-1)
    assert.ok(after.slice(-5).every(f=>f.data.equals(last.data)),'Gli ultimi frame sono lo stesso frame sicuro')
    const count=rx.frames.length
    await sleep(300)
    assert.equal(rx.frames.length,count,'Dopo la finestra di sicurezza il socket è chiuso')
  }finally{await w.worker.terminate();rx.socket.close()}
})

test('Un errore interno non termina il worker: resta in blackout e continua a trasmettere', {timeout:10000}, async()=>{
  const rx=await receiver()
  const rig=workerRig()
  const w=await startWorker(rig,await freePort(),rx.port)
  let exited=false
  w.worker.on('exit',()=>{exited=true})
  try{
    await w.command({type:'mode',value:'live',arm:true})
    await w.command({type:'blackout',value:false})
    await waitFor(()=>rx.frames.length>3)
    const broken=structuredClone(rig)
    broken.projects.demo.patch[0].profile='profilo-assente'
    w.worker.postMessage({type:'config',config:broken})
    await waitFor(()=>w.faults.length>0)
    const count=rx.frames.length
    await sleep(500)
    assert.equal(exited,false)
    assert.ok(rx.frames.length>count+5,'Il nodo continua a ricevere frame')
    await waitFor(()=>w.statuses.at(-1)?.fault)
  }finally{await w.worker.terminate();rx.socket.close()}
})

test('Se la porta Art-Net è occupata all’accensione di Live il worker ritenta e lo segnala', {timeout:10000}, async()=>{
  const rx=await receiver()
  const blocker=dgram.createSocket('udp4')
  blocker.bind(0,'0.0.0.0')
  await once(blocker,'listening')
  const busy=blocker.address().port
  const w=await startWorker(workerRig(),busy,rx.port)
  try{
    await w.command({type:'mode',value:'live',arm:true})
    const warned=await waitFor(()=>w.statuses.find(s=>s.net.mode==='live'&&s.net.warning))
    assert.match(warned.net.warning,/non aperta/)
    blocker.close()
    await waitFor(()=>w.statuses.at(-1)?.net.ready,5000)
    await waitFor(()=>rx.frames.length>0)
  }finally{await w.worker.terminate();rx.socket.close()}
})

test('Tutto On resta acceso finché è premuto, porta le luci al bianco pieno e non attiva il fumo', ()=>{
  const e=new Engine(demo(),0)
  e.command({type:'blackout',value:false},0)
  e.command({type:'flash',value:true,groups:['all']},0,'owner')
  for(let t=190;t<=3000;t+=190)e.command({type:'renew'},t,'owner')
  const held=e.render(3050)
  const lights=held.fixture.filter(f=>!f.id.startsWith('smoke'))
  assert.ok(lights.every(f=>f.intensity===1&&f.color==='#ffffff'),'Bianco pieno dopo 3 s di pressione')
  assert.equal(held.smoke,null)
  assert.ok(held.fixture.every(f=>!f.smoke))
  e.command({type:'flash',value:false},3100,'owner')
  assert.ok(e.render(3150).fixture.some(f=>f.color!=='#ffffff'||f.intensity!==1),'Rilasciato torna allo show')
  e.command({type:'flash',value:true,groups:['all']},4000,'owner')
  assert.equal(e.render(4400).fixture[0].color,'#ffffff')
  assert.ok(e.render(4700).fixture.some(f=>f.color!=='#ffffff'||f.intensity!==1),'Senza rinnovo si spegne entro 650 ms')
})
