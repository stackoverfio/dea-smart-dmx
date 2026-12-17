import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { artDmx, artPoll, parsePollReply } from '../server/artnet.mjs'
import { demo } from '../test-support/demo.mjs'
import { layer, lookup, validateConfig, validateLayer, autoAddress } from '../server/model.mjs'
import { mapMovement, effectPosition, hash, slew } from '../server/movement.mjs'
import { writePosition, importOfl } from '../server/fixture.mjs'
import { BeatClock, colorAt } from '../server/effects.mjs'
import { replacePalette } from '../public/color-palette.mjs'
import { Engine } from '../server/engine.mjs'
import { openStorage } from '../server/storage.mjs'

test('A selected fixed color preserves the palette and leaves animated color effects unchanged',()=>{
  const project=demo().projects.demo
  const base={...project.base.color,palette:['#ff0000','#00ff00','#0000ff']}
  const color={...base,solidIndex:1}
  validateLayer({...project.base,color},project.zones)
  assert.deepEqual(colorAt(color,0,0,0),[0,1,0])
  assert.deepEqual(colorAt(base,0,0,0),[1,0,0])
  assert.deepEqual(colorAt({...color,fx:'Two Color'},0,0,0),[1,0,0])
  assert.throws(()=>validateLayer({...project.base,color:{...color,solidIndex:3}},project.zones),/fuori dalla palette/)
})
test('Ogni effetto conserva la propria sequenza di colori anche se la palette viene riordinata',()=>{
  const project=demo().projects.demo
  const color={...project.base.color,fx:'Color Chase',palette:['#ff0000','#00ff00','#0000ff'],
    solidIndex:0,effectColors:{'Color Chase':[2,0],'Color Wave':[1]}}
  validateLayer({...project.base,color},project.zones)
  assert.deepEqual(colorAt(color,0,0,0),[0,0,1])
  assert.deepEqual(colorAt(color,.5,0,0),[1,0,0])
  assert.deepEqual(colorAt({...color,fx:'Color Wave'},.6,0,0),[0,1,0])
  assert.deepEqual(colorAt({...color,fx:'Solid'},0,0,0),[1,0,0])
  assert.deepEqual(colorAt({...color,fx:'Rainbow'},0,0,0),colorAt({...color,fx:'Rainbow',effectColors:{}},0,0,0))
  const next=replacePalette(color,['#00ff00','#0000ff','#ff0000'])
  assert.deepEqual(next.effectColors,{'Color Chase':[1,2],'Color Wave':[0]})
  assert.equal(next.solidIndex,2)
  for(const slots of [[],[1,1],[3]]){
    assert.throws(()=>validateLayer({...project.base,color:{...color,effectColors:{'Color Chase':slots}}},project.zones),
      /Colori effetto non validi/)
  }
})
test('Le sequenze di colore e dimmer seguono lo Stage del gruppo in entrambi i versi',()=>{
  const config=demo(), project=config.projects.demo
  const [right,left,center,other]=project.patch
  right.x=.9;left.x=.2;center.x=.45;other.x=.1
  project.music.bpm=120
  project.groups=[{id:'row',name:'Fila',members:[right.id,left.id,center.id]}]
  for(const [distribution,expected] of [['Left to Right',[left,center,right]],['Right to Left',[right,center,left]]]){
    const engine=new Engine(config,0)
    engine.command({type:'blackout',value:false},0)
    engine.command({type:'layer',key:'color',value:{...project.base.color,fx:'Color Chase',distribution,
      palette:['#ff0000','#00ff00','#0000ff'],division:1},groups:['row'],fade:0},0)
    engine.command({type:'layer',key:'dim',value:{...project.base.dim,fx:'Chase',distribution,
      fade:.15,spread:1},groups:['row'],fade:0},0)
    for(const [step,time] of [25,190,355].entries()){
      const state=engine.render(time).fixture.filter(f=>project.groups[0].members.includes(f.id))
      assert.deepEqual(state.filter(f=>f.intensity>0).map(f=>f.id),[expected[step].id])
      assert.deepEqual(state.filter(f=>f.color==='#ff0000').map(f=>f.id),[expected[step].id])
    }
  }
})
test('ArtDmx 512, opcode, versi dei byte, porta 15 bit e lunghezza',()=>{
  const d=Uint8Array.from({length:512},(_,i)=>i&255)
  const packet=artDmx(0x1234,11,d)
  assert.equal(packet.length,530)
  assert.equal(packet.subarray(0,18).toString('hex'),'4172742d4e6574000050000e0b0034120200')
  assert.deepEqual([...packet.subarray(18)],[...d])
  assert.throws(()=>artDmx(32768,11,d))
  assert.throws(()=>artDmx(0,11,new Uint8Array(511)))
  assert.equal(artPoll().toString('hex'),'4172742d4e6574000020000e001000000000')
})
test('Il discovery accetta ArtPollReply con porte effettive e scarta traffico estraneo',()=>{
  const response=Buffer.alloc(239)
  response.write('Art-Net\0')
  response.writeUInt16LE(0x2100,8)
  response[18]=3;response[19]=5;response[211]=2
  response.write('Nodo test',26)
  response.writeUInt16BE(2,172)
  response[174]=128;response[190]=2
  assert.deepEqual(parsePollReply(response,'2.0.0.3'),{ip:'2.0.0.3',name:'Nodo test',ports:[0x352],outputs:[0x352],bindIndex:2})
  assert.equal(parsePollReply(artPoll(),'2.0.0.3'),null)
})
test('Patch iniziale: 15 apparecchi, 8 mobili, intervalli e assegnazione automatica',()=>{
  const c=demo(), p=c.projects.demo
  validateConfig(c)
  assert.equal(p.patch.length,15)
  assert.equal(p.patch.filter(f=>lookup(c.fixtures,f).channels.some(c=>c.kind==='pan')).length,8)
  const newFixture={...p.patch[0],id:'copy'}
  assert.ok(autoAddress(p,c.fixtures,newFixture)>p.patch.at(-1).address)
  p.patch[1].address=1
  assert.throws(()=>validateConfig(c),/Conflitto/)
})
test('Asimmetria, centro, inversione, limiti assoluti e slew',()=>{
  const c=demo().projects.demo.patch[0].calibration
  const z={x:.4,xmin:.12,xmax:.9,y:.65,ymin:.2,ymax:.92}
  assert.deepEqual(mapMovement(0,0,c,z),[.4,.65])
  assert.ok(Math.abs(mapMovement(-.5,0,c,z)[0]-.26)<1e-10)
  assert.ok(Math.abs(mapMovement(.5,0,c,z)[0]-.65)<1e-10)
  c.invertX=true;c.invertY=true
  assert.deepEqual(mapMovement(1,1,c,z),[.12,.2])
  c.limits={xmin:.2,xmax:.8,ymin:.25,ymax:.75}
  assert.deepEqual(mapMovement(1,1,c,z),[.2,.25])
  assert.deepEqual(slew([.5,.5],[1,0],c.limits,.1,.25,0),[.525,.475])
})
test('Campionamento a proprietà: 4000 combinazioni di effetti rimangono nei limiti',()=>{
  const c=demo().projects.demo.patch[0].calibration, m=layer().move
  for(let i=0;i<4000;i++){
    c.limits={xmin:.1+hash(i)*.15,xmax:.7+hash(i+1)*.25,ymin:.11,ymax:.89}
    c.rotation=i%361-180
    c.invertX=i%2===0;c.invertY=i%3===0
    m.fx=['Circle','Square','Random Smooth','Fan','Figure Eight'][i%5]
    m.offsetX=hash(i+11)*2-1;m.offsetY=hash(i+23)*2-1;m.rotation=i%360
    const l=c.limits
    c.zones[m.zone]={...l,x:l.xmin+(l.xmax-l.xmin)*.2,y:.6}
    const [x,y]=effectPosition(m,i*.074,hash(i),i,c)
    assert.ok(x>=l.xmin&&x<=l.xmax&&y>=l.ymin&&y<=l.ymax)
  }
})
test('Mapping coarse e fine: 0.5 corrisponde a 32768, 8 bit corrisponde a 128',()=>{
  const c=demo(), p=c.projects.demo
  const f=p.patch[0], g=p.patch[4], frame=new Uint8Array(512)
  writePosition(frame,f,lookup(c.fixtures,f).channels,'pan',.5)
  writePosition(frame,g,lookup(c.fixtures,g).channels,'pan',.5)
  assert.deepEqual([...frame.subarray(0,2)],[128,0])
  assert.equal(frame[g.address+3],128)
  g.calibration.limits={...g.calibration.limits,xmin:.502,xmax:.509}
  writePosition(frame,g,lookup(c.fixtures,g).channels,'pan',0)
  assert.equal(frame[g.address+3],129)
  writePosition(frame,g,lookup(c.fixtures,g).channels,'pan',1)
  assert.equal(frame[g.address+3],129)
})
test('Clock monotono: BPM mantiene la fase, tap media gli intervalli',()=>{
  const clock=new BeatClock(0,120)
  const beat=clock.at(1250)
  clock.set(1250,126,'manual')
  assert.equal(clock.at(1250),beat)
  clock.tap(1600);clock.tap(2100);clock.tap(2600)
  assert.equal(clock.bpm,120)
  clock.reset(2700,.25)
  assert.equal(clock.state(2700).phase,.25)
})
test('Layer indipendenti, gruppo più recente, transizione, blackout prioritario',()=>{
  const c=demo(), e=new Engine(c,0)
  e.command({type:'blackout',value:false},0)
  const col={...layer().color,palette:['#ff0000']}
  e.command({type:'layer',key:'color',value:col,groups:['beam']},500)
  const green={...col,palette:['#00ff00']}
  e.command({type:'layer',key:'color',value:green,groups:['moving']},600)
  const dim={...layer().dim,min:.2,max:.2}
  e.command({type:'layer',key:'dim',value:dim,groups:['all']},700)
  const one=e.render(1200).fixture[0]
  assert.equal(one.color,'#00ff00')
  assert.equal(one.move,'Circle')
  assert.equal(one.intensity,.2)
  e.command({type:'flash',value:true,groups:['all']},1250,'client1')
  assert.equal(e.render(1260).fixture[0].intensity,1)
  e.command({type:'blackout',value:true},1261)
  const dark=e.render(1262)
  assert.ok(dark.fixture.every(f=>f.intensity===0&&!f.smoke))
  assert.equal(e.frames.get(0)[4],0)
})
test('Durata massima, lease, owner e cooldown del fumo; Live bloccato dai profili demo',()=>{
  const e=new Engine(demo(),0)
  assert.throws(()=>e.command({type:'mode',value:'live',arm:true},0),/Profilo da verificare/)
  const c={type:'smoke',value:true,fixture:'smoke-1'}
  assert.throws(()=>e.command(c,0,'a'),/Fumo/)
  e.command({type:'blackout',value:false},0)
  e.command(c,0,'a')
  e.release('b',200)
  assert.equal(e.render(600).smoke,'smoke-1')
  e.command({type:'renew'},620,'b')
  assert.equal(e.render(660).smoke,null)
  assert.throws(()=>e.command(c,1500,'a'),/raffreddamento/)
  e.command(c,5700,'a')
  for(let t=6000;t<7500;t+=300)e.command({type:'renew'},t,'a')
  assert.equal(e.render(7500).smoke,null)
  e.command(c,13000,'a')
  e.release('a',13001)
  assert.equal(e.render(13040).smoke,null)
})
test('Progetto e revisione persistono in SQLite e un conflitto non sovrascrive i dati',()=>{
  const tmp=mkdtempSync(join(tmpdir(),'smart-dmx-'))
  try{
    const path=join(tmp,'test.sqlite')
    const db=openStorage(path), {config,revision}=db.load()
    config.projects[config.active].name='Club test'
    assert.ok(db.save(config,revision))
    assert.equal(db.save(config,revision),false)
    db.close()
    const reopened=openStorage(path)
    const saved=reopened.load().config
    assert.equal(saved.projects[saved.active].name,'Club test')
    reopened.close()
  } finally {rmSync(tmp,{recursive:true,force:true})}
})
test('Importazione OFL semplice mantiene il profilo in verifica',()=>{
  const {profile}=importOfl({name:'Test',availableChannels:{Red:{capability:{type:'ColorIntensity',color:'Red'}}},
    modes:[{name:'One',channels:['Red']}]})
  assert.equal(profile.modes[0].channels[0].kind,'red')
  assert.equal(profile.demo,true)
})
test('Gruppi: icona facoltativa scelta da un elenco chiuso',()=>{
  const c=demo(), group=c.projects.demo.groups.find(g=>!g.automatic)
  group.icon='smoke'
  validateConfig(c)
  group.icon='<script>'
  assert.throws(()=>validateConfig(c),/Gruppo non valido/)
})
