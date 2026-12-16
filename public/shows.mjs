import { button, escape, field, getMode, getProject, icon, input, panel } from './ui.mjs'
import { showWizardView } from './show-wizard.mjs'

const dateFormat=new Intl.DateTimeFormat('it-IT',{dateStyle:'short',timeStyle:'short'})
const meta=p=>p.patch.length+' apparecchi · '+p.groups.length+' gruppi · '+p.presets.length+' preset'
const sortedShows=({active,projects})=>Object.entries(projects).sort(([a,x],[b,y])=>
  Number(b===active)-Number(a===active)||x.name.localeCompare(y.name,'it'))

export function showMenu(s,open) {
  const {active}=s.config, project=getProject(s)
  const items=sortedShows(s.config).map(([id,show])=>id===active?
    '<li class="show-menu-active">'+icon('check',16)+'<strong>'+escape(show.name)+'</strong></li>':
    '<li><button type="button" data-show-load data-act="show-load" data-value="'+escape(id)+'" title="'+escape(loadTitle(s,id))+'">'+
    escape(show.name)+'</button></li>').join('')
  return '<details id="show-menu" class="show-menu"'+(open?' open':'')+'><summary title="'+escape(project.name)+'">'+
    icon('shows',19)+'<span>Show</span><i class="show-chevron">'+icon('left',12)+'</i></summary>'+
    '<div class="show-menu-panel"><small id="show-menu-status" hidden>Art-Net acceso: cambi show con dissolvenza di 2 s solo tra show con lo stesso patch.</small>'+
    '<ul aria-label="Show salvati">'+items+'</ul><a href="#shows"'+(s.page==='shows'?' aria-current="page"':'')+
    '>Gestisci show</a></div></details>'
}

/** Con Art-Net acceso il server indica gli show con lo stesso impianto, caricabili con dissolvenza. */
export const liveLoadable=(s,id)=>s.liveShows?.includes(id)===true
const loadTitle=(s,id)=>s.status?.net.mode!=='live'?'Carica in blackout':
  liveLoadable(s,id)?'Passa a questo show con dissolvenza di 2 s':'Patch o destinazione Art-Net diversi: spegni Art-Net per caricarlo'

export function showsView(s) {
  const {active}=s.config
  const p=getProject(s)
  const hasHeads=p.patch.some(f=>getMode(s,f)?.channels.some(c=>c.kind==='pan'||c.kind==='tilt'))
  const transmitting=s.status?.net.mode==='live'
  const shows=sortedShows(s.config)
  const cards=shows.map(([id,show])=>{
    const current=id===active
    return '<li class="show-card'+(current?' active':'')+'"><div class="show-card-copy">'+
      '<span class="show-card-name"><strong>'+escape(show.name)+'</strong>'+(current?'<span class="show-tag">ATTIVO</span>':'')+'</span>'+
      '<small>'+meta(show)+'</small>'+
      '<small>'+(show.savedAt?'Ultimo salvataggio '+escape(dateFormat.format(new Date(show.savedAt))):'Configurazione impianto')+'</small></div>'+
      button('show-load',current?'Ricarica':'Carica',{value:id,className:current?'ghost':'action',
        disabled:transmitting&&!liveLoadable(s,id)||(current&&!show.showState),
        title:loadTitle(s,id)})+'</li>'
  }).join('')
  return '<div class="page-title"><div><h1>Show</h1><p>Impianti e impostazioni live salvati</p></div>'+
    '<div class="title-actions"><a class="small-link" href="#'+s.desk.view+'">'+icon('live',16)+' Controllo attivo</a></div></div>'+
    (s.showWizard?showWizardView(s):
    (s.guidedShow===active?'<div class="panel wizard-created"><strong>Show pronto</strong><div class="row wrap">'+
      '<a class="small-link" href="#live2">'+icon('grid',16)+' Apri Live</a>'+
      '<a class="small-link" href="#livesim" target="_blank" rel="noopener">'+icon('beam',16)+' Apri LiveSim</a></div></div>':'')+
    '<div class="detail-grid"><div>'+panel('Libreria show','shows','<ul class="show-list">'+cards+'</ul>'+
      (transmitting?'<p class="empty">Art-Net acceso: puoi passare con dissolvenza di 2 s agli show con lo stesso patch e la stessa destinazione. Per gli altri spegni Art-Net.</p>':''))+'</div><div>'+
    panel('Show attivo','live','<p class="show-active-name">'+escape(p.name)+'</p><p class="empty">'+meta(p)+'</p>'+
      '<p class="empty">Salva impostazioni, effetti correnti e livelli dei gruppi insieme al patch.</p>'+
      '<div class="row wrap">'+button('show-save','Salva show attivo',{className:'primary'})+
      (hasHeads?'<a class="small-link" href="#calibration">'+icon('target',16)+' Calibra teste</a>':'')+
      button('show-artnet',transmitting?'Spegni Art-Net':'Accendi Art-Net',{className:'action',disabled:true})+
      '</div><p class="empty" id="show-artnet-status" role="status"></p>')+
    panel('Crea un nuovo show','plus',field('Nome dello show',input('show-name',s.showName??'','text','maxlength="96" autocomplete="off"'))+
      '<div class="row wrap">'+button('wizard-open','Avvia wizard',{className:'primary'})+button('show-new','Crea vuoto',{className:'action'})+
      button('show-copy','Salva copia dello show attivo',{className:'action'})+'</div>'+
      '<p class="empty">Uno show vuoto parte dal Patch. Una copia include fari, calibrazioni, preset e impostazioni live dello show attivo.</p>')+
    '</div></div>')
}
