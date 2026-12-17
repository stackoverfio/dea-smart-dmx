import test from 'node:test'
import assert from 'node:assert/strict'
import {liveStream} from '../server/live-stream.mjs'
import {linkStats} from '../server/host-monitor.mjs'

const sample=(at,master=1)=>({clock:{beats:at/500,bpm:120,source:'manual'},net:{sent:at,mode:'live'},
  master,fixture:[{id:'one',intensity:master,color:'red'},{id:'two',intensity:1}]})

test('Un solo stato in volo e recupero diretto dell’ultimo livello',()=>{
  const stream=liveStream(sample(0),0)
  assert.equal(stream.next(sample(100,.4),100),null)
  assert.equal(stream.ack(0),true)
  assert.equal(stream.next(sample(200),200),null)
  const one=stream.next(sample(300,.8),300)
  assert.deepEqual(one,{type:'delta',seq:1,value:{master:.8},changes:[[0,{intensity:.8}]]})
  assert.equal(stream.ack(0),false)
  for(let t=400;t<=1300;t+=100)assert.equal(stream.next(sample(t,.7),t),null)
  assert.equal(stream.ack(1),true)
  const two=stream.next(sample(1400,.2),1400)
  assert.deepEqual(two.value,{master:.2})
  assert.deepEqual(two.changes,[[0,{intensity:.2}]])
  assert.equal(stream.ack(2),true)
  assert.equal(stream.next(sample(1500,.2),1500),null)
  const sync=stream.next(sample(2000,.2),2000)
  assert.equal(sync.value.clock.beats,4)
  assert.equal(sync.value.net.sent,2000)
})

test('Clock, patch, blackout e stato iniziale mancante',()=>{
  const stream=liveStream(null,0)
  stream.ack(0)
  assert.deepEqual(stream.next(sample(100),100).value,sample(100))
  stream.ack(1)
  const changed=sample(200)
  changed.clock.beats+=.5
  changed.fixture.reverse()
  assert.deepEqual(stream.next(changed,200).value.fixture,changed.fixture)
  stream.ack(2)
  const tempo=sample(300)
  tempo.clock.bpm=140
  assert.equal(stream.next(tempo,300).value.clock.bpm,140)
  stream.ack(3)
  assert.equal(stream.next({...sample(400),blackout:true},400).value.blackout,true)
})

test('Diagnostica di rete opzionale e separazione delle stazioni Wi-Fi',()=>{
  const station='Station abc\n signal: -43 dBm\n tx retries: 5\n tx failed: 2\n'
  const result=linkStats('channel 6 (2437 MHz)',station,'0 830 local remote\n rtt:3.5/1 retrans:0/8')
  assert.deepEqual(result,{channel:6,mhz:2437,signal:-43,retries:5,failed:2,rtt:3.5,retrans:8,queued:830})
  assert.equal(linkStats(null,station+station,null).signal,null)
  assert.equal(linkStats(null,null,null).rtt,null)
})
