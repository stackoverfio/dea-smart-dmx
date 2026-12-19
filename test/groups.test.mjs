import test from 'node:test'
import assert from 'node:assert/strict'
import { demo } from '../test-support/demo.mjs'
import { layer } from '../server/model.mjs'
import { Engine } from '../server/engine.mjs'
import { groupColorPair } from '../server/group-color.mjs'
import { transferGroupZone } from '../public/group-zone.mjs'

const game={enabled:true,groupA:'beam',groupB:'wash',mode:'alternate',beats:1,colorA:'#ff0000',colorB:'#0000ff'}
const command=value=>({type:'groupColor',value,fade:0})
const getFixture=(state,id)=>state.fixture.find(f=>f.id===id)

test('Blackout toggles the current engine state even before the next status frame',()=>{
  const engine=new Engine(demo(),0)
  engine.command({type:'blackout',value:false},1)
  engine.command({type:'blackout',action:'toggle'},2)
  assert.equal(engine.blackout,true)
  engine.command({type:'blackout',action:'toggle'},3)
  assert.equal(engine.render(4).blackout,false)
})

test('Master reset returns all heads to their fixed calibrated position with dimmers off',()=>{
  const config=demo(), project=config.projects.demo
  project.base.move.zone='Stage'
  const head=project.patch[0]
  head.calibration.zones.Stage={x:.61,y:.73,xmin:.50,xmax:.79,ymin:.56,ymax:.86,manualCenter:true}
  head.calibration.smoothing=0
  project.presets=[{id:'next',name:'Next',keys:['dim'],fade:200,layer:structuredClone(project.base)}]
  project.livePads=[{slot:0,name:'Next',timing:4,entries:[{preset:'next',group:'wash'}]}]
  const engine=new Engine(config,0)
  engine.command({type:'blackout',value:false},0)
  const setDim=(groups,max)=>engine.command({type:'layer',key:'dim',groups,value:{...layer().dim,max}},0)
  setDim(['all'],.65)
  setDim(['beam'],.5)
  setDim(['wash'],.4)
  engine.command({type:'groupLevel',groups:['beam'],value:.4},0)
  engine.command({type:'master',value:.6},0)
  engine.command({type:'smart',value:{...engine.smart,enabled:true}},15)
  engine.command({type:'smoke',value:true,fixture:'smoke-1'},20,'client')
  engine.command({type:'flash',value:true,groups:['beam']},20,'client')
  engine.command({type:'raw',fixture:'wash-a-1',index:1,value:250},20,'client')
  engine.command({type:'livePad',slot:0,project:config.active},20,'client')
  const before=engine.render(200)
  assert.equal(before.smoke,'smoke-1')
  assert.equal(before.queuedPad.slot,0)
  const positionBefore=getFixture(before,head.id).position
  const panTilt=engine.patch[0].channels.filter(channel=>['pan','panFine','tilt','tiltFine'].includes(channel.kind))
  const positionSlots=()=>panTilt.map(channel=>engine.frames.get(0)[channel.index-1])
  const sentPosition=positionSlots()
  const all=engine.command({type:'resetLive',groups:['beam']},210)
  assert.deepEqual(all.base,project.base)
  assert.deepEqual(Object.keys(all.overrides),['all'])
  assert.equal(all.overrides.all.dim.value.fx,'Off')
  assert.equal(all.overrides.all.move.value.fx,'Static')
  assert.deepEqual(all.levels,{})
  assert.equal(engine.master,.6)
  const firstFrame=engine.render(260)
  assert.ok(firstFrame.fixture.every(f=>f.intensity===0&&f.move==='Static'))
  const firstPosition=getFixture(firstFrame,head.id).position
  assert.ok(firstPosition.some((value,axis)=>value!==positionBefore[axis]))
  assert.ok(firstPosition.every((value,axis)=>Math.abs(value-positionBefore[axis])<=head.calibration.maxSpeed*.06+1e-10))
  for(let now=320;now<3500;now+=60)engine.render(now)
  const stopped=engine.render(3500)
  assert.equal(stopped.blackout,false)
  assert.equal(stopped.smoke,null)
  assert.equal(stopped.queuedPad,null)
  assert.deepEqual(stopped.raw,{})
  assert.ok(stopped.fixture.every(f=>f.intensity===0&&f.move==='Static'))
  assert.deepEqual(getFixture(stopped,head.id).position,[.61,.73])
  const spot=project.patch.find(f=>f.id==='spot-1').calibration.zones.Stage
  assert.ok(getFixture(stopped,'spot-1').position.every((value,axis)=>Math.abs(value-[spot.x,spot.y][axis])<1e-7))
  assert.notDeepEqual(positionSlots(),sentPosition)
  const pan=Math.round(.61*65535), tilt=Math.round(.73*65535)
  assert.deepEqual(positionSlots(),[pan>>8,pan&255,tilt>>8,tilt&255])
  engine.command({type:'layer',key:'move',groups:['beam'],value:layer().move,fade:0},3600)
  const resumed=engine.render(3700)
  assert.notDeepEqual(getFixture(resumed,'beam-a-1').position,getFixture(stopped,'beam-a-1').position)
  assert.ok(getFixture(resumed,'spot-1').position.every((value,axis)=>Math.abs(value-[spot.x,spot.y][axis])<1e-7))
  assert.ok(resumed.fixture.every(f=>f.intensity===0))
})

