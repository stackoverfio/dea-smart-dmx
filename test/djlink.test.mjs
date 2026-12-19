import test from 'node:test'
import assert from 'node:assert/strict'
import { decodeDjLink, DjLinkMonitor, DjLinkReceiver } from '../server/djlink.mjs'
import { Engine } from '../server/engine.mjs'
import { demo } from '../test-support/demo.mjs'

function frame(length,type,name,offset=11){
  const packet=Buffer.alloc(length)
  packet.write('Qspt1WmJOL')
  packet[10]=type
  packet.write(name,offset)
  return packet
}
function beat(player,bpm=120,pitch=0x100000,beatInBar=3){
  const packet=frame(0x60,0x28,'XDJ-XZ')
  packet[0x21]=player
  packet.writeUIntBE(pitch,0x55,3)
  packet.writeUInt16BE(Math.round(bpm*100),0x5a)
  packet[0x5c]=beatInBar
  return packet
}
function deckStatus(player,flags,bpm,handoff=0xff){
  const packet=frame(0xcc,0x0a,'XDJ-XZ')
  packet[0x21]=player
  packet[0x89]=flags
  packet[0x9f]=handoff
  if(bpm){
    packet.writeUInt32BE(0x100000,0x8c)
    packet.writeUInt16BE(0x8000,0x90)
    packet.writeUInt16BE(bpm*100,0x92)
  }
  return packet
}
function mixerOnAir(players,sixChannels=false){
  const packet=frame(sixChannels?0x35:0x2d,0x03,'XDJ-XZ')
  for(const player of players)packet[(player<=4?0x23:0x28)+player]=1
  return packet
}
test('Pro DJ Link legge BPM nominali, pitch, beat e annuncio dai soli pacchetti attesi',()=>{
  const adjusted=beat(1,120,0x110000)
  assert.deepEqual(decodeDjLink(50001,adjusted),{kind:'beat',name:'XDJ-XZ',player:1,type:0x28,
    bpm:127.5,trackBpm:120,pitch:1.0625,beatInBar:3,intervals:[null,null,null,null,null,null]})
  const announcement=frame(0x36,6,'XDJ-XZ',12)
  announcement[0x24]=2
  assert.equal(decodeDjLink(50000,announcement).player,2)
  assert.equal(decodeDjLink(50001,adjusted.subarray(0,40)).kind,'other')
  assert.equal(decodeDjLink(50002,adjusted).kind,'other')
  assert.equal(decodeDjLink(50001,beat(1,120,0)).kind,'other')
  assert.equal(decodeDjLink(50001,Buffer.alloc(96)),null)
  assert.deepEqual(decodeDjLink(50001,mixerOnAir([2,4])).channels,[false,true,false,true])
  assert.deepEqual(decodeDjLink(50001,mixerOnAir([5,6],true)).channels,[false,false,false,false,true,true])
  assert.equal(decodeDjLink(50001,mixerOnAir([2]).subarray(0,0x2c)).kind,'other')
})
test('La diagnosi distingue valori assenti e scaduti e conta i pacchetti per deck',()=>{
  const monitor=new DjLinkMonitor()
  monitor.state='listening'
  const ip='169.254.10.13',packet=beat(1,120,0x120000)
  packet.writeUInt32BE(500,0x24)
  packet.writeUInt32BE(0xffffffff,0x28)
  packet.writeUInt32BE(1500,0x2c)
  monitor.receive(50001,ip,packet,100)
  monitor.receive(50001,ip,packet,110)
  const status=deckStatus(1,0x40,120)
  status.writeUInt32BE(37,0xa0)
  status.writeUInt16BE(0x1ff,0xa4)
  monitor.receive(50002,ip,status,150)
  const fresh=monitor.status(200).devices[0]
  assert.deepEqual(fresh.intervals,[444,null,1333,null,null,null])
  assert.deepEqual(fresh.ports,{50000:0,50001:2,50002:1})
  assert.equal(fresh.trackBeat,37)
  assert.equal(fresh.nextCue,null)
  assert.equal(fresh.bpmSource,'status')
  assert.equal(fresh.master,false)
  const stale=monitor.status(2800).devices[0]
  assert.equal(stale.master,null)
  assert.equal(stale.statusAgeMs,2650)
  assert.equal(stale.bpmFresh,false)
  assert.equal(stale.bpm,135)
})
test('On Air conserva il deck durante il mix e cambia subito quando resta solo il secondo',()=>{
  const monitor=new DjLinkMonitor()
  monitor.state='listening'
  const ip='169.254.10.13'
  monitor.receive(50002,ip,deckStatus(1,0x68,120),0)
  monitor.receive(50001,ip,mixerOnAir([1]),0)
  assert.equal(monitor.clock(0),120)
  monitor.receive(50002,ip,deckStatus(2,0x68,126),100)
  monitor.receive(50001,ip,mixerOnAir([1,2]),100)
  assert.equal(monitor.clock(100),120)
  monitor.receive(50001,ip,mixerOnAir([2]),200)
  assert.equal(monitor.clock(200),126)
  assert.deepEqual(monitor.status(200).mixerOnAir,[2])
  assert.deepEqual(monitor.status(200).devices.map(device=>device.onAir),[false,true])
  for(const time of [220,720])monitor.receive(50001,ip,beat(1),time)
  assert.equal(monitor.clock(720,1),120)
  assert.equal(monitor.status(2800).mixerOnAir,null)
})
test('Con più deck On Air all’avvio, il Tempo Master precede il numero di deck',()=>{
  const monitor=new DjLinkMonitor()
  monitor.state='listening'
  const ip='169.254.10.13'
  monitor.receive(50001,ip,mixerOnAir([1,2]),0)
  monitor.receive(50002,ip,deckStatus(1,0x40,120),10)
  monitor.receive(50002,ip,deckStatus(2,0x60,126),20)
  assert.equal(monitor.clock(20),126)
  monitor.resetSources()
  monitor.receive(50001,ip,mixerOnAir([1,2]),30)
  monitor.receive(50002,ip,deckStatus(2,0x40,126),40)
  monitor.receive(50002,ip,deckStatus(1,0x40,120),50)
  assert.equal(monitor.clock(50),120)
})
test('I fader scelgono il deck XDJ-XZ con beat regolari e il Pro DJ Link resta il fallback',()=>{
  const monitor=new DjLinkMonitor()
  monitor.state='listening'
  const ip='169.254.10.13'
  monitor.receive(50001,ip,beat(1),0)
  monitor.receive(50001,ip,beat(1),500)
  monitor.receive(50001,ip,beat(2,125),520)
  assert.equal(monitor.clock(520,0,[.4,1]),120)
  monitor.receive(50001,ip,beat(2,125),1000)
  monitor.receive(50002,ip,deckStatus(1,0x68,120),1005)
  assert.equal(monitor.clock(1010,0,[.4,1]),125)
  assert.deepEqual(monitor.midiBeat,{key:ip+'/2',at:1000})
  assert.equal(monitor.status(1010).selectedByMidi,true)
  assert.equal(monitor.clock(1015,1,[.4,1]),120)
  assert.equal(monitor.status(1015).selectedByMidi,false)
  assert.equal(monitor.clock(1020),120)
  assert.equal(monitor.clock(4000,0,[0,1]),null)
})
test('Il nuovo Tempo Master prende il clock al primo stato, anche mentre il vecchio si dichiara Master',()=>{
  const monitor=new DjLinkMonitor()
  monitor.state='listening'
  const ip='169.254.10.13'
  monitor.receive(50002,ip,deckStatus(1,0x60,120),0)
  assert.equal(monitor.clock(0),120)
  monitor.receive(50002,ip,deckStatus(1,0x60,120,2),500)
  assert.equal(monitor.clock(500),120)
  monitor.receive(50002,ip,deckStatus(2,0x78,126),510)
  assert.equal(monitor.clock(510),126)
  monitor.receive(50002,ip,deckStatus(1,0x60,120),520)
  assert.equal(monitor.clock(520),126)
  const {selected,devices}=monitor.status(520)
  assert.equal(selected,ip+'/2')
  const {playing,sync,onAir,beatAgeMs}=devices[1]
  assert.deepEqual({playing,sync,onAir,beatAgeMs},{playing:true,sync:true,onAir:true,beatAgeMs:null})
  assert.equal(monitor.clock(520,1),null)
  assert.equal(monitor.clock(3100),null)
})
test('Un Master privo di tempo nello stato si aggancia al suo primo beat valido',()=>{
  const monitor=new DjLinkMonitor()
  monitor.state='listening'
  const ip='169.254.10.13'
  monitor.receive(50002,ip,deckStatus(1,0x60,120),0)
  monitor.receive(50002,ip,deckStatus(2,0x60),200)
  assert.equal(monitor.clock(200),120)
  monitor.receive(50001,ip,beat(2,124),300)
  assert.equal(monitor.clock(300),124)
})
test('Pro DJ Link segue una sorgente stabile e torna al clock interno quando i beat cessano',()=>{
  const monitor=new DjLinkMonitor()
  monitor.state='listening'
  const ip='169.254.10.13'
  monitor.receive(50001,ip,beat(1),0)
  monitor.receive(50001,ip,beat(1),10)
  assert.equal(monitor.clock(10),null)
  monitor.receive(50001,ip,beat(1),500)
  assert.equal(monitor.clock(500),120)
  for(const time of [520,1020])monitor.receive(50001,ip,beat(2,121),time)
  assert.equal(monitor.clock(1020),120)
  assert.equal(monitor.clock(1020,2),121)
  const status=frame(0xcc,0x0a,'XDJ-XZ')
  status[0x21]=1
  status[0x89]=0x20
  monitor.receive(50002,ip,status,1030)
  assert.equal(monitor.clock(1030),120)
  assert.equal(monitor.status(1030).devices[0].master,true)
  assert.equal(monitor.clock(4000),null)
  monitor.carrier=false
  assert.equal(monitor.clock(1050),null)

  const engine=new Engine(demo(),0)
  engine.command({type:'bpm',value:133},0)
  engine.useDjLinkTempo(500,120)
  assert.equal(engine.clock.source,'djlink')
  assert.equal(engine.clock.bpm,120)
  assert.deepEqual(engine.captureShow().showState.clock,{bpm:133,source:'manual'})
  const phase=engine.clock.at(1500)
  engine.useDjLinkTempo(1500,null)
  assert.equal(engine.clock.at(1500),phase)
  assert.equal(engine.clock.bpm,133)
  assert.equal(engine.clock.source,'manual')
})

