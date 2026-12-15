import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { addBuiltInProfiles } from '../server/catalog.mjs'
import { openStorage } from '../server/storage.mjs'
import { renderFixture } from '../server/fixture.mjs'
import { demo } from '../test-support/demo.mjs'
import { validateProfile } from '../server/model.mjs'
import { planPatch } from '../server/patch.mjs'

const id='beamz-bt410-par-151347'
const rig=demo()
addBuiltInProfiles(rig)
const profile=rig.fixtures.find(f=>f.id===id)

test('BT410 has two manual footprints, with fixed RGBW and three independent ring banks in 22CH',()=>{
  validateProfile(profile)
  assert.deepEqual(profile.modes.map(m=>m.footprint),[10,22])
  for(const mode of profile.modes){
    assert.deepEqual(mode.channels.map(c=>c.index),Array.from({length:mode.footprint},(_,i)=>i+1))
    assert.ok(mode.channels.every(c=>!c.kind.startsWith('pan')&&!c.kind.startsWith('tilt')))
    const [colors,temp,program,speed]=mode.channels.slice(-4)
    for(const c of [colors,temp,program]){
      assert.equal(c.kind,'special')
      assert.equal(c.initial,0)
      assert.equal(c.ranges[0].min,0)
      assert.equal(c.ranges.at(-1).max,255)
      assert.ok(c.ranges.slice(1).every((r,i)=>r.min===c.ranges[i].max+1))
    }
    assert.equal(speed.initial,0)
  }
  assert.deepEqual(profile.modes[1].channels.slice(6,18).filter(c=>c.kind==='red').map(c=>c.index),[7,11,15])
  const plan=planPatch(rig.projects.demo,rig.fixtures,1,[{profile:id,mode:'10ch',count:1},{profile:id,mode:'22ch',count:1}])
  assert.deepEqual(plan.map(p=>[p.address,p.footprint]),[[1,10],[11,22]])
  const bytes=readFileSync(new URL('../public'+profile.icon,import.meta.url))
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
})
test('BT410 sends steady light, limits strobo values to 64–95 and closes the master on blackout',()=>{
  const f={address:1}, v={position:[.5,.5],rgb:[1,.5,0],components:[1,.5,0,.25,0,0],intensity:.5,
    master:1,smoke:false,strobe:0,optics:{},blackout:false,raw:{}}
  for(const mode of profile.modes){
    const frame=new Uint8Array(512)
    renderFixture(frame,f,mode.channels,v)
    assert.deepEqual([...frame.subarray(0,6)],[128,32,255,128,0,64])
    if(mode.footprint===22)assert.deepEqual([...frame.subarray(6,18)],[255,128,0,64,255,128,0,64,255,128,0,64])
    assert.deepEqual([...frame.subarray(mode.footprint-4,mode.footprint)],[0,0,0,0])
    renderFixture(frame,f,mode.channels,{...v,strobe:.5})
    assert.equal(frame[1],80)
    renderFixture(frame,f,mode.channels,{...v,strobe:1})
    assert.equal(frame[1],95)
    renderFixture(frame,f,mode.channels,{...v,strobe:1,blackout:true})
    assert.deepEqual([...frame.subarray(0,6)],[0,32,0,0,0,0])
  }
})
test('Catalog migration adds BT410 once and preserves every existing show and MHL74 profile',()=>{
  const folder=mkdtempSync(join(tmpdir(),'bt410-catalog-'))
  try{
    const path=join(folder,'legacy.db')
    const config=demo()
    addBuiltInProfiles(config,['beamz-mhl74-8-13'])
    config.fixtures.find(f=>f.id==='beamz-mhl74-8-13').model='MHL74 utente'
    const old=new DatabaseSync(path)
    old.exec('CREATE TABLE configuration (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, payload TEXT NOT NULL); PRAGMA user_version=2;')
    old.prepare('INSERT INTO configuration VALUES(1,8,?)').run(JSON.stringify(config))
    old.close()
    const migrated=openStorage(path)
    const first=migrated.load()
    assert.equal(first.revision,13)
    assert.deepEqual(first.config.projects.demo.patch,config.projects.demo.patch.filter(f=>f.profile==='smoke'))
    assert.equal(first.config.fixtures.find(f=>f.id==='beamz-mhl74-8-13').model,'MHL74 utente')
    assert.equal(first.config.fixtures.filter(f=>f.id===id).length,1)
    assert.equal(first.config.fixtures.filter(f=>f.id==='amazon-moving-head-9ch').length,1)
    assert.equal(first.config.fixtures.filter(f=>f.id==='mac-mah-flat-par-7x12w-6in1').length,1)
    migrated.close()
    const reopened=openStorage(path)
    assert.equal(reopened.load().revision,13)
    reopened.close()
  } finally {rmSync(folder,{recursive:true,force:true})}
})
