// Test live della modalità sviluppatore: usa la pagina Live con gli stessi comandi di chi la suona
// (pad, effetti, colori, gruppi, master, BPM, Tutto On, blackout) e misura latenza e regolarità dell'uscita.
// Il server fotografa lo stato all'avvio e lo ripristina alla fine, allo stop o se il dispositivo sparisce.
import { ask } from './dialog.mjs'
import { escape, effects } from './ui.mjs'

const REPORT_KEY='smart-dmx-live-test-report'
const DEV_KEY='smart-dmx-dev-mode'

export function devModeEnabled(){
  try{return localStorage.getItem(DEV_KEY)==='on'}catch{return false}
}
export function setDevMode(value){
  try{localStorage.setItem(DEV_KEY,value?'on':'off')}catch{}
}
export function lastLiveTestReport(){
  try{return JSON.parse(localStorage.getItem(REPORT_KEY)??'null')}catch{return null}
}

class Stopped extends Error {}

export function summarize(values){
  const list=values.filter(Number.isFinite).sort((a,b)=>a-b)
  if(!list.length)return {count:0,min:null,average:null,p95:null,max:null}
  const pick=ratio=>list[Math.min(list.length-1,Math.ceil(list.length*ratio)-1)]
  const round=value=>Math.round(value*10)/10
  return {count:list.length,min:round(list[0]),average:round(list.reduce((a,b)=>a+b,0)/list.length),
    p95:round(pick(.95)),max:round(list[list.length-1])}
}

/** Valutazione sintetica: good, slow o bad, con le soglie usate anche nel report. */
export function grade(report){
  const checks=[]
  const add=(label,level)=>checks.push({label,level})
  const p95=report.commands.p95
  if(p95!==null)add('Comandi',p95<60?'good':p95<150?'slow':'bad')
  const ws=report.websocket.average
  if(ws!==null)add('WebSocket',ws<60?'good':ws<150?'slow':'bad')
  const frames=report.engine?.frames
  if(frames?.frames){
    add('Frame persi',frames.missed===0?'good':frames.missed<=3?'slow':'bad')
    add('Jitter',frames.jitter<2?'good':frames.jitter<6?'slow':'bad')
  }
  if(report.expectedFlashes&&report.engine?.flashes!=null){
    add('Tutto On',report.engine.flashes===report.expectedFlashes?'good':'bad')
  }
  if(report.engine?.artnet)add('Errori Art-Net',report.engine.artnet.errors===0?'good':'bad')
  add('Errori comandi',report.failures.length===0?'good':report.failures.length<=2?'slow':'bad')
  const level=checks.some(c=>c.level==='bad')?'bad':checks.some(c=>c.level==='slow')?'slow':'good'
  return {level,checks}
}

/**
 * @param {{s:any,p:()=>any,actions:Record<string,(value?:string)=>any>,command:(c:any)=>Promise<any>,render:()=>void,
 *   show:(text:string,bad?:boolean)=>void,beginHold:(node:Element|null,type:string)=>void,releaseHold:(send?:boolean)=>void,
 *   beginPadPress:(slot:number,key:string,node?:Element|null)=>void,finishPadPress:(key:string,send?:boolean)=>void,
 *   liveLayer:(key:string,value:any)=>Promise<void>,scopedLayer:(s:any,key:string)=>any,padReady:(project:any,pad:any)=>boolean,
 *   ping:()=>boolean,deskLocked:()=>boolean}} d
 */
