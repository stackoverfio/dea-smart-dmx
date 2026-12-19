import test from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../server/engine.mjs'
import { validateConfig } from '../server/model.mjs'
import { demo } from '../test-support/demo.mjs'

const setup=()=>{
  const config=demo()
  const project=config.projects.demo
  project.presets=[{id:'magenta',name:'Magenta',keys:['color'],fade:0,layer:{...structuredClone(project.base),
    color:{...project.base.color,fx:'Solid',palette:['#ff00ff']}}}]
  project.livePads=[
    {slot:0,name:'Beam magenta',timing:0,entries:[{preset:'magenta',group:'beam'}]},
    {slot:1,name:'Tutto magenta',timing:0,entries:[{preset:'magenta',group:'all'}]}
  ]
  validateConfig(config)
  const engine=new Engine(config,0)
  engine.command({type:'blackout',value:false},0,'operator')
  const green={...project.base.color,fx:'Solid',palette:['#00ff00']}
  const color=(now,id)=>engine.render(now).fixture.find(f=>f.id===id).color
  const pad=(slot,now)=>engine.command({type:'livePad',slot,project:config.active},now,'operator')
  return {engine,green,color,pad}
}

test('Nella Live il colore toccato a mano vince sui pad premuti dopo, finché si rilascia',()=>{
  const {engine,green,color,pad}=setup()
  engine.changeDesk(0,'live2')
  engine.command({type:'layer',key:'color',groups:['beam'],value:green,fade:0},100,'operator')
  assert.equal(color(150,'beam-a-1'),'#00ff00')
  pad(0,200)
  assert.equal(color(300,'beam-a-1'),'#00ff00','il pad non scavalca il manuale')
  assert.equal(engine.render(300).overrides.beam.color.manual,true)
  engine.command({type:'releaseManual',fade:0},400,'operator')
  assert.equal(color(500,'beam-a-1'),'#ff00ff','rilasciato, torna il pad')
})

test('Il manuale su tutte le luci vince anche sui pad di un gruppo',()=>{
  const {engine,green,color,pad}=setup()
  engine.changeDesk(0,'live2')
  engine.command({type:'layer',key:'color',value:green,fade:0},100,'operator')
  pad(0,200); pad(1,210)
  assert.equal(color(300,'beam-a-1'),'#00ff00')
  assert.equal(color(300,'spot-1'),'#00ff00')
  engine.command({type:'releaseManual',fade:0},400,'operator')
  assert.equal(color(500,'spot-1'),'#ff00ff')
  assert.equal(engine.render(500).overrides.all?.color?.manual,undefined)
})

test('Reset override conserva pad attivo, pad in coda, gruppi e master',()=>{
  const {engine,green,pad}=setup()
  engine.changeDesk(0,'live2')
  engine.project.livePads[1].timing=4
  pad(0,100)
  pad(1,120)
  const active=engine.activePads.get(0), pending=engine.pendingPad
  assert.ok(active&&pending)
  engine.command({type:'master',value:.63},130,'operator')
  engine.command({type:'groupLevel',groups:['beam'],value:.72},140,'operator')
  engine.command({type:'layer',key:'color',value:green,fade:0},150,'operator')
  engine.command({type:'releaseManual',fade:0},160,'operator')
  assert.equal(engine.activePads.get(0),active)
  assert.equal(engine.pendingPad,pending)
  assert.equal(engine.master,.63)
  assert.equal(engine.levels.get('beam'),.72)
  assert.equal(engine.render(170).fixture.find(f=>f.id==='beam-a-1').color,'#ff00ff')
})

test('Nella vista Manuale resta la regola classica: vince l’ultimo comando',()=>{
  const {engine,green,color,pad}=setup()
  engine.command({type:'layer',key:'color',groups:['beam'],value:green,fade:0},100,'operator')
  assert.equal(engine.render(150).overrides.beam.color.manual,undefined)
  pad(0,200)
  assert.equal(color(300,'beam-a-1'),'#ff00ff')
})

test('Lo show salvato non conserva il flag manuale',()=>{
  const {engine,green}=setup()
  engine.changeDesk(0,'live2')
  engine.command({type:'layer',key:'color',groups:['beam'],value:green,fade:0},100,'operator')
  const saved=engine.captureShow().showState
  assert.equal(Object.fromEntries(saved.overrides).beam.color.manual,undefined)
})
