// Un'ora di tempo simulato sul motore, senza trasporto né accesso all'impianto.
import assert from 'node:assert/strict'
import { Engine } from '../server/engine.mjs'
import { demo } from '../test-support/demo.mjs'

const engine=new Engine(demo(),0)
const client='soak', hz=44, beatsPerMinute=130, period=60000/beatsPerMinute
const hours=Number(process.argv[2]??1)
assert.ok(Number.isInteger(hours)&&hours>0&&hours<=24)
const total=hours*3600*hz
engine.changeDesk(0,'live2')
engine.command({type:'blackout',value:false},0,client)
engine.command({type:'bpm',value:beatsPerMinute},0,client)
let previous=false, pulses=0, lastBeat=-1
for(let frame=0;frame<total;frame++){
  const now=frame*1000/hz
  const down=now%period<80
  if(down!==previous)engine.command({type:'flash',value:down,groups:['all']},now,client)
  const state=engine.render(now)
  assert.equal(Boolean(engine.flash),down)
  assert.ok(state.clock.beats>=lastBeat)
  assert.equal(state.blackout,false)
  if(down&&!previous){
    pulses++
    assert.ok(state.fixture.some(f=>f.color==='#ffffff'&&f.intensity>0))
  }
  previous=down
  lastBeat=state.clock.beats
}
assert.equal(pulses,hours*60*beatsPerMinute)
assert.equal(engine.flash,null)
console.log({hours,hz,frames:total,pulses,beatsPerMinute})
