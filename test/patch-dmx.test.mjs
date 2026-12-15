import test from 'node:test'
import assert from 'node:assert/strict'
import { dmxDestination, dmxSegments } from '../public/patch-dmx.mjs'

test('A 13-slot fixture crossing a grid row keeps its contiguous footprint',()=>{
  assert.deepEqual(dmxSegments(157,13),[
    {address:157,column:13,length:4,row:10},
    {address:161,column:1,length:9,row:11}
  ])
  assert.deepEqual(dmxSegments(510,13),[{address:510,column:14,length:3,row:32}])
  assert.deepEqual(dmxSegments(512,1),[{address:512,column:16,length:1,row:32}])
  assert.deepEqual(dmxSegments(0,3),[{address:1,column:1,length:2,row:1}])
})
test('Drop accepts free ranges and excludes the fixture’s original block from conflicts',()=>{
  const moving={id:'a',address:1,size:8,name:'Test A'}
  const fixed={id:'b',address:15,size:13,name:'Test B'}
  const rig=[moving,fixed]
  assert.deepEqual(dmxDestination(rig,moving,7),{ok:true,end:14})
  assert.deepEqual(dmxDestination(rig,moving,505),{ok:true,end:512})
  assert.match(dmxDestination(rig,moving,8).reason,/Test B/)
  assert.match(dmxDestination(rig,moving,27).reason,/Test B/)
  assert.equal(dmxDestination(rig,moving,28).ok,true)
  assert.equal(dmxDestination(rig,moving,0).ok,false)
  assert.equal(dmxDestination(rig,moving,506).ok,false)
  assert.equal(dmxDestination(rig,moving,NaN).ok,false)
})
