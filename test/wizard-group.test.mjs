import test from 'node:test'
import assert from 'node:assert/strict'
import { openStorage } from '../server/storage.mjs'
import { makeGuidedShow } from '../server/shows.mjs'
import { WizardTest } from '../server/wizard-output.mjs'
import { transferGroupPoint, transferGroupZone } from '../public/group-zone.mjs'

test('Il punto di prova del faro guida si riporta sui limiti delle altre teste',()=>{
  const lead={xmin:0,xmax:1,ymin:0,ymax:1}, narrow={xmin:.2,xmax:.6,ymin:.4,ymax:.8}
  assert.deepEqual(transferGroupPoint(lead,lead,[.3,.7]),[.3,.7])
  const [x,y]=transferGroupPoint(lead,narrow,[.5,.25])
  assert.ok(Math.abs(x-.4)<1e-9&&Math.abs(y-.5)<1e-9)
  assert.deepEqual(transferGroupPoint({xmin:.5,xmax:.5,ymin:0,ymax:1},narrow,[.5,1]),[.4,.8])
})

test('La prova del wizard muove insieme tutte le teste del gruppo',()=>{
  const store=openStorage(':memory:')
  const {config}=store.load()
  store.close()
  const profile=config.fixtures.find(p=>p.id==='amazon-moving-head-9ch')
  const next=makeGuidedShow(config,{name:'Gruppo',items:[{profile:profile.id,mode:profile.modes[0].id,universe:1,count:3}]})
  const project=next.projects[next.active]
  const [a,b,c]=project.patch.map(f=>f.id)
  const zone=transferGroupZone(project.patch[0].calibration,project.patch[1].calibration,'Dancefloor')
  assert.deepEqual(zone,project.patch[1].calibration.zones.Dancefloor)
  const wizard=new WizardTest('test')
  wizard.update(project,config.fixtures,{id:a,x:.9,y:.1,group:[{id:b,x:.9,y:.1}]},0)
  let positions={}
  for(let now=20;now<=4000;now+=20)positions=wizard.render(now).positions
  assert.ok(positions[a][0]>.8&&positions[b][0]>.8,'guida e gruppo vanno al punto')
  assert.ok(Math.abs(positions[c][0]-.5)<.05,'la testa non scelta resta al centro')
  assert.throws(()=>wizard.update(project,config.fixtures,{id:a,x:.5,y:.5,group:[{id:'nessuno',x:.5,y:.5}]},0),/Posizione di prova/)
  assert.throws(()=>wizard.update(project,config.fixtures,{id:a,x:.5,y:.5,group:'x'},0),/Posizione di prova/)
})
