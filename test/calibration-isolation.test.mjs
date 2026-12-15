import assert from 'node:assert/strict'
import test from 'node:test'
import { addBuiltInProfiles } from '../server/catalog.mjs'
import { Engine } from '../server/engine.mjs'
import { demo } from '../test-support/demo.mjs'

test('Calibration isolates one fixture from live DMX until release or lease expiry',()=>{
  const config=demo()
  addBuiltInProfiles(config)
  const project=config.projects[config.active]
  const fixture=project.patch[0]
  const profile='beamz-mhl74-8-13'
  project.patch=[
    {...fixture,profile,mode:'8ch',id:'calibrated',universe:0,address:1},
    {...fixture,profile,mode:'8ch',id:'live',universe:0,address:9}
  ]
  project.groups=[]
  project.settings.strobeEnabled=true
  project.base.color={...project.base.color,fx:'Solid',palette:['#ff0000'],white:0}
  project.base.dim={...project.base.dim,fx:'Steady',min:1,max:1}

  const engine=new Engine(config,0)
  const control=(action,at,identify=false,client='operator')=>engine.command({
    type:'calibration',action,fixture:'calibrated',x:.55,y:.45,identify
  },at,client)
  engine.command({type:'mode',value:'live',arm:true},0,'operator')
  engine.command({type:'blackout',value:false},1,'operator')
  engine.render(100)
  const frame=engine.frames.get(0)
  assert.equal(frame[2],134)
  assert.equal(frame[10],134)

  control('start',110)
  assert.throws(()=>control('start',111,true,'other'),/già in uso/)
  engine.command({type:'strobe',value:true},120,'other')
  engine.render(150)
  assert.equal(frame[2],0)
  assert.ok(frame[10]>=135&&frame[10]<=239)

  control('move',160,true)
  engine.render(200)
  assert.equal(frame[2],71)
  assert.deepEqual([...frame.subarray(3,7)],[0,0,0,255])
  assert.ok(frame[10]>=135&&frame[10]<=239)

  control('renew',2000)
  engine.render(3000)
  assert.equal(frame[2],71)
  assert.equal(frame[10],134)
  engine.command({type:'blackout',value:true},3001,'other')
  engine.render(3050)
  assert.equal(frame[2],0)
  assert.equal(frame[10],0)
  engine.command({type:'blackout',value:false},3051,'other')
  engine.render(3100)
  assert.equal(frame[2],0)
  assert.equal(frame[10],134)

  engine.release('operator',3200)
  engine.render(3250)
  assert.equal(frame[2],134)
  control('start',3300)
  engine.render(3350)
  assert.equal(frame[2],0)
  engine.render(5900)
  assert.equal(frame[2],134)
})
