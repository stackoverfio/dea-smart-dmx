import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { upgrade } from '../server/socket.mjs'

function fakeSocket() {
  const socket=new EventEmitter()
  return Object.assign(socket,{writableLength:0,destroyed:false,writes:0,
    write(data){this.writes++;this.lastWrite=data},setNoDelay(){},end(){},destroy(){this.destroyed=true;this.emit('close')}})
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

test('Il MIDI accoda soltanto l’ultimo valore per un client lento',()=>{
  const socket=fakeSocket()
  const ws=upgrade(request,socket,Buffer.alloc(0),()=>{})
  socket.writableLength=600_000
  ws.sendLatest('prima')
  ws.sendLatest('ultima')
  assert.equal(socket.writes,1)
  assert.equal(socket.destroyed,false)
  socket.writableLength=0
  socket.emit('drain')
  assert.equal(socket.writes,2)
  assert.equal(socket.lastWrite.subarray(2).toString(),'ultima')
  socket.destroy()
})

test('Un client che non smaltisce i dati smette di ricevere lo stato già a 32 KB in coda', ()=>{
  const socket=fakeSocket()
  const ws=upgrade(request,socket,Buffer.alloc(0),()=>{})
  const handshake=socket.writes
  socket.writableLength=40_000
  ws.send('{"type":"status"}',true)
  assert.equal(socket.writes,handshake,'Niente stato accodato verso un client lento o morto')
  ws.send('{"type":"desk"}')
  assert.equal(socket.writes,handshake+1,'I messaggi importanti passano ancora')
  assert.equal(socket.destroyed,false)
})
