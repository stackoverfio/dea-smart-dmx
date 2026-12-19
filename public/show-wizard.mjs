import { button, escape, field, getMode, getProject, icon, input, select, slider, toggle } from './ui.mjs'
import { stageBoard } from './stage-board.mjs'
import { board } from './calibration.mjs'

const steps=['Patch','Calibrazione','Stage','Pad']
export const blankWizardItem=()=>({profile:'',mode:'',universe:1,count:1})
/** Teste scelte per la calibrazione del wizard: di default tutte. */
export const wizardCalIds=s=>s.showWizard.calIds??wizardHeads(s).map(f=>f.id)
export const wizardHeads=s=>s.showWizard.preview?.patch.filter(f=>getMode(s,f)?.channels.some(c=>c.kind==='pan'||c.kind==='tilt'))??[]

export function showWizardView(s) {
  const wizard=s.showWizard
  const {step,pending,name,items,preview,pads,selected}=wizard
  const profiles=s.config.fixtures.filter(profile=>!profile.demo||profile.id==='smoke')
  const numeric=(key,value,min,max)=>input(key,value,'number','min="'+min+'" max="'+max+'" step="1"')
  let content
  if(step===0){
    const models=[['','Scegli fixture'],...profiles.map(p=>[p.id,p.manufacturer+' '+p.model])]
    content=field('Nome dello show',input('wizard.name',name,'text','maxlength="96" autocomplete="off"'))+
      items.map((item,i)=>{
        const key='wizard.'+i+'.'
        const profile=profiles.find(p=>p.id===item.profile)
        const modes=[['','Scegli modalità'],...(profile?.modes.map(m=>[m.id,m.name+' · '+m.footprint+' CH'])??[])]
        return '<fieldset class="wizard-item" aria-label="Riga patch '+(i+1)+'">'+
          field('Fixture',select(key+'profile',item.profile,models))+
          field('Modalità DMX',select(key+'mode',item.mode,modes,profile?'':'disabled'))+
          field('Quantità',numeric(key+'count',item.count,1,256))+
          field('Universo',numeric(key+'universe',item.universe,0,32767))+
          button('wizard-remove',icon('trash',18),{value:i,disabled:items.length===1,className:'ghost',title:'Rimuovi riga'})+'</fieldset>'
      }).join('')+button('wizard-add',icon('plus',18)+' Aggiungi fixture',{className:'ghost'})
  }else if(step===1){
    const heads=wizardHeads(s), cal=wizard.cal
    const center=cal?.draft.zones[cal.zone]
    const ids=new Set(wizardCalIds(s)), chosen=heads.filter(f=>ids.has(f.id))
    const tile=(act,id,label,pressed,lead=false)=>'<button type="button" class="cal-tile'+(lead?' lead':'')+
      '" data-act="'+act+'" data-value="'+escape(id)+'" aria-pressed="'+pressed+'">'+icon('live',18)+'<strong>'+escape(label)+'</strong>'+
      (lead?'<small>Faro guida</small>':'')+'</button>'
    const groupTile=(id,label,members)=>{
      const count=members.filter(f=>ids.has(f.id)).length
      return tile(id?'wizard-cal-group':'wizard-cal-all',id,label,count===0?'false':count===members.length?'true':'mixed')
    }
    const groups=(preview?.groups??[]).map(g=>({...g,heads:heads.filter(f=>g.members.includes(f.id))})).filter(g=>g.heads.length)
    content=cal?'<section class="panel cal-targets"><h2>Fari coinvolti <span>'+chosen.length+' / '+heads.length+'</span></h2>'+
      '<div class="cal-tiles cal-groups" role="group" aria-label="Gruppi">'+groupTile('','Tutte le teste',heads)+
      groups.map(g=>groupTile(g.id,g.name,g.heads)).join('')+'</div>'+
      '<div class="cal-tiles" role="group" aria-label="Fari">'+heads.map(f=>tile('wizard-cal-head',f.id,f.name,String(ids.has(f.id)),cal.id===f.id)).join('')+
      '</div></section><section class="xy-panel wizard-calibration">'+
      field('Faro guida',select('wizard-head',cal.id,chosen.map(f=>[f.id,f.name])))+
      (chosen.length>1?'<p class="empty">Zona e centro valgono per tutti i fari scelti e si adattano ai limiti di ognuno. I limiti massimi si modificano solo sul faro guida.</p>':'')+
      '<div class="two">'+slider('wizard-center-x',center.x,'Centro pan')+slider('wizard-center-y',center.y,'Centro tilt')+'</div>'+
      '<div class="row wrap">'+button('wizard-cal-tool','Zona creativa',{value:'zone',className:'cal-edit'})+
      button('wizard-cal-tool','Limiti massimi',{value:'limits',className:'cal-edit'})+
      button('wizard-cal-store-center','Memorizza punto come centro',{className:'action',disabled:!cal.pointer})+
      button('wizard-cal-center','Prova centro',{className:'ghost'})+'</div>'+
      '<p class="empty">Trascina il centro e i bordi. Tocca la griglia per provare una posizione.</p>'+board()+'</section>':
      '<p class="empty">Il patch non contiene teste mobili da calibrare.</p>'
  }else if(step===2){
    const names=new Map(preview.patch.map(f=>[f.id,f.name]))
    content='<p class="empty">Trascina i fari o usa le frecce sulla tastiera per cambiare posizione. Puoi proseguire con la disposizione proposta.</p>'+
      stageBoard(preview.patch,names,selected,'wizard-stage-select',true)+
      '<details class="wizard-addresses"><summary>Indirizzi assegnati</summary><ul>'+preview.patch.map(f=>
        '<li><span>'+escape(f.name)+'</span><strong>U'+f.universe+' · '+f.address+'</strong></li>').join('')+'</ul></details>'
  }else{
    content='<p class="empty">Scegli i preset per Live. Il primo banco si riempie prima di passare al secondo.</p>'+
      (preview.groups.length?'<div class="wizard-presets">'+preview.groups.map(group=>
        '<fieldset><legend>'+escape(group.name)+'</legend>'+
        preview.presets.filter(p=>p.group===group.id).map(p=>toggle('wizard-pad.'+p.id,pads.includes(p.id),
          escape(p.name.slice(group.name.length+3)))).join('')+'</fieldset>').join('')+'</div>':
        '<p class="empty">Nel Patch di questo show non ci sono gruppi luce.</p>')+
      '<p class="empty">Quando carichi il nuovo show, parte in simulazione e in blackout.</p>'
  }
  const transmitting=s.status?.net.mode==='live'
  const settings=getProject(s).settings
  return '<section class="panel show-wizard" aria-labelledby="wizard-title"><div class="panel-head">'+
    '<h2 id="wizard-title">'+icon('shows')+' Nuovo show guidato</h2>'+button('wizard-cancel','Annulla',{disabled:pending,className:'ghost'})+'</div>'+
    '<ol class="wizard-steps">'+steps.map((label,i)=>'<li'+(i===step?' aria-current="step"':i<step?' class="done"':'')+'><b>'+
      (i<step?icon('check',14):i+1)+'</b><span>'+label+'</span></li>').join('')+'</ol>'+
    '<div class="wizard-test row wrap">'+button('wizard-test',wizard.testing?'Ferma prova Art-Net':'Attiva prova Art-Net',
      {disabled:pending||!s.online||transmitting,className:wizard.testing?'danger':'action'})+
    '<small id="wizard-test-status">'+(transmitting?'Spegni Art-Net dello show corrente prima della prova.':
      'Nodo '+escape(settings.ip)+' · Bianco 50%')+'</small></div>'+
    '<fieldset class="wizard-content"'+(pending?' disabled':'')+'>'+content+'</fieldset>'+
    '<div class="wizard-actions">'+(step>0?button('wizard-back','Indietro',{disabled:pending,className:'ghost'}):'')+
    (step===3?'<small id="wizard-live-note"'+(transmitting?'':' hidden')+'>Con Art-Net acceso, lo show viene salvato nella libreria.</small>':'')+
    button(step===3?'wizard-finish':'wizard-next',pending?'Attendi…':['Continua alla calibrazione','Continua allo Stage','Continua ai pad',transmitting?'Crea show':'Crea e apri show'][step],
      {disabled:pending,className:'primary'})+'</div></section>'
}
