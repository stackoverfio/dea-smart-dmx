import assert from 'node:assert/strict'
import test from 'node:test'
import { addBuiltInProfiles } from '../server/catalog.mjs'
import { renderFixture } from '../server/fixture.mjs'
import { demo } from '../test-support/demo.mjs'
import { validateProfile } from '../server/model.mjs'

test('Mac Mah uses safe fixed colors and darkness in 4CH and independent dimming in 10CH',()=>{
  const config=demo()
  addBuiltInProfiles(config)
  const profile=config.fixtures.find(f=>f.id==='mac-mah-flat-par-7x12w-6in1')
  const [short,full]=profile.modes
  assert.deepEqual([short.footprint,full.footprint],[4,10])
  const broken=structuredClone(profile)
  broken.modes[0].channels[0].initial=10
  assert.throws(()=>validateProfile(broken),/blackout/)
  const frame=new Uint8Array(512), fixture={address:1}
  const state={position:[.5,.5],rgb:[1,1,1],components:[1,1,1,0,0,0],intensity:.5,
    master:1,smoke:false,strobe:0,optics:{},blackout:false,raw:{}}
  renderFixture(frame,fixture,short.channels,state)
  assert.deepEqual([...frame.slice(0,4)],[40,0,0,0])
  renderFixture(frame,fixture,short.channels,{...state,blackout:true,strobe:1})
  assert.deepEqual([...frame.slice(0,4)],[0,0,0,0])
  renderFixture(frame,fixture,full.channels,{...state,components:[0,0,0,1,.25,.5]})
  assert.deepEqual([...frame.slice(0,10)],[0,0,0,255,64,128,128,0,0,0])
})