test('Dimmer Off immediately darkens only the selected group and restores its configured range on exit',()=>{
  const engine=new Engine(demo(),0)
  engine.command({type:'blackout',value:false},0)
  engine.render(100)
  const dim={...layer().dim,min:.25,max:.75}
  const select=fx=>engine.command({type:'layer',key:'dim',value:{...dim,fx},groups:['beam']},100)
  select('Off')
  const state=engine.render(101)
  assert.equal(getFixture(state,'beam-a-1').intensity,0)
  assert.equal(getFixture(state,'wash-a-1').intensity,engine.project.base.dim.max)
  select('Solid')
  assert.equal(getFixture(engine.render(500),'beam-a-1').intensity,.75)
})

test('Color game alternates at beat boundaries and preserves other layers and fixtures',()=>{
  const rig=demo()
  const e=new Engine(rig,0)
  e.command({type:'bpm',value:120},0)
  e.command({type:'blackout',value:false},0)
  e.command({type:'layer',key:'color',value:{...layer().color,palette:['#00ff00']},groups:['beam'],fade:0},0)
  e.command(command(game),0)
  const before=e.render(499), after=e.render(500)
  assert.equal(getFixture(before,'beam-a-1').color,'#ff0000')
  assert.equal(getFixture(before,'wash-a-1').color,'#0000ff')
  assert.equal(getFixture(after,'beam-a-1').color,'#0000ff')
  assert.equal(getFixture(after,'wash-a-1').color,'#ff0000')
  assert.equal(getFixture(after,'spot-1').color,rig.projects.demo.base.color.palette[0])
  assert.equal(getFixture(after,'beam-a-1').move,'Circle')
  assert.equal(getFixture(after,'beam-a-1').intensity,rig.projects.demo.base.dim.max)
  e.command(command(null),520)
  assert.equal(getFixture(e.render(540),'beam-a-1').color,'#00ff00')
  assert.equal(e.render(541).groupColor.enabled,false)
})
test('Color crossfade is continuous and complementary, with deterministic group overlap',()=>{
  assert.deepEqual(groupColorPair({...game,mode:'crossfade',beats:4},2),[[.5,0,.5],[.5,0,.5]])
  assert.deepEqual(groupColorPair({...game,mode:'crossfade',beats:4},4),[[0,0,1],[1,0,0]])
  assert.deepEqual(groupColorPair({...game,mode:'split'},15),[[1,0,0],[0,0,1]])
  const rig=demo()
  rig.projects.demo.groups.find(g=>g.id==='wash').members.push('beam-a-1')
  const e=new Engine(rig,0)
  e.command(command(game),0)
  assert.equal(getFixture(e.render(25),'beam-a-1').color,'#ff0000')
  const changed=structuredClone(rig)
  changed.projects.demo.groups=changed.projects.demo.groups.filter(g=>g.id!=='wash')
  e.configure(changed,50)
  assert.equal(e.render(100).groupColor,null)
})
test('Color game rejects invalid groups and respects blackout',()=>{
  const rig=demo()
  rig.projects.demo.groups.push({id:'smoke',name:'Smoke',members:['smoke-1']})
  const e=new Engine(rig,0)
  assert.throws(()=>e.command(command({...game,groupB:'beam'}),0),/due gruppi/)
  assert.throws(()=>e.command(command({...game,groupB:'smoke'}),0),/almeno una luce/)
  e.command(command(game),0)
  assert.equal(getFixture(e.render(30),'beam-a-1').intensity,0)
  assert.equal(e.frames.get(0)[4],0)
})
test('Group transfer maps the rectangle and center onto each head’s limits',()=>{
  const source={limits:{xmin:0,xmax:1,ymin:.1,ymax:.9},
    zones:{Room:{x:.4,y:.5,xmin:.2,xmax:.55,ymin:.1,ymax:.7}}}
  const target={limits:{xmin:.22,xmax:.82,ymin:.2,ymax:.91},
    zones:{Room:{x:.7,y:.4,xmin:.6,xmax:.71,ymin:.3,ymax:.6}}, invertX:true,rotation:90}
  const original=structuredClone(target)
  const out=transferGroupZone(source,target,'Room')
  assert.ok(Math.abs(out.xmin-.34)<1e-10)
  assert.ok(Math.abs(out.xmax-.55)<1e-10)
  assert.equal(out.x,(out.xmin+out.xmax)/2)
  assert.equal(out.ymin,.2)
  assert.ok(Math.abs(out.ymax-.7325)<1e-10)
  assert.equal(out.y,(out.ymin+out.ymax)/2)
  assert.deepEqual(target,original)
  const empty={limits:target.limits,zones:{}}
  const fresh=transferGroupZone(source,empty,'Room')
  assert.deepEqual(fresh,out)
  source.zones.Room.manualCenter=true
  assert.deepEqual(transferGroupZone(source,{limits:source.limits},'Room'),source.zones.Room)
  const custom=transferGroupZone(source,target,'Room')
  assert.equal(custom.manualCenter,true)
  assert.ok(Math.abs(custom.x-.46)<1e-10)
  assert.ok(Math.abs(custom.y-.555)<1e-10)
})

