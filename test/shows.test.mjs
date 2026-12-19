import test from 'node:test'
import assert from 'node:assert/strict'
import { demo } from '../test-support/demo.mjs'
import { layer, validateConfig } from '../server/model.mjs'
import { Engine } from '../server/engine.mjs'
import { openStorage } from '../server/storage.mjs'
import { applyShowAction, makeGuidedShow } from '../server/shows.mjs'
import { WizardTest } from '../server/wizard-output.mjs'

test('Show save and recall retain the rig, live settings and group layers without retaining momentary outputs',()=>{
  const rig=demo(), engine=new Engine(rig,0)
  engine.command({type:'blackout',value:false},0)
  engine.command({type:'smoke',value:true,fixture:'smoke-1'},0,'owner')
  engine.command({type:'master',value:.64},0)
  engine.command({type:'bpm',value:133},0)
  engine.command({type:'groupLevel',groups:['beam'],value:.6},0)
  engine.command({type:'layer',groups:['beam'],key:'move',value:{...layer().move,fx:'Wave'}},0)
  engine.command({type:'groupColor',value:{enabled:true,groupA:'beam',groupB:'wash',colorA:'#ff0000',
    colorB:'#0000ff',mode:'alternate',beats:4}},0)
  const saved=applyShowAction(rig,'save',{},engine.captureShow(),new Date('2026-12-10T12:00:00Z'))
  validateConfig(saved)
  assert.equal(saved.projects.demo.patch.length,15)
  assert.equal(saved.projects.demo.savedAt,'2026-12-10T12:00:00.000Z')
  assert.equal(saved.projects.demo.showState.clock.bpm,133)
  const db=openStorage(':memory:')
  assert.equal(db.save(saved,0),true)
  const reopened=new Engine(db.load().config,500)
  const output=reopened.render(500)
  assert.equal(output.blackout,true)
  assert.equal(output.master,.64)
  assert.equal(output.smoke,null)
  assert.equal(output.clock.bpm,133)
  assert.equal(output.levels.beam,.6)
  assert.equal(output.fixture.find(f=>f.id==='beam-a-1').move,'Wave')
  assert.equal(output.groupColor.enabled,true)
  assert.equal(reopened.live,false)
  reopened.command({type:'blackout',value:false},550)
  assert.equal(reopened.render(950).fixture.find(f=>f.id==='beam-a-1').color,'#ff0000')
  reopened.command({type:'bpm',value:110},1000)
  reopened.configure(saved,1500,true)
  assert.equal(reopened.render(1500).clock.bpm,133)
  assert.equal(reopened.render(1500).blackout,true)
  db.close()
})
test('Starting empty and copying separate the patch and settings, with global fixture profiles',()=>{
  const config=demo(), e=new Engine(config,0)
  const withEmpty=applyShowAction(config,'new',{name:'Palco B'},null)
  const withCopy=applyShowAction(withEmpty,'copy',{name:'Palco A 2'},e.captureShow())
  validateConfig(withCopy)
  const [id,empty]=Object.entries(withCopy.projects).find(([,p])=>p.name==='Palco B')
  const copy=Object.values(withCopy.projects).find(p=>p.name==='Palco A 2')
  assert.equal(withCopy.active,'demo')
  assert.equal(copy.patch.length,15)
  assert.equal(empty.patch.length,0)
  assert.deepEqual(empty.groups,[])
  assert.deepEqual(config.fixtures,withCopy.fixtures)
  copy.settings.rate=30
  assert.equal(withCopy.projects.demo.settings.rate,40)
  const loaded=applyShowAction(withCopy,'load',{id},null)
  assert.equal(loaded.active,id)
  assert.equal(withCopy.active,'demo')
  assert.throws(()=>applyShowAction(loaded,'save',{},e.captureShow()),/attivo è cambiato/)
  assert.throws(()=>applyShowAction(loaded,'new',{name:'palco b'},null),/già/)
})

