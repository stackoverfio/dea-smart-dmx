import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { ArtNet } from '../server/artnet.mjs'

test('UDP loopback: ArtPollReply seleziona il solo universo sottoscritto', {timeout:3000}, async()=>{
  const net=new ArtNet()
  net.start()
  const socket=net.socket
  try{
    await once(socket,'listening')
    assert.ok(net.ready)
    const frames=new Map([[3,new Uint8Array(512)],[4,new Uint8Array(512)]])
    const settings={ip:'127.0.0.1',broadcast:false,discovery:'127.0.0.1'}
    const received=[]
    socket.on('message',packet=>{if(packet.readUInt16LE(8)===0x5000)received.push(packet)})
    net.frames(frames,settings,performance.now())
    await sleep(70)
    assert.equal(received.length,0)
    const reply=Buffer.alloc(239)
    reply.write('Art-Net\0')
    reply.writeUInt16LE(0x2100,8)
    reply.write('Nodo loopback',26)
    reply.writeUInt16BE(1,172)
    reply[174]=128;reply[190]=3;reply[211]=1
    const replySeen=once(socket,'message')
    socket.send(reply,6454,'127.0.0.1')
    await replySeen
    const dmxSeen=once(socket,'message')
    net.frames(frames,settings,performance.now())
    await dmxSeen
    assert.deepEqual(received.map(p=>p.readUInt16LE(14)),[3])
    assert.equal(received[0].length,530)
    assert.equal(net.status(true).nodes[0].name,'Nodo loopback')
  }finally{net.stop()}
})