export function createLiveTest(d){
  /** @type {any} */
  let run=null

  const running=()=>Boolean(run)
  const check=()=>{if(!run||run.abort.signal.aborted)throw new Stopped()}
  const wait=ms=>new Promise((resolve,reject)=>{
    if(!run||run.abort.signal.aborted){reject(new Stopped());return}
    const signal=run.abort.signal
    const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve(undefined)},ms)
    const stop=()=>{clearTimeout(timer);reject(new Stopped())}
    signal.addEventListener('abort',stop,{once:true})
  })
  const beatMs=()=>60000/(d.s.status?.clock?.bpm||120)

  function observeCommand(c,ms,error){
    if(!run||!c)return
    if(c.type==='liveTest'){if(c.action==='renew'&&!error)run.base.push(ms);return}
    run.commands.push(ms)
    if(error)run.failures.push({step:run.label,message:String(error?.message??error)})
  }
  function observeLatency(ms){if(run)run.websocket.push(ms)}

  // Banner fuori da #app: il render della pagina non lo cancella e FERMA resta sempre raggiungibile.
  function banner(){
    let node=document.getElementById('live-test-banner')
    if(!node){
      node=document.createElement('div')
      node.id='live-test-banner'
      node.className='live-test-banner'
      node.setAttribute('role','status')
      node.innerHTML='<div><strong>TEST LIVE</strong><span id="live-test-step"></span><progress id="live-test-progress" max="1" value="0"></progress></div>'+
        '<button type="button" id="live-test-stop" class="danger">FERMA</button>'
      node.querySelector('#live-test-stop')?.addEventListener('click',()=>{void stop()})
      document.body.append(node)
    }
    return node
  }
  function progress(){
    if(!run)return
    const step=document.getElementById('live-test-step'), bar=document.getElementById('live-test-progress')
    const elapsed=Math.round((performance.now()-run.startedAt)/1000)
    const text=' Passo '+Math.min(run.index+1,run.steps.length)+'/'+run.steps.length+' · '+run.label+' · '+elapsed+' s'
    if(step&&step.textContent!==text)step.textContent=text
    if(bar instanceof HTMLProgressElement)bar.value=run.steps.length?run.index/run.steps.length:0
  }

  function quickColor(group,index){return d.actions['v2-quick-color'](group+'/'+index)}
  async function setLayer(key,changes){
    await d.liveLayer(key,{...structuredClone(d.scopedLayer(d.s,key)),...changes})
  }
  // Il master passa dallo slider vero, con lo stesso limite di invio dell'interfaccia.
  async function slideMaster(from,to,steps=12){
    for(let i=0;i<=steps;i++){
      const slider=document.getElementById('master')
      if(!(slider instanceof HTMLInputElement))return
      slider.value=String(Math.round((from+(to-from)*i/steps)*100)/100)
      slider.dispatchEvent(new Event('input',{bubbles:true}))
      await wait(80)
    }
  }

  function plan(){
    const project=d.p()
    const groups=project.groups.slice(0,4)
    const pads=(project.livePads??[]).filter(pad=>d.padReady(project,pad)).sort((a,b)=>a.slot-b.slot).slice(0,16)
    const toggles=pads.filter(pad=>pad.mode!=='flash')
    const steps=[]
    const add=(label,fn)=>steps.push({label,fn})
    add('Preparazione',async()=>{
      if(d.s.groups.join()!=='all')await d.actions.group('all')
      if(d.s.status?.blackout)await d.actions.blackout()
      await wait(300)
      await slideMaster(.3,1)
    })
    add('BPM e TAP',async()=>{
      await d.command({type:'bpm',value:128})
      await wait(400)
      for(let i=0;i<4;i++){await d.actions.tap();await wait(469)}
      await wait(600)
    })
    add('Effetti dimmer',async()=>{
      for(const fx of [...effects.dim.filter(name=>name!=='Solid'),'Solid']){await d.actions.fx('dim/'+fx);await wait(1400)}
    })
    add('Effetti colore',async()=>{
      for(const fx of effects.color){await d.actions.fx('color/'+fx);await wait(1200)}
    })
    add('Movimento',async()=>{
      for(const fx of effects.move){await d.actions.fx('move/'+fx);await wait(1300)}
      await d.actions.fx('move/Static')
    })
    add('Velocità',async()=>{
      await d.actions.fx('dim/Pulse')
      for(const speed of [.5,1,2,4,1]){await setLayer('dim',{speed});await setLayer('color',{speed});await wait(900)}
    })
    add('Colori rapidi',async()=>{
      const palette=d.scopedLayer({...d.s,groups:['all']},'color')?.palette??[]
      for(let i=0;i<palette.length;i++){await quickColor('all',i);await wait(500)}
    })
    if(groups.length)add('Gruppi',async()=>{
      for(const group of groups){
        await d.actions.group('all')
        await d.actions.group(group.id)
        await d.actions.fx('dim/Pulse')
        await d.actions.fx('color/Color Chase')
        await wait(1200)
        await d.command({type:'groupLevel',groups:[group.id],value:.5})
        await wait(500)
        await d.command({type:'groupLevel',groups:[group.id],value:1})
        await wait(300)
      }
      await d.actions.group('all')
    })
    if(pads.length)add('Pad',async()=>{
      for(const pad of pads){
        if(pad.mode==='flash'){
          const key='live-test-'+pad.slot
          d.beginPadPress(pad.slot,key,null)
          try{await wait(1200)}finally{d.finishPadPress(key)}
          await wait(400)
          continue
        }
        const start=(pad.timing??0)*beatMs()
        await d.actions['v2-pad-fire'](String(pad.slot))
        await wait(start+1800)
        await d.actions['v2-pad-fire'](String(pad.slot))
        await wait(start+500)
      }
    })
    add('Tutto On',async()=>{
      const node=document.querySelector('[data-act=hold][data-value=flash]')
      if(!(node instanceof HTMLButtonElement)||node.disabled)throw new Error('Tutto On non disponibile')
      run.expectedFlashes++
      d.beginHold(node,'flash')
      try{await wait(1500)}finally{d.releaseHold()}
      await wait(500)
    })
    add('Tutto On · 130 BPM',async()=>{
      for(let i=0;i<8;i++){
        check()
        const node=document.querySelector('[data-act=hold][data-value=flash]')
        if(!(node instanceof HTMLButtonElement)||node.disabled)throw new Error('Tutto On non disponibile')
        const start=performance.now()
        run.expectedFlashes++
        d.beginHold(node,'flash')
        try{await wait(80)}finally{d.releaseHold()}
        await wait(Math.max(100,60000/130-(performance.now()-start)))
      }
    })
    add('Raffica di comandi',async()=>{
      // Tocchi rapidi come dal vivo: i comandi partono senza aspettare la risposta del precedente.
      const palette=d.scopedLayer({...d.s,groups:['all']},'color')?.palette??[]
      const sent=[]
      for(let i=0;i<30&&palette.length;i++){sent.push(Promise.resolve(quickColor('all',i%palette.length)).catch(()=>{}));await wait(40)}
      await Promise.all(sent)
      await slideMaster(1,.4,20)
      await slideMaster(.4,1,20)
      const pad=toggles.find(item=>!item.timing)
      if(pad)for(let i=0;i<6;i++){await d.actions['v2-pad-fire'](String(pad.slot));await wait(150)}
      await wait(800)
    })
    add('Ripristina',async()=>{
      for(const key of ['dim','color','move']){await d.actions['v2-release'](key);await wait(700)}
    })
    add('Blackout',async()=>{
      await d.actions.blackout()
      await wait(800)
      await d.actions.blackout()
      await wait(800)
    })
    return steps
  }

  async function navigateLive(){
    if(d.s.page!=='live2'){
      location.hash='#live2'
      for(let i=0;i<40&&d.s.page!=='live2';i++)await new Promise(resolve=>setTimeout(resolve,50))
    }
    if(d.s.page!=='live2')throw new Error('Apri la Live per il test')
    if(d.s.padEdit)d.actions['v2-pad-close']()
    if(d.s.padEditMode)d.actions['v2-pad-mode']()
    if(d.deskLocked())await d.actions['take-live-desk']()
    if(d.deskLocked())throw new Error('Serve il controllo della Live su questo dispositivo')
  }

  async function start(){
    if(run)return
    const s=d.s
    if(!s.online||!s.client)throw new Error('Controller non collegato')
    if(s.status?.wizardTest)throw new Error('Chiudi la prova del wizard prima del test')
    if(s.status?.liveTest&&s.status.liveTest.client!==s.client)throw new Error('Test live già in corso su un altro dispositivo')
    const live=s.status?.net?.mode==='live'
    const ok=await ask((live?'Art-Net è acceso: i fari reali ':'Art-Net è in simulazione: solo l’anteprima ')+
      'si muoveranno, cambieranno colore ed effetti e i pad si accenderanno per uno-tre minuti, secondo i pad configurati. Tutto On include otto lampi bianchi a 130 BPM. Il fumo non viene mai usato. '+
      'Puoi fermare subito con FERMA o con Esc: alla fine, allo stop o se il dispositivo si scollega torna lo stato di prima.',
      {title:'Avviare il test live?',confirm:'Avvia test',danger:live})
    if(!ok)return
    await navigateLive()
    const previousGroups=[...s.groups]
    const reply=await d.command({type:'liveTest',action:'start'})
    run={abort:new AbortController(),startedAt:performance.now(),at:new Date().toISOString(),index:0,label:'Avvio',steps:[],
      expectedFlashes:0,commands:[],base:[],websocket:[],failures:[],reason:'completed',previousGroups,live:reply?.live===true,rate:reply?.rate,timers:[]}
    run.steps=plan()
    banner().hidden=false
    document.body.classList.add('live-test-running')
    run.timers.push(setInterval(()=>{
      d.command({type:'liveTest',action:'renew'}).catch(()=>{if(run&&!run.abort.signal.aborted){run.reason='server';run.abort.abort()}})
    },1000))
    run.timers.push(setInterval(()=>d.ping(),500))
    run.timers.push(setInterval(progress,250))
    d.render()
    run.done=execute()
    return run.done
  }

  async function execute(){
    const current=run
    try{
      for(current.index=0;current.index<current.steps.length;current.index++){
        const step=current.steps[current.index]
        current.label=step.label
        progress()
        check()
        try{await step.fn()}
        catch(error){
          if(error instanceof Stopped)throw error
          current.failures.push({step:step.label,message:String(error?.message??error)})
        }
      }
    }catch(error){
      if(!(error instanceof Stopped))current.failures.push({step:current.label,message:String(error?.message??error)})
    }
    return finish(current)
  }

  async function finish(current){
    for(const timer of current.timers)clearInterval(timer)
    d.releaseHold(false)
    for(let slot=0;slot<64;slot++)d.finishPadPress('live-test-'+slot,false)
    let engine=null, restoreError=''
    try{
      const reply=await d.command({type:'liveTest',action:'stop',reason:current.reason==='completed'?'completed':'aborted'})
      engine=reply?.report??null
    }catch(error){restoreError=String(error?.message??error)}
    run=null
    document.body.classList.remove('live-test-running')
    const node=document.getElementById('live-test-banner')
    if(node)node.hidden=true
    d.s.groups=current.previousGroups.filter(id=>id==='all'||d.p().groups.some(group=>group.id===id))
    if(!d.s.groups.length)d.s.groups=['all']
    const report={at:current.at,duration:Math.round(performance.now()-current.startedAt),reason:current.reason,
      steps:current.steps.length,completedSteps:current.reason==='completed'?current.steps.length:current.index,
      output:engine?.output??(current.live?'live':'simulation'),rate:current.rate,
      expectedFlashes:current.expectedFlashes,commands:summarize(current.commands),baseline:summarize(current.base),websocket:summarize(current.websocket),
      failures:current.failures.slice(0,40),engine,
      restored:engine?engine.restored===true:current.reason==='server',
      restoreError:engine?.restoreError??restoreError}
    report.grade=grade(report)
    try{localStorage.setItem(REPORT_KEY,JSON.stringify(report))}catch{}
    d.render()
    showReport(report)
    return report
  }

  /** Ferma il test: il server ripristina lo stato di prima. */
  function stop(reason='aborted'){
    if(!run)return Promise.resolve(null)
    if(!run.abort.signal.aborted){run.reason=reason;run.abort.abort()}
    return run.done
  }

  return {running,start,stop,observeCommand,observeLatency}
}

