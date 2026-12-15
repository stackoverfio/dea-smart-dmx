import test from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../server/engine.mjs'
import { validateConfig } from '../server/model.mjs'
import { addBuiltInProfiles } from '../server/catalog.mjs'
import { demo } from '../test-support/demo.mjs'

test('New shows start with full movement and dimmer ranges and saturated RGB colors',()=>{
  const {base}=demo().projects.demo
  assert.deepEqual([base.move.x,base.move.y],[1,1])
  assert.deepEqual([base.dim.min,base.dim.max],[0,1])
  for(const primary of ['#ff0000','#00ff00','#0000ff'])assert.ok(base.color.palette.includes(primary))
  assert.equal(base.color.palette.length,12)
  for(const color of base.color.palette){
    const components=color.slice(1).match(/../g).map(value=>parseInt(value,16))
    assert.equal(Math.min(...components),0)
    assert.equal(Math.max(...components),255)
  }
})

test('Dedicated color buttons drive the actual emitter and preserve RGB-only fixtures',()=>{
  const config=demo()
  addBuiltInProfiles(config)
  const project=config.projects.demo
  const rgb=project.patch[0]
  const par={...rgb,id:'par',profile:'mac-mah-flat-par-7x12w-6in1',mode:'10ch',address:40}
  project.patch=[rgb,par]
  project.groups=[]
  const engine=new Engine(config,0)
  const color={...project.base.color,palette:['#ff0000']}
  engine.command({type:'blackout',value:false},0)
  const channels=engine.patch[1].channels
  const slot=kind=>par.address+channels.find(channel=>channel.kind===kind).index-2
  for(const [index,emitter] of ['uv','amber','white'].entries()){
    const now=100+index*100
    engine.command({type:'layer',key:'color',value:{...color,emitter},fade:0},now)
    const status=engine.render(now)
    assert.equal(status.fixture[0].color,'#ff0000')
    const frame=engine.frames.get(0)
    assert.equal(frame[rgb.address+engine.patch[0].channels.find(channel=>channel.kind==='red').index-2],255)
    for(const kind of ['red','green','blue','white','amber','uv'])assert.equal(frame[slot(kind)],kind===emitter?255:0)
  }
  engine.command({type:'blackout',value:true},400)
  engine.render(400)
  assert.equal(engine.frames.get(0)[slot('white')],0)
})

test('Live V2 recalls a two-group look on the next measure and cancels queued looks on handover',()=>{
  const config=demo()
  const project=config.projects.demo
  project.music.bpm=120
  project.presets=[
    {id:'magenta',name:'Magenta',keys:['color'],fade:250,layer:{...structuredClone(project.base),
      color:{...project.base.color,fx:'Solid',palette:['#ff0088']}
    }},
    {id:'fan',name:'Ventaglio',keys:['move'],fade:500,layer:{...structuredClone(project.base),
      move:{...project.base.move,fx:'Fan'}
    }}
  ]
  project.livePads=[
    {slot:0,name:'Ritornello',timing:4,entries:[{preset:'magenta',group:'wash'},{preset:'fan',group:'beam'}]},
    {slot:31,name:'Test annullamento',timing:1,entries:[{preset:'magenta',group:'beam'}]}
  ]
  validateConfig(config)
  const engine=new Engine(config,0)
  engine.command({type:'blackout',value:false},0,'operator')
  const fire=slot=>({type:'livePad',slot,project:config.active})
  engine.command(fire(0),100,'operator')
  assert.deepEqual(engine.render(120).queuedPad,{slot:0,beats:4})
  assert.equal(engine.render(1999).livePad,null)
  assert.equal(engine.overrides.size,0)
  assert.deepEqual(engine.render(2000).livePad,{slot:0,fading:true})
  assert.equal(engine.render(2000).overrides.wash.color.value.palette[0],'#ff0088')
  assert.equal(engine.render(2000).overrides.beam.move.value.fx,'Fan')
  assert.deepEqual(engine.render(2510).livePad,{slot:0,fading:false})

  engine.command(fire(31),2550,'operator')
  engine.changeDesk(2600)
  assert.equal(engine.render(3100).queuedPad,null)
  assert.equal(engine.render(3100).overrides.beam.color,undefined)
  assert.equal(engine.render(3100).overrides.beam.move.value.fx,'Fan')
  engine.command(fire(0),3200,'operator')
  assert.equal(engine.render(3210).overrides.beam,undefined)
  assert.equal(engine.render(3210).overrides.wash,undefined)
  assert.throws(()=>engine.command({...fire(0),project:'other'},3300,'operator'),/show attivo/)
})

test('A dimmer-only pad from a full preset preserves running color and motion through its fade',()=>{
  const config=demo()
  const project=config.projects.demo
  project.base.color.fx='Rainbow'
  project.presets=[{id:'full',name:'Completo',keys:['color','dim','move'],fade:500,layer:{
    ...structuredClone(project.base),color:{...project.base.color,fx:'Solid',palette:['#ff0000']},
    dim:{...project.base.dim,max:.25},move:{...project.base.move,fx:'Fan'}
  }}]
  project.livePads=[{slot:0,name:'Solo Dimmer',timing:0,entries:[{preset:'full',group:'beam',keys:['dim']}]}]
  validateConfig(config)
  const engine=new Engine(config,0), control=new Engine(config,0)
  for(const rig of [engine,control]){
    rig.command({type:'blackout',value:false},0,'operator')
    rig.render(100)
  }
  engine.command({type:'livePad',slot:0,project:config.active},110,'operator')
  for(const time of [180,330,610]){
    const changed=engine.render(time), baseline=control.render(time)
    const head=changed.fixture.find(f=>f.id==='beam-a-1')
    const before=baseline.fixture.find(f=>f.id===head.id)
    assert.deepEqual(head.position,before.position)
    assert.equal(head.color,before.color)
    assert.ok(head.intensity<before.intensity)
    assert.deepEqual(changed.fixture.find(f=>f.id==='spot-1'),baseline.fixture.find(f=>f.id==='spot-1'))
  }
  assert.deepEqual(Object.keys(engine.render(620).overrides.beam),['dim'])
  const invalid=structuredClone(config)
  invalid.projects.demo.livePads[0].entries[0].keys=[]
  assert.throws(()=>validateConfig(invalid),/Parametri del pad/)
})

