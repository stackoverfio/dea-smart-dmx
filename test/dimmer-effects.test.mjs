import assert from 'node:assert/strict'
import test from 'node:test'
import { dimmerAt, strobeRate, strobeLimit } from '../server/effects.mjs'
import { Engine } from '../server/engine.mjs'
import { layer, upgradeLegacy, validateConfig, STROBE_MAX_HZ } from '../server/model.mjs'
import { demo } from '../test-support/demo.mjs'

const strobe = (extra={}) => ({...layer().dim,fx:'Strobe',min:0,max:1,fade:.3,sync:true,speed:4,division:1,distribution:'Sync',spread:0,...extra})

test('Lo strobo dimmer è secco: solo minimo o massimo, mai valori intermedi',()=>{
  const d=strobe({min:.1,max:.9})
  for(let p=0;p<4;p+=.013){
    const v=dimmerAt(d,p,0)
    assert.ok(v===.1||v===.9,'valore intermedio a fase '+p)
  }
  assert.equal(dimmerAt(d,.1,0),.9)
  assert.equal(dimmerAt(d,.5,0),.1)
})

test('Lo strobo rispetta il limite di 12 lampi al secondo restando agganciato al beat',()=>{
  assert.equal(STROBE_MAX_HZ,12)
  assert.equal(strobeLimit(44),12)
  assert.equal(strobeLimit(30),10)
  // Sedicesime a 180 BPM: 12 lampi al secondo, consentite.
  assert.equal(strobeRate(strobe(),180,40),4)
  // Sedicesime a 190 BPM superano il limite: si passa agli ottavi.
  assert.equal(strobeRate(strobe(),190,40),2)
  // Trentaduesime a 128 BPM: 17 lampi al secondo, diventano sedicesime.
  assert.equal(strobeRate(strobe({speed:4,division:2}),128,40),4)
  // Senza sync la velocità è in lampi al secondo e viene tagliata al limite.
  assert.equal(strobeRate(strobe({sync:false,speed:4,division:8}),128,40),12)
})

test('Ogni lampo resta acceso almeno un frame Art-Net anche con durata minima',()=>{
  const frameHz=40, bpm=180, d=strobe({fade:.05})
  const rate=strobeRate(d,bpm,frameHz), minDuty=rate*bpm/60/frameHz
  const lit=new Set(), dark=new Set()
  for(let frame=0;frame<frameHz*5;frame++){
    const beats=frame/frameHz*bpm/60, p=beats*rate
    ;(dimmerAt(d,p,0,minDuty)===1?lit:dark).add(Math.floor(p))
  }
  for(let cycle=1;cycle<Math.floor(5*bpm/60*rate)-1;cycle++){
    assert.ok(lit.has(cycle),'lampo perso al ciclo '+cycle)
    assert.ok(dark.has(cycle),'pausa persa al ciclo '+cycle)
  }
})

test('Con frame irregolari nessun lampo dello strobo viene saltato',()=>{
  const frameHz=40, bpm=125, d=strobe({fade:.05,speed:2,division:1})
  const rate=strobeRate(d,bpm,frameHz), perSecond=rate*bpm/60
  const minDuty=Math.min(.5,2*perSecond/frameHz)
  let seed=7
  const jitter=()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648}
  const lit=new Set()
  let t=0, previous=0
  while(t<10){
    const dt=(1/frameHz)*(.6+.9*jitter()), p=t*perSecond
    if(dimmerAt(d,p,0,minDuty,(t-previous)*perSecond)===1)lit.add(Math.floor(p))
    previous=t; t+=dt
  }
  for(let cycle=1;cycle<Math.floor(10*perSecond)-1;cycle++)assert.ok(lit.has(cycle),'lampo perso al ciclo '+cycle)
})

function liveRig(){
  const config=demo()
  const project=config.projects[config.active]
  project.base.dim={...project.base.dim,fx:'Solid',min:.4,max:.4}
  const engine=new Engine(config,0)
  engine.command({type:'blackout',value:false},1,'operator')
  return {engine,project}
}
const levels=(engine,ids)=>ids.map(id=>engine.previous.get(id).intensity)

