import test from 'node:test'
import assert from 'node:assert/strict'
import {newSample,frame,received,trackCommand} from '../public/live-performance.mjs'

test('Live misura pause e byte UTF-8 senza conservare messaggi',()=>{
  const s=newSample(100)
  for(const time of [116,166,10166])frame(s,time)
  assert.deepEqual([s.frames,s.gap,s.stalls],[3,10000,1])
  received(s,'è',1)
  received(s,'abc',0.5)
  assert.deepEqual([s.bytes,s.messages,s.largest,s.parseMs],[5,2,3,1])
})

test('Live separa richieste contemporanee, risposte ed errori',()=>{
  const s=newSample(0), a=trackCommand(s), b=trackCommand(s)
  b(15,false)
  a(3000,true)
  assert.deepEqual([s.commands,s.pending,s.peak,s.errors,s.commandMs],[2,0,2,1,15])
  assert.equal(newSample(1).commandMs,null)
})
