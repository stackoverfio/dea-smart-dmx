import assert from 'node:assert/strict'
import test from 'node:test'
import { rankFixtures } from '../server/movement.mjs'
import { Engine } from '../server/engine.mjs'
import { calibration, layer, validateShowState } from '../server/model.mjs'
import { demo } from '../test-support/demo.mjs'

// Palco della prova: riga 2 con 3 fari a sinistra e 3 a destra, un faro da solo in riga 6 a sinistra e uno in riga 7 a destra.
const cell=(col,row)=>({x:(col+.5)/12,y:(row+.5)/8})
const stage={
  a1:cell(0,1),a2:cell(1,1),a3:cell(2,1),a4:cell(9,1),a5:cell(10,1),a6:cell(11,1),
  low:cell(0,5),lowRight:cell(10,6)
}
const list=Object.entries(stage).map(([id,p])=>({id,...p}))

test('Da sinistra a destra si distribuisce dentro ogni riga, con le righe in parallelo',()=>{
  const ranks=rankFixtures(list)
  const lr=id=>ranks.get(id)['Left to Right']
  assert.deepEqual(['a1','a2','a3','a4','a5','a6'].map(lr),[0,1,2,3,4,5].map(i=>i/6))
  // Il più a sinistra di ogni riga parte insieme.
  assert.equal(lr('low'),0)
  assert.equal(lr('lowRight'),0)
  assert.deepEqual(['a1','a6','low'].map(id=>ranks.get(id).slots['Right to Left']),[5,0,0])
  // Dal centro: i fari interni della riga partono per primi.
  assert.equal(ranks.get('a3')['Center Out'],ranks.get('a4')['Center Out'])
  assert.ok(ranks.get('a3')['Center Out']<ranks.get('a1')['Center Out'])
})

test('Davanti/dietro fa un passo per riga e i fari nella stessa cella contano come un punto',()=>{
  const ranks=rankFixtures([...list,{id:'twin',...cell(0,1)}])
  const fb=id=>ranks.get(id).slots['Front to Back']
  assert.deepEqual(['lowRight','low','a1','a6'].map(fb),[0,1,2,2])
  assert.equal(ranks.get('twin')['Left to Right'],ranks.get('a1')['Left to Right'])
})

function rig(){
  const config=demo()
  const project=config.projects[config.active]
  const base=project.patch.find(f=>f.profile==='wash-a')
  project.patch=['a1','a2','a3','a4','a5','a6'].map((id,i)=>({...base,id,name:id,address:1+i*7,...stage[id],calibration:calibration()}))
  project.groups=[{id:'left',name:'Sinistra',members:['a1','a2','a3']},{id:'right',name:'Destra',members:['a4','a5','a6']}]
  project.presets=[]
  project.livePads=[]
  const engine=new Engine(config,0)
  engine.command({type:'blackout',value:false},1,'operator')
  return {engine,project}
}
const chase={...layer().dim,fx:'Chase',fade:.15,min:0,max:1,speed:1,division:1,sync:true,spread:1,distribution:'Left to Right'}

test('Un effetto dato a più gruppi insieme si distribuisce su tutti i loro fari',()=>{
  const {engine}=rig()
  engine.command({type:'layer',groups:['left','right'],key:'dim',value:chase,fade:0},2,'operator')
  const on=id=>engine.previous.get(id).intensity>.5
  let left=0, right=0
  for(let t=30;t<3000;t+=10){
    engine.render(t)
    // a1 è il primo faro e a4 il quarto di sei: mai accesi insieme in una sequenza unica.
    assert.equal(on('a1')&&on('a4'),false,'i gruppi ripartono insieme a '+t+' ms')
    left+=Number(on('a1')); right+=Number(on('a4'))
  }
  assert.ok(left>0&&right>0)

  // La distribuzione condivisa resta dopo salvataggio e ripristino dello show.
  const {showState}=engine.captureShow()
  validateShowState(showState,engine.project.zones)
  assert.deepEqual(Object.fromEntries(showState.overrides)['left'].dim.span,['left','right'])
})

test('Ogni gruppo da solo continua a distribuirsi sui suoi fari',()=>{
  const {engine}=rig()
  engine.command({type:'layer',groups:['left'],key:'dim',value:chase,fade:0},2,'operator')
  engine.command({type:'layer',groups:['right'],key:'dim',value:chase,fade:0},3,'operator')
  for(let t=10;t<200;t+=10)engine.render(t)
  assert.equal(engine.previous.get('a1').intensity,engine.previous.get('a4').intensity)
})
