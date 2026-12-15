import test from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../server/engine.mjs'
import { demo } from '../test-support/demo.mjs'
import { validateConfig } from '../server/model.mjs'
import { addBuiltInProfiles } from '../server/catalog.mjs'

const start={type:'smoke',value:true,fixture:'smoke-1'}
const stop={type:'smoke',value:false}
const renew={type:'renew'}

test('Il fumo generico resta spento in Art-Net senza bloccare i fari convalidati',()=>{
  const rig=demo(), project=rig.projects.demo
  addBuiltInProfiles(rig)
  const smoke=project.patch.find(f=>f.id==='smoke-1')
  const light={...project.patch[0],profile:'amazon-moving-head-9ch',mode:'9ch'}
  project.patch=[light,smoke]
  project.groups=[]
  const engine=new Engine(rig,0)
  assert.equal(engine.liveReady(),true)
  engine.command({type:'mode',value:'live',arm:true},0)
  engine.command({type:'blackout',value:false},10)
  assert.throws(()=>engine.command(start,20,'owner'),/profilo della macchina del fumo/)
  assert.deepEqual(engine.render(25).smokeFixtures,[])
  assert.equal(engine.frames.get(smoke.universe)[smoke.address-1],0)
  const withoutLights=structuredClone(rig)
  withoutLights.projects.demo.patch=[smoke]
  assert.equal(new Engine(withoutLights,0).liveReady(),false)
  rig.fixtures.find(profile=>profile.id==='smoke').demo=false
  engine.configure(rig,30)
  assert.deepEqual(engine.render(35).smokeFixtures,['smoke-1'])
  engine.command(start,40,'owner')
  assert.equal(engine.render(45).smoke,'smoke-1')
})

test('Disabling timed smoke limits allows a longer hold and immediate restart, with lease and blackout still effective',()=>{
  const rig=demo()
  rig.projects.demo.settings.smokeLimitsEnabled=false
  validateConfig(rig)
  const e=new Engine(rig,0)
  e.command({type:'blackout',value:false},0)
  e.command(start,0,'owner')
  for(let t=300;t<=3600;t+=300)e.command(renew,t,'owner')
  assert.equal(e.render(3601).smoke,'smoke-1')
  e.command(stop,3602,'owner')
  assert.equal(e.render(3603).cooldown,0)
  e.command(start,3605,'second-owner')
  e.command(renew,4260,'second-owner')
  assert.equal(e.render(4261).smoke,null,'An expired lease cannot be renewed')
  e.command(start,4262,'owner')
  e.release('owner',4263)
  assert.equal(e.render(4264).smoke,null)
  e.command(start,4266,'owner')
  e.command({type:'blackout',value:true},4267)
  assert.equal(e.render(4268).smoke,null)
})
test('Legacy settings enforce smoke limits and enabling the limits applies them to an existing hold',()=>{
  const rig=demo()
  delete rig.projects.demo.settings.smokeLimitsEnabled
  validateConfig(rig)
  const e=new Engine(rig,0)
  e.command({type:'blackout',value:false},0)
  e.command(start,0,'owner')
  e.command(stop,200,'owner')
  assert.equal(e.render(201).cooldown,4999)
  const disabled=structuredClone(rig)
  disabled.projects.demo.settings.smokeLimitsEnabled=false
  e.configure(disabled,250)
  assert.equal(e.render(250).cooldown,0)
  e.command(start,260,'owner')
  for(let t=500;t<=2300;t+=300)e.command(renew,t,'owner')
  assert.equal(e.render(2301).smoke,'smoke-1')
  e.configure(rig,2302)
  assert.equal(e.render(2303).smoke,null)
  assert.equal(e.render(2303).cooldown,4999)
})
