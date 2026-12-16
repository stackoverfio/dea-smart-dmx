import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { addBuiltInProfiles } from '../server/catalog.mjs'
import { openStorage } from '../server/storage.mjs'
import { Engine } from '../server/engine.mjs'
import { renderFixture } from '../server/fixture.mjs'
import { demo } from '../test-support/demo.mjs'
import { defaultPalette, validateConfig } from '../server/model.mjs'
import { fixturesFromPlan, planPatch } from '../server/patch.mjs'
import { updatePatchDefaults } from '../server/patch-defaults.mjs'

const mhl74='beamz-mhl74-8-13'
const setup=()=>{
  const rig=demo()
  assert.ok(addBuiltInProfiles(rig))
  return {rig,p:rig.projects.demo,fixture:rig.fixtures.find(p=>p.id===mhl74)}
}
test('Il patch genera gruppi protetti per modalità e preset dimmer riutilizzabili',()=>{
  const {rig,p}=setup()
  const head=p.patch[0], fixed=p.patch.find(f=>f.profile==='wash-a'), smoke=p.patch.at(-1)
  const manual={id:'auto-moving',name:'Custom',members:[head.id,fixed.id]}
  p.groups=[manual]
  p.patch=[head,fixed,smoke]
  updatePatchDefaults(rig)
  validateConfig(rig)
  const moving=p.groups.find(g=>g.automatic==='moving'), fixedGroup=p.groups.find(g=>g.automatic==='fixed')
  assert.notEqual(moving.id,manual.id)
  assert.deepEqual(moving.members,[head.id])
  assert.deepEqual(fixedGroup.members,[fixed.id])
  assert.equal(p.presets.length,6)
  const presets=p.presets.filter(v=>v.group===moving.id)
  const [on,strobe,wave]=presets
  assert.deepEqual([on.layer.dim.fx,on.layer.dim.min,on.layer.dim.max],['Solid',1,1])
  assert.deepEqual([strobe.layer.dim.fx,strobe.layer.dim.sync,strobe.fade],['Strobe',true,0])
  assert.deepEqual([wave.layer.dim.fx,wave.layer.dim.sync],['Pulse',true])
  assert.ok(presets.every(v=>v.automatic&&v.keys.length===1&&v.keys[0]==='dim'))
  p.base.dim.fx='Off'
  const engine=new Engine(rig,0)
  engine.command({type:'blackout',value:false},0)
  engine.command({type:'preset',id:on.id},0)
  assert.deepEqual(engine.render(25).fixture.map(f=>[f.id,f.intensity]),[[head.id,1],[fixed.id,0],[smoke.id,0]])

  const next=structuredClone(rig), project=next.projects.demo
  project.groups=project.groups.filter(g=>g.id!==moving.id)
  project.presets.find(v=>v.id===on.id).layer.dim.max=.5
  project.presets.find(v=>v.id===on.id).layer.dim.min=.5
  updatePatchDefaults(next,rig)
  assert.deepEqual(project.groups,p.groups)
  assert.deepEqual(project.presets,p.presets)
  updatePatchDefaults(next)
  assert.deepEqual(project.presets,p.presets)

  project.groups[0].members=[head.id]
  project.patch=project.patch.filter(f=>f.id!==fixed.id)
  updatePatchDefaults(next,rig)
  validateConfig(next)
  assert.equal(project.groups.some(g=>g.automatic==='fixed'),false)
  assert.equal(project.presets.length,3)
})
test('A new show starts with an empty patch and the four real models plus smoke',()=>{
  const storage=openStorage(':memory:')
  try{
    const {config}=storage.load()
    assert.deepEqual(config.projects[config.active].patch,[])
    assert.deepEqual(config.fixtures.map(profile=>profile.id).sort(),[
      'amazon-moving-head-9ch','beamz-bt410-par-151347',mhl74,'mac-mah-flat-par-7x12w-6in1','smoke'
    ])
    assert.deepEqual(config.fixtures.filter(profile=>profile.demo).map(profile=>profile.id),[])
  } finally {storage.close()}
})
test('Palette migration updates stock RGB colors without replacing custom palettes or pad sources',()=>{
  const folder=mkdtempSync(join(tmpdir(),'stock-palette-'))
  const path=join(folder,'legacy.db')
  const previous=['#38e6af','#725dff','#ff6395']
  try{
    const storage=openStorage(path)
    const {config,revision}=storage.load()
    const show=config.projects[config.active]
    show.base.color.palette=previous
    show.showState=new Engine(config,0).captureShow().showState
    show.presets=[{id:'color',name:'Colore salvato',fade:0,keys:['color'],layer:structuredClone(show.base)}]
    config.projects.custom={...structuredClone(show),name:'Personalizzato'}
    const custom=config.projects.custom
    custom.base.color.palette=['#bbbbbb','#cc66aa']
    assert.ok(storage.save(config,revision))
    storage.close()
    const legacy=new DatabaseSync(path)
    legacy.exec('PRAGMA user_version=7')
    legacy.close()
    const migrated=openStorage(path)
    try {
      const {config:saved}=migrated.load()
      assert.deepEqual(saved.projects.main.base.color.palette,defaultPalette)
      assert.deepEqual(saved.projects.main.showState.base.color.palette,defaultPalette)
      assert.deepEqual(saved.projects.main.presets[0].layer.color.palette,previous)
      assert.deepEqual(saved.projects.custom,custom)
    } finally {migrated.close()}
  } finally {rmSync(folder,{recursive:true,force:true})}
})
test('An existing database removes only bundled test fixtures and their references',()=>{
  const folder=mkdtempSync(join(tmpdir(),'patch-catalog-'))
  try{
    const path=join(folder,'legacy.db')
    const config=demo()
    const project=config.projects.demo
    const [sample]=project.patch
    const smoke=project.patch.find(f=>f.profile==='smoke')
    const userProfile={...structuredClone(config.fixtures[0]),id:'user-fixture',manufacturer:'Custom'}
    const userFixture={...structuredClone(sample),id:'my-fixture',profile:userProfile.id,universe:1,address:77}
    config.fixtures.push(userProfile)
    project.patch.push(userFixture)
    project.groups.push({id:'mixed',name:'Gruppo misto',members:[sample.id,userFixture.id,smoke.id]})
    const position=f=>({id:f.id,x:f.x,y:f.y,angle:f.angle})
    project.layouts.push({id:'stage',name:'Palco',positions:[position(sample),position(userFixture)]})
    const old=new DatabaseSync(path)
    old.exec('CREATE TABLE configuration (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, payload TEXT NOT NULL); PRAGMA user_version=1;')
    old.prepare('INSERT INTO configuration VALUES(1,7,?)').run(JSON.stringify(config))
    old.close()
    const migrated=openStorage(path)
    try{
      const data=migrated.load()
      assert.equal(data.revision,13)
      const saved=data.config.projects.demo
      assert.deepEqual(saved.patch,[smoke,userFixture])
      assert.deepEqual(saved.groups.find(g=>g.id==='mixed').members,[userFixture.id,smoke.id])
      assert.deepEqual(saved.layouts[0].positions,[position(userFixture)])
      assert.deepEqual(saved.settings,project.settings)
      assert.deepEqual(data.config.fixtures.find(p=>p.id===userProfile.id),userProfile)
      assert.equal(data.config.fixtures.find(p=>p.id==='smoke').model,'Macchina del fumo')
      assert.equal(data.config.fixtures.find(p=>p.id==='smoke').demo,false)
      assert.equal(data.config.fixtures.some(p=>p.manufacturer==='Demo'),false)
      const fixture=data.config.fixtures.find(p=>p.id===mhl74)
      assert.deepEqual(fixture.modes.map(m=>m.footprint),[8,13])
      assert.equal(fixture.demo,false)
      const bytes=readFileSync(new URL('../public'+fixture.icon,import.meta.url))
      assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
    } finally {migrated.close()}
    const reopened=openStorage(path)
    assert.equal(reopened.load().revision,13)
    reopened.close()
  } finally {rmSync(folder,{recursive:true,force:true})}
})
test('Mixed 8/13-channel patch uses the first contiguous block for each fixture',()=>{
  const {rig,p}=setup()
  const wash=p.patch.find(f=>f.profile==='wash-b')
  p.patch=[{...wash,address:9,name:'MHL74 1'},{...wash,id:'block',address:28}]
  p.groups=[]
  const source=structuredClone(p.patch)
  const items=[{profile:mhl74,mode:'13ch',count:1},{profile:mhl74,mode:'8ch',count:2}]
  const proposal=planPatch(p,rig.fixtures,0,items)
  assert.deepEqual(proposal.map(f=>[f.address,f.footprint]),[[15,13],[1,8],[34,8]])
  assert.deepEqual(proposal.map(f=>f.name),['MHL74 2','MHL74 3','MHL74 4'])
  assert.deepEqual(p.patch,source)
  p.patch.push(...fixturesFromPlan(p,proposal))
  validateConfig(rig)
  assert.equal(new Set(p.patch.map(f=>f.id)).size,p.patch.length)
})
test('A batch with missing modes or insufficient space leaves all patch data untouched',()=>{
  const {rig,p}=setup()
  const original=structuredClone(p)
  assert.throws(()=>planPatch(p,rig.fixtures,0,[{profile:mhl74,mode:'',count:2}]),/modalità/)
  assert.throws(()=>planPatch(p,rig.fixtures,0,[{profile:mhl74,mode:'8ch',count:1},{profile:mhl74,mode:'13ch',count:50}]),/canali contigui/)
  assert.deepEqual(p,original)
  assert.deepEqual(planPatch(p,rig.fixtures,2,[{profile:mhl74,mode:'8ch',count:2}]).map(f=>f.address),[1,9])
})
test('MHL74 combined function stays in the dimmer range and defaults to closed on blackout',()=>{
  const {fixture,p}=setup()
  const f={...p.patch[0],address:1}, data=new Uint8Array(512)
  const light={position:[.5,.25],rgb:[1,0,0],components:[1,0,0,0,0,0],intensity:.5,
    master:1,smoke:false,strobe:0,optics:{},blackout:false,raw:{}}
  for(const mode of fixture.modes){
    const dimmer=mode.channels.find(c=>c.kind==='shutter').index-1
    const red=mode.channels.find(c=>c.kind==='red').index-1
    renderFixture(data,f,mode.channels,light)
    assert.equal(data[dimmer],71)
    assert.equal(data[red],255)
    renderFixture(data,f,mode.channels,{...light,intensity:0})
    assert.equal(data[dimmer],0)
    renderFixture(data,f,mode.channels,{...light,intensity:1,raw:{[dimmer+1]:255}})
    assert.equal(data[dimmer],134)
    renderFixture(data,f,mode.channels,{...light,strobe:.25})
    assert.equal(data[dimmer],161)
    renderFixture(data,f,mode.channels,{...light,strobe:.25,blackout:true})
    assert.equal(data[dimmer],0)
  }
  assert.deepEqual([...data.subarray(10,13)],[0,0,0])
})