const levelLabel={good:'OK',slow:'Da controllare',bad:'Problema'}
const ms=value=>value===null||value===undefined?'—':value.toLocaleString('it-IT',{maximumFractionDigits:1})+' ms'
const row=(label,value)=>'<dt>'+escape(label)+'</dt><dd>'+escape(value)+'</dd>'
const reasons={completed:'Completato',aborted:'Fermato',server:'Chiuso dal controller'}

export function reportHtml(report){
  if(!report)return '<p class="empty">Nessun test eseguito su questo dispositivo.</p>'
  const f=report.engine?.frames, net=report.engine?.artnet
  const stats=value=>value.count?ms(value.average)+' · p95 '+ms(value.p95)+' · max '+ms(value.max):'—'
  return '<div class="live-test-grade" data-level="'+report.grade.level+'"><strong>'+escape(levelLabel[report.grade.level])+'</strong>'+
    report.grade.checks.map(c=>'<span data-level="'+c.level+'">'+escape(c.label)+'</span>').join('')+'</div>'+
    '<dl class="host-data">'+
    row('Data',new Date(report.at).toLocaleString('it-IT'))+
    row('Esito',(reasons[report.reason]??report.reason)+' · '+report.completedSteps+'/'+report.steps+' passi · '+Math.round(report.duration/1000)+' s')+
    row('Uscita',report.output==='live'?'Art-Net acceso':'Simulazione')+
    row('Stato ripristinato',report.restored?(report.engine?'Sì':'Sì, dal controller (test chiuso dal server)'):'No'+(report.restoreError?' · '+report.restoreError:''))+
    row('Latenza comandi ('+report.commands.count+')',stats(report.commands))+
    (report.expectedFlashes&&report.engine?.flashes!=null?
      row('Tutto On · impulsi visti dal motore',report.engine.flashes+' / '+report.expectedFlashes):'')+
    row('Andata e ritorno di base',stats(report.baseline))+
    row('WebSocket ('+report.websocket.count+')',stats(report.websocket))+
    (f?row('Frame motore',f.frames+' a '+(f.rate??'—')+' Hz (atteso '+(report.rate??'—')+' Hz)')+
      row('Intervallo frame','medio '+ms(f.average)+' · atteso '+ms(f.target)+' · p99 '+ms(f.p99)+' · max '+ms(f.maxGap))+
      row('Jitter',ms(f.jitter))+
      row('Frame in ritardo / persi',f.late+' / '+f.missed):'')+
    (net?row('Pacchetti Art-Net inviati',String(net.sent))+row('Errori Art-Net',String(net.errors)+(net.errors>0&&net.lastError?' · '+net.lastError:'')):'')+
    (report.engine?row('Errori del motore',String(report.engine.faults)):'')+
    '</dl>'+
    (report.failures.length?'<h3>Comandi non riusciti</h3><ul class="live-test-failures">'+
      report.failures.map(item=>'<li><strong>'+escape(item.step)+'</strong> '+escape(item.message)+'</li>').join('')+'</ul>':'')
}

function showReport(report){
  let node=document.getElementById('live-test-report')
  if(!(node instanceof HTMLDialogElement)){
    node=document.createElement('dialog')
    node.id='live-test-report'
    node.className='app-confirm live-test-report'
    node.setAttribute('aria-labelledby','live-test-report-title')
    node.addEventListener('click',async ev=>{
      const target=ev.target instanceof Element?ev.target.closest('[data-report]'):null
      if(!target)return
      if(target.getAttribute('data-report')==='copy'){
        try{await navigator.clipboard.writeText(JSON.stringify(lastLiveTestReport(),null,2));target.textContent='Copiato'}
        catch{target.textContent='Copia non disponibile'}
        return
      }
      /** @type {HTMLDialogElement} */(node).close()
    })
    document.body.append(node)
  }
  node.innerHTML='<h2 id="live-test-report-title">Report test live</h2>'+reportHtml(report)+
    '<div class="app-confirm-actions"><button type="button" data-report="copy">Copia report</button>'+
    '<button type="button" data-report="close" class="primary" autofocus>Chiudi</button></div>'
  try{/** @type {HTMLDialogElement} */(node).showModal()}catch{node.setAttribute('open','')}
}
