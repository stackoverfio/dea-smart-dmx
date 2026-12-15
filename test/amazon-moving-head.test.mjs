import test from 'node:test'
import assert from 'node:assert/strict'
import { importers, renderFixture } from '../server/fixture.mjs'
import { planPatch } from '../server/patch.mjs'
import { openStorage } from '../server/storage.mjs'

test('Amazon Moving Head patches in 9-slot blocks and keeps reset inactive during strobo and blackout',()=>{
  const storage=openStorage(':memory:')
  try {
    const {config}=storage.load()
    const profile=config.fixtures.find(f=>f.id==='amazon-moving-head-9ch')
    assert.ok(profile)
    assert.equal(importers.native(profile).profile,profile)
    const [mode]=profile.modes
    const plan=planPatch(config.projects[config.active],config.fixtures,1,[{profile:profile.id,mode:mode.id,count:2}])
    assert.deepEqual(plan.map(f=>[f.address,f.footprint]),[[1,9],[10,9]])
    assert.deepEqual(mode.channels[2].ranges.map(r=>[r.min,r.max,r.role]),[
      [0,7,'closed'],[8,134,'dimmer'],[135,239,'strobe'],[240,255,'open']
    ])

    const frame=new Uint8Array(512)
    const state={position:[.5,.25],rgb:[1,.5,0],components:[1,.5,0,.25,0,0],intensity:.5,
      master:1,smoke:false,strobe:0,optics:{},blackout:false,raw:{9:175}}
    renderFixture(frame,plan[1],mode.channels,state)
    assert.deepEqual([...frame.subarray(9,18)],[128,64,71,255,128,0,64,128,0])
    renderFixture(frame,plan[1],mode.channels,{...state,strobe:1})
    assert.equal(frame[11],239)
    assert.equal(frame[17],0)
    renderFixture(frame,plan[1],mode.channels,{...state,strobe:1,blackout:true})
    assert.deepEqual([...frame.subarray(11,18)],[0,0,0,0,0,128,0])
  } finally { storage.close() }
})