test('Flash and toggle pads restore the underlying layers and Flash renewals expire',()=>{
  const config=demo(), project=config.projects.demo
  project.presets=[
    {id:'red',name:'Rosso',keys:['color'],fade:0,layer:{...structuredClone(project.base),color:{...project.base.color,palette:['#ff0000']}}},
    {id:'white',name:'Bianco',keys:['color'],fade:100,layer:{...structuredClone(project.base),color:{...project.base.color,palette:['#ffffff']}}},
    {id:'dim',name:'Dimmer',keys:['dim'],fade:0,layer:{...structuredClone(project.base),dim:{...project.base.dim,max:.25}}}
  ]
  project.livePads=[
    {slot:0,name:'Rosso',mode:'toggle',timing:0,entries:[{preset:'red',group:'beam'}]},
    {slot:1,name:'Bianco',mode:'flash',timing:4,entries:[{preset:'white',group:'all'}]},
    {slot:2,name:'Dimmer',mode:'toggle',timing:0,entries:[{preset:'dim',group:'beam'}]}
  ]
  validateConfig(config)
  const engine=new Engine(config,0)
  engine.command({type:'blackout',value:false},0)
  const baseColor={...project.base.color,palette:['#0000ff']}
  engine.command({type:'layer',key:'color',groups:['beam'],value:baseColor,fade:0},1)
  const pad=(slot,now,extra={},client='one')=>engine.command({type:'livePad',slot,project:config.active,...extra},now,client)
  const flash=(phase,now,id='press-1',client='one')=>pad(1,now,{phase,pressId:id},client)
  const output=now=>engine.render(now).fixture.find(f=>f.id==='beam-a-1')
  pad(0,10);pad(2,11)
  assert.equal(output(12).color,'#ff0000')
  flash('press',20)
  assert.equal(output(21).color,'#ffffff')
  assert.deepEqual(engine.render(21).activePads.map(pad=>pad.slot),[0,2,1])
  assert.equal(engine.captureShow().showState.overrides.find(([group])=>group==='beam')[1].color.value.palette[0],'#ff0000')
  flash('release',25,'press-1','other')
  assert.equal(output(26).color,'#ffffff')
  flash('renew',600)
  assert.equal(output(800).color,'#ffffff')
  flash('release',810)
  assert.equal(output(810).color,'#ff0000')
  assert.equal(output(810).intensity,.25)
  pad(0,820)
  assert.equal(output(820).color,'#0000ff')
  flash('press',830,'press-2')
  flash('release',835,'press-1')
  assert.equal(output(840).color,'#ffffff')
  assert.equal(output(1530).color,'#0000ff')
  flash('press',1540,'press-3')
  engine.release('one',1545)
  assert.equal(output(1545).color,'#0000ff')
  pad(2,1550)
  assert.equal(output(1550).intensity,1)
  project.livePads[0].shortcut='A'
  project.livePads[1].shortcut='Q'
  validateConfig(config)
  project.livePads[1].shortcut='A'
  assert.throws(()=>validateConfig(config),/Tasto già assegnato/)
  project.livePads[1].shortcut='Space'
  validateConfig(config)
  project.livePads[1].shortcut='Escape'
  assert.throws(()=>validateConfig(config),/Tasto del pad non valido/)
})

test('Pad-local controls leave a shared preset and the currently playing look intact',()=>{
  const config=demo()
  const project=config.projects.demo
  const preset={id:'full',name:'Completo',keys:['color'],fade:0,layer:{
    ...structuredClone(project.base),color:{...project.base.color,fx:'Solid',palette:['#ff0000']}
  }}
  project.presets=[preset]
  project.livePads=[
    {slot:0,name:'Locale',timing:0,entries:[{preset:'full',group:'wash'}]},
    {slot:1,name:'Originale',timing:0,entries:[{preset:'full',group:'beam'}]}
  ]
  const engine=new Engine(config,0)
  engine.command({type:'blackout',value:false},0)
  const fire=(slot,now)=>engine.command({type:'livePad',slot,project:config.active},now,'operator')
  fire(0,100);fire(1,101)
  const next=structuredClone(config)
  const entry=next.projects.demo.livePads[0].entries[0]
  entry.keys=['color','dim']
  entry.layer={color:{...preset.layer.color,palette:['#0000ff']},dim:{...preset.layer.dim,max:.25}}
  validateConfig(next)
  engine.configure(next,200)
  assert.equal(engine.render(210).overrides.wash.color.value.palette[0],'#ff0000')
  fire(0,220);fire(0,221)
  const state=engine.render(222)
  assert.equal(state.overrides.wash.color.value.palette[0],'#0000ff')
  assert.equal(state.overrides.wash.dim.value.max,.25)
  assert.equal(state.overrides.beam.color.value.palette[0],'#ff0000')
  assert.equal(next.projects.demo.presets[0].layer.color.palette[0],'#ff0000')
})
