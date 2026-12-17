import { ask } from './dialog.mjs'
// Wizard Crea show: patch guidato, calibrazione per gruppo, prova Art-Net, stage e pad.
// Spostato da app.mjs senza cambi di comportamento: le dipendenze arrivano dal contesto dell'app.
import { $, $$ } from './ui.mjs'
import { api } from './controller-connection.mjs'
import { blankWizardItem, wizardCalIds, wizardHeads } from './show-wizard.mjs'
import { drawCalibration, moveCalibrationCenter, toggleCalibrationSelection } from './calibration.mjs'
import { transferGroupPoint, transferGroupZone } from './group-zone.mjs'

/** @param {any} ctx */
export function wizardActions(ctx) {
  const {applyConfig,clone,render,s,show}=ctx
  function selectWizardHead(id){
    const wizard=s.showWizard
    const head=wizardHeads(s).find(f=>f.id===id)??wizardHeads(s)[0]
    wizard.cal=head?{id:head.id,zone:'Dancefloor',tool:'zone',pointer:null,
      draft:wizard.calibrations[head.id]??=clone(head.calibration)}:null
  }
  // La zona del faro guida si riporta sulle altre teste scelte, adattata ai loro limiti.
  function syncWizardGroup(wizard){
    const cal=wizard.cal
    if(!cal)return
    for(const head of wizardHeads(s)){
      if(head.id===cal.id||!wizardCalIds(s).includes(head.id))continue
      const target=wizard.calibrations[head.id]??=clone(head.calibration)
      target.zones[cal.zone]=transferGroupZone(cal.draft,target,cal.zone)
    }
  }
  function toggleWizardTargets(ids){
    const wizard=s.showWizard
    if(!ids.length||!wizard?.cal)return
    const next=toggleCalibrationSelection(wizardCalIds(s),ids)
    if(!next.length)return
    wizard.calIds=next
    if(!next.includes(wizard.cal.id))selectWizardHead(next[0])
    queueWizardTest(wizard)
    render()
  }
  function drawWizardCalibration(){
    const cal=s.showWizard?.cal
    if(!cal)return
    for(const tool of $$('[data-act=wizard-cal-tool]'))tool.setAttribute('aria-pressed',String(tool.dataset.value===cal.tool))
    const storeCenter=$('[data-act=wizard-cal-store-center]')
    if(storeCenter)storeCenter.disabled=!cal.pointer
    for(const [axis,value] of ['x','y'].map(axis=>[axis,cal.draft.zones[cal.zone][axis]])){
      const input=$('[data-field=wizard-center-'+axis+']')
      if(input instanceof HTMLInputElement&&input!==document.activeElement){
        input.value=String(value)
        input.parentElement.querySelector('output').value=Math.round(value*100)+'%'
      }
    }
    const position=s.status?.wizardTest?.positions[cal.id]
    drawCalibration({cal,online:s.online,status:{net:{mode:'simulation'},fixture:position?[{id:cal.id,position}]:[]}})
  }
  function wizardTestCommand(action,wizard){
    const context={client:wizard.testClient,revision:s.revision}
    if(action==='stop')return api('/api/shows/test','POST',{...context,action})
    const cal=wizard.step===1?wizard.cal:null
    syncWizardGroup(wizard)
    const group=cal?.pointer?wizardHeads(s).filter(f=>f.id!==cal.id&&wizardCalIds(s).includes(f.id)).map(f=>{
      const [x,y]=transferGroupPoint(cal.draft.limits,(wizard.calibrations[f.id]??f.calibration).limits,cal.pointer)
      return {id:f.id,x,y}
    }):[]
    const setup={
      items:wizard.items.filter(item=>item.profile&&item.mode&&Number.isInteger(item.count)&&item.count>0&&Number.isInteger(item.universe)),
      calibrations:wizard.calibrations,
      point:cal?.pointer?{id:cal.id,x:cal.pointer[0],y:cal.pointer[1],group}:null
    }
    const signature=JSON.stringify(setup)
    if(action==='update'&&wizard.testSignature===signature)return api('/api/shows/test','POST',{...context,action:'renew'})
    return api('/api/shows/test','POST',{...context,action,...setup}).then(result=>{
      wizard.testSignature=signature
      return result
    })
  }
  function queueWizardTest(wizard,delay=90){
    clearTimeout(wizard.testTimer)
    if(wizard.testing&&!wizard.testRequest)wizard.testTimer=setTimeout(()=>runWizardTest(wizard,'update'),delay)
  }
  async function runWizardTest(wizard,action){
    if(!wizard.testing)return
    const request=wizardTestCommand(action,wizard)
    wizard.testRequest=request
    try{await request}
    catch(error){
      if(wizard.testing){
        await stopWizardTest(wizard)
        render()
        show(error.message,true)
      }
    }finally{
      wizard.testRequest=null
      queueWizardTest(wizard,750)
    }
  }
  async function stopWizardTest(wizard=s.showWizard){
    if(!wizard?.testing)return
    wizard.testing=false
    clearTimeout(wizard.testTimer)
    await wizard.testRequest?.catch(()=>{})
    await wizardTestCommand('stop',wizard).catch(()=>{})
  }
  async function submitWizard(finish) {
    const wizard=s.showWizard
    if(!wizard||wizard.pending)return
    syncWizardGroup(wizard)
    if(!finish&&wizard.step>0){
      wizard.step++
      queueWizardTest(wizard)
      render()
      return
    }
    const {name,items}=wizard
    const signature=JSON.stringify([name.trim(),items])
    if(!finish&&wizard.preview&&wizard.signature===signature&&wizard.revision===s.revision){
      wizard.step=1
      render()
      return
    }
    const revision=finish?wizard.revision:s.revision
    wizard.pending=true
    render()
    try{
      if(finish)await stopWizardTest(wizard)
      const result=await api('/api/shows','POST',{action:'guided',revision,name,items,
        ...(finish?{positions:wizard.preview.patch.map(({id,x,y})=>({id,x,y})),
          calibrations:wizard.calibrations,pads:wizard.preview.presets.filter(v=>wizard.pads.includes(v.id)).map(v=>v.id)}:{preview:true})})
      if(finish){
        applyConfig(result)
        s.showWizard=null
        s.showName=''
        s.guidedShow=result.showId
        show(result.showId===result.config.active?'Show creato in blackout':'Show creato nella libreria')
      }else{
        wizard.preview=result
        wizard.signature=signature
        wizard.revision=revision
        // Pad proposti: On e Gioco dimmer per gruppo, più Centro, Cerchio, Sweep X e Sweep Y delle teste mobili.
        wizard.pads=result.presets.filter(p=>p.fx==='Solid'||p.fx==='Pulse'||/-move-/.test(p.id)).map(p=>p.id)
        wizard.selected=null
        wizard.step=1
        selectWizardHead(wizard.cal?.id)
        queueWizardTest(wizard)
      }
    }finally{
      wizard.pending=false
      render()
    }
  }
  const actions={
    'wizard-open':()=>{
      s.showWizard={step:0,name:$('[data-field=show-name]')?.value??'',items:[blankWizardItem()],pads:[],pending:false,calibrations:{}}
      render()
      $('[data-field="wizard.name"]')?.focus()
    },
    'wizard-cancel':async()=>{await stopWizardTest();s.showWizard=null;render()},
    'wizard-add':()=>{if(s.showWizard.items.length<256)s.showWizard.items.push(blankWizardItem());render()},
    'wizard-remove':i=>{
      const w=s.showWizard
      w.items.splice(Number(i),1);w.calibrations={};w.cal=null
      queueWizardTest(w)
      render()
    },
    'wizard-back':()=>{s.showWizard.step--;queueWizardTest(s.showWizard);render()},
    'wizard-test':async()=>{
      const wizard=s.showWizard
      if(wizard.testing){await stopWizardTest(wizard);render();return}
      if(!await ask('I fari del patch guidato si accenderanno in bianco al 50%.',{title:'Avviare la prova Art-Net?',confirm:'Avvia prova'}))return
      wizard.testing=true
      wizard.testClient=s.client
      render()
      await runWizardTest(wizard,'start')
    },
    'wizard-cal-head':id=>toggleWizardTargets([id]),
    'wizard-cal-all':()=>toggleWizardTargets(wizardHeads(s).map(f=>f.id)),
    'wizard-cal-group':id=>{
      const members=s.showWizard?.preview?.groups.find(g=>g.id===id)?.members??[]
      toggleWizardTargets(wizardHeads(s).filter(f=>members.includes(f.id)).map(f=>f.id))
    },
    'wizard-cal-tool':tool=>{s.showWizard.cal.tool=tool;drawWizardCalibration()},
    'wizard-cal-center':()=>{
      s.showWizard.cal.pointer=null
      queueWizardTest(s.showWizard)
      drawWizardCalibration()
    },
    'wizard-cal-store-center':()=>{
      const wizard=s.showWizard, cal=wizard.cal
      if(!cal.pointer)return
      moveCalibrationCenter(cal,...cal.pointer)
      cal.pointer=null
      queueWizardTest(wizard)
      drawWizardCalibration()
    },
    'wizard-next':()=>submitWizard(false),
    'wizard-finish':()=>submitWizard(true),
    'wizard-stage-select':id=>{s.showWizard.selected=id;render();$('[data-stage][aria-pressed=true]')?.focus({preventScroll:true})},
  }
  return {actions,selectWizardHead,syncWizardGroup,toggleWizardTargets,drawWizardCalibration,wizardTestCommand,queueWizardTest,runWizardTest,stopWizardTest,submitWizard}
}
