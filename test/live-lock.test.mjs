import test from 'node:test'
import assert from 'node:assert/strict'
import { demo } from '../test-support/demo.mjs'
import { Engine, SHOW_FADE_MS } from '../server/engine.mjs'
import { liveChangeError, liveShows } from '../server/live-lock.mjs'

const copy=(rig,name='Copia')=>{
  const next=structuredClone(rig), id='copia'
  next.projects[id]={...structuredClone(rig.projects[rig.active]),name}
  return {next,id}
}

test('Con Art-Net acceso si cambiano fumo, libreria non usata e show con lo stesso impianto',()=>{
  const rig=demo()
  const smoke=structuredClone(rig)
  Object.assign(smoke.projects.demo.settings,{smokeMax:900,smokeCooldown:9000})
  assert.equal(liveChangeError(rig,smoke),null)

  const library=structuredClone(rig)
  library.fixtures.push({...structuredClone(rig.fixtures[0]),id:'nuovo-profilo'})
  assert.equal(liveChangeError(rig,library),null)

  const {next,id}=copy(rig)
  assert.ok(id)
  assert.deepEqual(liveShows(next).sort(),[id,'demo'].sort())
  assert.equal(liveChangeError(next,{...structuredClone(next),active:id}),null)
})

test('Con Art-Net acceso restano bloccati patch, limiti, profili usati, destinazione e show diversi',()=>{
  const rig=demo()
  const change=fn=>{const next=structuredClone(rig);fn(next);return liveChangeError(rig,next)}
  assert.match(change(c=>{c.projects.demo.patch[0].address+=1}),/Spegni Art-Net/)
  assert.match(change(c=>{c.projects.demo.patch.pop()}),/Spegni Art-Net/)
  assert.match(change(c=>{c.projects.demo.settings.ip='2.0.0.99'}),/Spegni Art-Net/)
  assert.match(change(c=>{c.projects.demo.settings.rate=30}),/Spegni Art-Net/)
  assert.match(change(c=>{c.fixtures[0].modes[0].name='Altro'}),/Spegni Art-Net/)
  const head=rig.projects.demo.patch.find(f=>f.calibration?.limits)
  if(head)assert.match(change(c=>{
    const f=c.projects.demo.patch.find(x=>x.id===head.id)
    f.calibration.limits={...f.calibration.limits,x:[.1,.9]}
  }),/Spegni Art-Net/)

  const {next,id}=copy(rig)
  next.projects[id].patch[0].address+=1
  assert.deepEqual(liveShows(next),['demo'])
  assert.match(liveChangeError(next,{...structuredClone(next),active:id})??'',/patch o una destinazione Art-Net diversi/)
})

test('Durante il ripristino non si cambia show né si ricarica',()=>{
  const rig=demo(), {next,id}=copy(rig)
  assert.match(liveChangeError(next,{...structuredClone(next),active:id},{recovery:true})??'',/ripristino/)
  assert.match(liveChangeError(next,structuredClone(next),{recovery:true,restore:true})??'',/ripristino/)
  const smoke=structuredClone(next); smoke.projects.demo.settings.smokeMax=900
  assert.equal(liveChangeError(next,smoke,{recovery:true}),null)
})

test('Il cambio show sfuma in 2 secondi, le altre modifiche restano rapide',()=>{
  const rig=demo(), {next,id}=copy(rig)
  const engine=new Engine(next,0)
  engine.render(0)
  const smoke=structuredClone(next); smoke.projects.demo.settings.smokeMax=900
  engine.configure(smoke,10)
  assert.equal(engine.fade?.duration,450)
  engine.configure({...structuredClone(smoke),active:id},20)
  assert.equal(engine.fade?.duration,SHOW_FADE_MS)
  assert.equal(SHOW_FADE_MS,2000)
})

test('Con Art-Net acceso il cambio show resta senza blackout, in simulazione riparte in blackout',()=>{
  const rig=demo(), {next,id}=copy(rig)
  const onAir=new Engine(next,0)
  onAir.live=true // i profili demo non possono andare in Art-Net: basta lo stato del motore
  onAir.command({type:'blackout',value:false},0)
  onAir.render(0)
  assert.ok(onAir.previous.size>0)
  onAir.configure({...structuredClone(next),active:id},20)
  assert.equal(onAir.blackout,false)
  assert.ok(onAir.fade?.from.size>0)
  assert.equal(onAir.render(40).blackout,false)

  const sim=new Engine(next,0)
  sim.command({type:'blackout',value:false},0)
  sim.render(0)
  sim.configure({...structuredClone(next),active:id},20)
  assert.equal(sim.blackout,true)
})