test('Combo A/B modula solo i due gruppi, conserva Live e rispetta blackout e stop',()=>{
  const e=new Engine(demo(),0)
  e.command({type:'blackout',value:false},0)
  e.command({type:'bpm',value:120},0)
  const before=e.render(0)
  const level=(s,id)=>getFixture(s,id).intensity
  const a='beam-a-1',b='wash-a-1'
  e.command(command({...game,mode:'keep',dimMode:'alternate',dimBeats:2,depth:.5}),0)
  const first=e.render(500), second=e.render(1000)
  assert.equal(getFixture(first,a).color,getFixture(before,a).color)
  assert.equal(level(first,a),level(before,a))
  assert.equal(level(first,b),level(before,b)*.5)
  assert.equal(level(second,a),level(before,a)*.5)
  assert.equal(level(second,b),level(before,b))
  assert.equal(level(second,'spot-1'),level(before,'spot-1'))
  e.command({type:'blackout',value:true},1010)
  assert.equal(level(e.render(1020),b),0)
  e.command({type:'blackout',value:false},1030)
  e.command(command(null),1040)
  assert.equal(level(e.render(1050),a),level(before,a))
})

test('Combo A/B segue due intervalli indipendenti e sincronizza gli impulsi',()=>{
  const e=new Engine(demo(),0)
  e.command({type:'blackout',value:false},0)
  e.command({type:'bpm',value:120},0)
  const levels=t=>e.render(t).fixture.filter(f=>['beam-a-1','wash-a-1'].includes(f.id)).map(f=>f.intensity)
  const max=levels(0)
  for(const dimMode of ['pulse','beat']){
    e.command(command({...game,dimMode,dimBeats:2}),0)
    const a=levels(0),b=levels(500)
    assert.equal(a[0],a[1])
    assert.equal(b[0],b[1])
    assert.deepEqual(dimMode==='pulse'?b:a,max)
    assert.ok(dimMode==='pulse'?a[0]===0:b[0]===max[0]/8)
    assert.equal(getFixture(e.render(500),'beam-a-1').color,'#0000ff')
  }
  e.command(command({...game,mode:'wave',dimMode:'crossfade',dimBeats:1}),0)
  assert.deepEqual(levels(0),[max[0],0])
  assert.deepEqual(levels(500),[0,max[1]])
  assert.notDeepEqual(groupColorPair({...game,mode:'wave'},0),groupColorPair({...game,mode:'wave'},.5))
  const rainbow=groupColorPair({...game,mode:'rainbow'},.25)
  assert.notDeepEqual(rainbow[0],rainbow[1])
  for(const invalid of [{dimMode:'invalid'},{depth:1.1},{dimBeats:0},{mode:'keep',dimMode:'keep'}])
    assert.throws(()=>e.command(command({...game,...invalid}),0),/due gruppi/)
})

