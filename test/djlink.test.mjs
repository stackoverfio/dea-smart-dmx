import test from 'node:test'
import assert from 'node:assert/strict'
import { decodeDjLink, DjLinkMonitor } from '../server/djlink.mjs'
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
test('Pro DJ Link legge BPM nominali, pitch, beat e annuncio dai soli pacchetti attesi',()=>{
  const adjusted=beat(1,120,0x110000)
  assert.deepEqual(decodeDjLink(50001,adjusted),{kind:'beat',name:'XDJ-XZ',player:1,type:0x28,
    bpm:127.5,trackBpm:120,pitch:1.0625,beatInBar:3})
  const announcement=frame(0x36,6,'XDJ-XZ',12)
  announcement[0x24]=2
  assert.equal(decodeDjLink(50000,announcement).player,2)
  assert.equal(decodeDjLink(50001,adjusted.subarray(0,40)).kind,'other')
  assert.equal(decodeDjLink(50002,adjusted).kind,'other')
  assert.equal(decodeDjLink(50001,beat(1,120,0)).kind,'other')
  assert.equal(decodeDjLink(50001,Buffer.alloc(96)),null)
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
