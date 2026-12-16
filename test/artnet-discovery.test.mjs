import assert from 'node:assert/strict'
import dgram from 'node:dgram'
import { EventEmitter } from 'node:events'
import { syncBuiltinESMExports } from 'node:module'
import os from 'node:os'
import test from 'node:test'
import { ArtNet, discoveryNetworks } from '../server/artnet.mjs'

const ipv4=(address,netmask='255.255.255.0')=>({family:'IPv4',address,netmask,internal:false})
const interfaces={eth0:[ipv4('10.20.30.1')],wlan0:[ipv4('192.168.50.1')],
  'sdmx-update':[ipv4('10.1.23.187')],peer:[ipv4('192.168.90.1','255.255.255.254')]}

test('Discovery prefers the configured local broadcast and falls back to local subnets only',()=>{
  assert.deepEqual(discoveryNetworks('10.20.30.255',interfaces).map(n=>n.broadcast),['10.20.30.255'])
  assert.deepEqual(discoveryNetworks('2.255.255.255',interfaces).map(n=>n.broadcast),['10.20.30.255','192.168.50.255'])
})

test('Discovery in simulation sends only ArtPoll and keeps its results after a bounded scan',t=>{
  const socket=new EventEmitter()
  const sent=[]
  let bound, closed=false
  socket.bind=(_port,_address,callback)=>{bound=callback}
  socket.setBroadcast=()=>{}
  socket.send=(packet,port,host,callback)=>{sent.push({opcode:packet.readUInt16LE(8),port,host});callback(null)}
  socket.close=()=>{closed=true}
  t.mock.method(dgram,'createSocket',()=>socket)
  t.mock.method(os,'networkInterfaces',()=>interfaces)
  syncBuiltinESMExports()
  const net=new ArtNet()
  try {
    net.discover('10.20.30.255',0)
    assert.throws(()=>net.discover('10.20.30.255',1),/già in corso/)
    bound()
    assert.deepEqual(sent,[{opcode:0x2000,port:6454,host:'10.20.30.255'}])
    const reply=Buffer.alloc(239)
    reply.write('Art-Net\0')
    reply.writeUInt16LE(0x2100,8)
    reply.write('Nodo test',26)
    reply.writeUInt16BE(1,172)
    reply[174]=128;reply[190]=3;reply[211]=1
    socket.emit('message',reply,{address:'192.168.50.9'})
    socket.emit('message',reply,{address:'10.20.30.2'})
    net.tick(3000)
    net.stop()
    assert.equal(closed,true)
    assert.deepEqual(net.status(false).discovery,{running:false,error:'',broadcasts:['10.20.30.255'],
      nodes:[{ip:'10.20.30.2',name:'Nodo test',ports:[3],outputs:[3],bindIndex:1,broadcast:'10.20.30.255'}]})
    assert.equal(net.status(false).sent,0)
  } finally {t.mock.restoreAll();syncBuiltinESMExports()}
})