for(const fx of ['Pulse','Beat Pulse'])for(const sync of [true,false]){
  test(fx+' con Tutti insieme riallinea gruppi entrati in tempi diversi '+(sync?'a BPM':'in tempo libero'),()=>{
    const {engine,project}=liveRig()
    const beam=project.groups.find(g=>g.id==='beam')
    const other=project.groups.find(g=>g.id!=='beam'&&g.members.length)
    const ids=[beam.members[0],other.members[0]]
    const dim={...layer().dim,fx,sync,distribution:'Sync',speed:1.5,division:.5,reverse:!sync,spread:1,fade:.8}
    const set=(group,value,t)=>engine.command({type:'layer',groups:[group],key:'dim',value,fade:0},t,'operator')
    set(beam.id,{...dim,speed:.37,distribution:'Progressive'},1)
    for(let t=10;t<1000;t+=25)engine.render(t)
    set(beam.id,dim,1000)
    for(let t=1000;t<1550;t+=25)engine.render(t)
    set(other.id,dim,1550)
    const values=new Set()
    for(let t=1550;t<3200;t+=25){
      engine.render(t)
      const [a,b]=levels(engine,ids)
      assert.equal(a,b,'fari non sincronizzati a '+t+' ms')
      const phase=(sync?engine.clock.at(t):t/1000)*dim.speed*dim.division*(dim.reverse?-1:1)
      assert.equal(a,dimmerAt(dim,phase,0))
      values.add(a)
    }
    assert.ok(values.size>10)
  })
}

test('Fari di tipo diverso entrati nello strobo in momenti diversi scattano nello stesso frame',()=>{
  const {engine,project}=liveRig()
  const beam=project.groups.find(g=>g.id==='beam'), other=project.groups.find(g=>g.id!=='beam'&&g.members.length)
  const ids=[beam.members[0],other.members[0]]
  engine.command({type:'layer',groups:[beam.id],key:'dim',value:{...project.base.dim,fx:'Pulse',speed:.37,sync:true}},2,'operator')
  for(let t=10;t<1500;t+=25)engine.render(t)
  engine.command({type:'layer',groups:[beam.id],key:'dim',value:strobe(),fade:0},1500,'operator')
  for(let t=1500;t<2300;t+=25)engine.render(t)
  engine.command({type:'layer',groups:[other.id],key:'dim',value:strobe(),fade:3000},2300,'operator')
  let lit=0
  for(let t=2300;t<4000;t+=25){
    engine.render(t)
    const [a,b]=levels(engine,ids)
    assert.ok(a===0||a===1,'livello non secco '+a)
    assert.equal(a,b,'fari non sincronizzati a '+t+' ms')
    lit+=a
  }
  assert.ok(lit>5)
})

test('Configurazioni salvate con Wave, Fade, Bounce e strobo abilitato si aprono convertite',()=>{
  const config=demo()
  const project=config.projects[config.active]
  project.base.dim={...project.base.dim,fx:'Wave',fade:.2}
  project.settings.strobeEnabled=true
  project.presets.push({id:'vecchio',name:'Vecchio',group:project.groups[0].id,keys:['dim'],fade:0,
    layer:{...layer(),dim:{...layer().dim,fx:'Bounce'}}})
  const saved=JSON.parse(JSON.stringify(config))
  validateConfig(saved)
  const p=saved.projects[saved.active]
  assert.deepEqual([p.base.dim.fx,p.base.dim.fade],['Pulse',1])
  assert.equal(p.presets.find(v=>v.id==='vecchio').layer.dim.fx,'Pulse')
  assert.equal('strobeEnabled' in p.settings,false)
  // Il colore Fade non è un dimmer: resta invariato.
  const color={color:{...layer().color,fx:'Fade'}}
  assert.equal(upgradeLegacy(color).color.fx,'Fade')
})