test('Le schede Combo hanno gruppi, avvio, fase e arresto indipendenti',()=>{
  const e=new Engine(demo(),0)
  e.command({type:'blackout',value:false},0)
  e.command({type:'bpm',value:120},0)
  const set=(part,value,t)=>e.command({type:'groupColor',part,value,fade:0},t)
  set('color',{...game,beats:2},0)
  set('dim',{groupA:'wash',groupB:'beam',dimMode:'alternate',dimBeats:2},500)
  const a=e.render(1000)
  assert.equal(getFixture(a,'beam-a-1').color,'#0000ff')
  assert.equal(getFixture(a,'beam-a-1').intensity,0)
  set('color',null,1010)
  assert.equal(getFixture(e.render(1500),'wash-a-1').intensity,0)
  set('color',game,1510)
  set('dim',null,1550)
  const b=e.render(1600)
  assert.ok(getFixture(b,'wash-a-1').intensity>0)
  assert.equal(getFixture(b,'beam-a-1').color,'#ff0000')
  set('color',null,1650)
  assert.equal(e.render(1700).groupColor.enabled,false)
})

for(const combo of [true,false])test('Accento passa a un solo faro per beat '+(combo?'in combo':'su un gruppo'),()=>{
  const rig=demo(),groups=rig.projects.demo.groups
  groups.find(g=>g.id==='wash').members.push('beam-a-1')
  const e=new Engine(rig,0)
  e.command({type:'bpm',value:120},0)
  const ids=new Set(groups.filter(g=>g.id==='beam'||combo&&g.id==='wash').flatMap(g=>g.members))
  if(combo)e.command(command({...game,mode:'accent'}),0)
  else e.command({type:'layer',key:'color',groups:['beam'],fade:0,
    value:{...layer().color,fx:'Accent',palette:[game.colorA,game.colorB],division:1,sync:true}},0)
  const seen=new Set()
  for(let i=0;i<ids.size;i++){
    const lights=e.render(500*i).fixture.filter(f=>ids.has(f.id))
    const b=lights.filter(f=>f.color===game.colorB)
    assert.equal(b.length,1)
    assert.equal(lights.filter(f=>f.color===game.colorA).length,lights.length-1)
    seen.add(b[0].id)
  }
  assert.equal(seen.size,ids.size)
})