test('Se Pioneer cade subentra il BPM manuale e al ritorno si riaggancia', () => {
  const engine=new Engine(demo(),0)
  engine.command({type:'bpm',value:133},0)
  engine.useDjLinkTempo(500,126,null,true)
  const phase=engine.clock.at(1500)
  engine.useDjLinkTempo(1500,null,null,true)
  assert.equal(engine.clock.source,'manual')
  assert.equal(engine.clock.bpm,133)
  assert.equal(engine.clock.at(1500),phase)
  assert.deepEqual(engine.captureShow().showState.clock,{bpm:133,source:'manual'})
  engine.useDjLinkTempo(2000,null,null,true)
  assert.equal(engine.clock.source,'manual')
  // Il segnale torna: la riserva resta quella di prima del Pioneer.
  engine.useDjLinkTempo(2500,128,null,true)
  assert.equal(engine.clock.source,'djlink')
  engine.useDjLinkTempo(3000,null,null,false)
  assert.equal(engine.clock.source,'manual')
  assert.equal(engine.clock.bpm,133)
  // Un TAP durante la perdita di segnale prende il comando.
  engine.useDjLinkTempo(3500,126,null,true)
  engine.useDjLinkTempo(4000,null,null,true)
  engine.command({type:'tap'},4100)
  engine.command({type:'tap'},4600)
  assert.equal(engine.clock.source,'tap')
  engine.useDjLinkTempo(4700,null,null,true)
  assert.equal(engine.clock.source,'tap')
})

test('Il reinserimento rapido della console riapre il ricevitore anche con lo stesso nome',()=>{
  const receiver=new DjLinkReceiver()
  receiver.configure({interface:'eth2',ifindex:8})
  const first=receiver.monitor
  receiver.configure({interface:'eth2',ifindex:8})
  assert.equal(receiver.monitor,first)
  receiver.configure({interface:'eth2',ifindex:9})
  assert.notEqual(receiver.monitor,first)
})
