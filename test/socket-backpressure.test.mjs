import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { upgrade } from '../server/socket.mjs'

function fakeSocket() {
  const socket=new EventEmitter()
  return Object.assign(socket,{writableLength:0,destroyed:false,writes:0,
    write(){this.writes++},setNoDelay(){},end(){},destroy(){this.destroyed=true;this.emit('close')}})
}
const request={method:'GET',headers:{'sec-websocket-version':'13',upgrade:'websocket','sec-websocket-key':'dGhlIHNhbXBsZSBub25jZQ=='}}

test('Con la coda piena lo stato si scarta, gli altri messaggi chiudono il client per farlo riconnettere', ()=>{
  const socket=fakeSocket()
  let closed=0
  const ws=upgrade(request,socket,Buffer.alloc(0),()=>{closed++})
  const handshake=socket.writes
  socket.writableLength=600_000
  ws.send('{"type":"status"}',true)
  assert.equal(socket.writes,handshake)
  assert.equal(socket.destroyed,false,'Uno stato perso viene sostituito dal successivo')
  ws.send('{"type":"desk"}')
  assert.equal(socket.destroyed,true,'Un messaggio di desk o config non può andare perso in silenzio')
  assert.equal(closed,1)
})