test('Il wizard propone un patch senza salvarlo e crea lo show con layout e pad scelti',()=>{
  const config=demo(), before=structuredClone(config)
  const input={name:'Palco guidato',items:[
    {profile:'beam-a',mode:'standard',universe:1,count:2},
    {profile:'wash-a',mode:'standard',universe:2,count:1},
    {profile:'beam-a',mode:'standard',universe:1,count:1}
  ]}
  const preview=makeGuidedShow(config,{...input,preview:true})
  assert.deepEqual(config,before)
  assert.deepEqual(preview.patch.map(f=>[f.universe,f.address]),[[1,1],[1,11],[2,1],[1,21]])
  assert.deepEqual(preview.groups.map(g=>g.members.length),[3,1])
  const next=makeGuidedShow(config,{...input,positions:[{id:'fixture-1',x:.9,y:.8}],pads:['auto-moving-wave']})
  validateConfig(next)
  assert.deepEqual(config,before)
  const project=next.projects[next.active]
  assert.equal(project.base.move.fx,'Static')
  assert.deepEqual([project.patch[0].x,project.patch[0].y],[.9,.8])
  assert.deepEqual(project.livePads[0].entries,[{preset:'auto-moving-wave',group:'auto-moving',keys:['dim']}])
  assert.equal(new Engine(next,0).render(0).blackout,true)
  assert.deepEqual(preview.presets.filter(v=>v.id.includes('-move-')).map(v=>v.name),
    ['Teste mobili · Centro','Teste mobili · Cerchio','Teste mobili · Sweep X','Teste mobili · Sweep Y'])
  const full=makeGuidedShow(config,{...input,pads:preview.presets.map(p=>p.id)})
  assert.deepEqual(full.projects[full.active].livePads.map(p=>p.slot),[0,1,2,3,4,5,6,7,16,17])
  const moves=makeGuidedShow(config,{...input,name:'Palco movimento',pads:['auto-moving-move-center','auto-moving-move-sweep-y']})
  validateConfig(moves)
  const moved=moves.projects[moves.active]
  assert.deepEqual(moved.livePads.map(pad=>pad.entries[0].keys),[['move'],['move']])
  assert.equal(moved.presets.find(v=>v.id==='auto-moving-move-sweep-y').layer.move.fx,'Vertical Sweep')
  assert.throws(()=>makeGuidedShow(config,{...input,pads:['missing']}),/Preset del pad non disponibile/)
  assert.throws(()=>makeGuidedShow(config,{...input,items:[{...input.items[0],count:52}]}),/manca un blocco/)
})

test('La prova del wizard accende solo i fari in bianco a metà e rispetta il centro calibrato',()=>{
  const store=openStorage(':memory:')
  const {config}=store.load()
  store.close()
  const profile=config.fixtures.find(p=>p.id==='amazon-moving-head-9ch')
  const input={name:'Prova',items:[{profile:profile.id,mode:profile.modes[0].id,universe:1,count:1},
    {profile:'smoke',mode:config.fixtures.find(p=>p.id==='smoke').modes[0].id,universe:1,count:1}]}
  const next=makeGuidedShow(config,input)
  const project=next.projects[next.active]
  const first=new WizardTest('test')
  first.update(project,config.fixtures,null,0)
  const {frames,positions}=first.render(20)
  assert.deepEqual(positions['fixture-1'],[.5,.5])
  const [head,smoke]=project.patch, channels=profile.modes[0].channels
  const value=kind=>frames.get(1)[head.address+channels.find(c=>c.kind===kind).index-2]
  assert.equal(value('pan'),128)
  const dimRange=channels.find(c=>c.kind==='shutter').ranges.find(r=>r.role==='dimmer')
  assert.equal(value('shutter'),Math.round((dimRange.min+dimRange.max)/2))
  assert.ok(value('white')>0)
  assert.equal(value('red'),0)
  assert.equal(frames.get(1)[smoke.address-1],0)
  assert.equal(first.render(50,true).frames.get(1)[head.address+2],channels.find(c=>c.kind==='shutter').initial)
})

test('Il wizard e lo show vuoto conservano le porte Pioneer e usano MIDI con riserva manuale',()=>{
  const config=demo(),current=config.projects[config.active]
  current.djLink={interface:'eth1',interfaceMac:'c8:3d:fc:00:00:01',midiInput:'XDJ-XZ (2) MIDI 1',player:2,follow:false}
  current.music={source:'manual',bpm:131}
  const guided=makeGuidedShow(config,{name:'Nuovo',items:[{profile:'beam-a',mode:'standard',universe:1,count:1}]})
  const empty=applyShowAction(config,'new',{name:'Vuoto'},null)
  for(const p of [guided.projects[guided.active],Object.values(empty.projects).find(p=>p.name==='Vuoto')]){
    assert.deepEqual(p.djLink,{...current.djLink,follow:true,player:0,midiClock:true})
    assert.deepEqual(p.music,{source:'manual',bpm:131})
  }
  assert.equal(current.djLink.player,2)
})
