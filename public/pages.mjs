import { groupIcon, groupIcons, effectLabel, zoneLabel, escape as e, icon, slider, select, field, button, panel, toggle, input, getProject, getMode, multi, capNames, sortedUnique, pct, fixtureThumb, liveLock } from './ui.mjs'
import { batchPatchView } from './patch-batch.mjs'
import { addressCheck, addressCheckView, dmxPatchView } from './patch-dmx.mjs'
import { stageBoard } from './stage-board.mjs'
import { updateDjLinkSettings } from './djlink-settings.mjs'
import { pioneerSettings, updatePioneerSettings } from './pioneer-settings.mjs'
import { clockSettings, updateClockSettings } from './clock-settings.mjs'
import { updateSettings } from './update-settings.mjs'
import { devicesSettings } from './devices-settings.mjs'
import { developerSettings, updateDeveloperSettings } from './developer-settings.mjs'
const title=(name,summary,tools='')=>'<div class="page-title"><div><h1>'+name+'</h1><p>'+summary+'</p></div><div class="title-actions">'+tools+'</div></div>'
const num=(k,value,min,max,step=1)=>input(k,value,'number','min="'+min+'" max="'+max+'" step="'+step+'"')
const action=(act,label,value='')=>button(act,label,{value,className:'action'})
const primary=(act,label)=>button(act,label,{className:'primary'})
const row=(content)=>'<div class="row wrap">'+content+'</div>'
const fnames=s=>getProject(s).patch.map(f=>[f.id,f.name])
export function patchView(s) {
  const p=getProject(s)
  const codes=s.config.fixtures.map(f=>[f.id,f.manufacturer+' · '+f.model])
  const f=s.patchDraft
  const fixture=f?s.config.fixtures.find(pr=>pr.id===f.profile):null
  const mode=f?getMode(s,f):null
  const dmx=s.patchDisplay==='dmx'
  const locked=s.status?.net.mode==='live'
  const table='<div class="table-wrap"><table><thead><tr><th><span class="sr-only">Ordine</span></th><th>Nome</th><th>Profilo</th><th>Universo</th><th>Canali</th><th>Azioni</th></tr></thead><tbody>'+
    p.patch.map((r,i)=>{
      const m=getMode(s,r)
      const profile=s.config.fixtures.find(pr=>pr.id===r.profile)
      return '<tr data-patch-row class="'+(f?.id===r.id?'selected-row':'')+'"><td class="drag-cell"><button type="button" class="ghost drag-handle" data-patch-drag="'+e(r.id)+'" aria-label="Trascina '+e(r.name)+' per riordinare">'+icon('grip',18)+'</button></td><td>'+e(r.name)+'</td><td><span class="patch-profile">'+
        fixtureThumb(profile,'mini')+'<span>'+e(profile?.model)+'<small>'+e(m?.name)+'</small></span></span></td><td class="num">'+r.universe+
        '</td><td class="num">'+r.address+'–'+(r.address+(m?.footprint??1)-1)+'</td><td><div class="row patch-quick-actions">'+
        action('patch-edit','Modifica',r.id)+
        // Azioni meno frequenti e distruttive in un menu di riga: niente muro di pulsanti rossi.
        '<details class="row-menu"><summary aria-label="Altre azioni per '+e(r.name)+'">'+icon('menu',16)+'</summary><div>'+
        button('patch-sort',icon('left',14)+' Sposta sopra',{value:r.id+'/up',disabled:i===0,className:'ghost row-menu-up'})+
        button('patch-sort',icon('right',14)+' Sposta sotto',{value:r.id+'/down',disabled:i===p.patch.length-1,className:'ghost row-menu-down'})+
        button('patch-remove',icon('trash',14)+' Rimuovi',{value:r.id,className:'ghost patch-row-remove',disabled:locked,title:'Rimuovi '+r.name})+
        '</div></details></div></td></tr>'
    }).join('')+'</tbody></table></div>'
  const occupancy=sortedUnique(p.patch.map(f=>f.universe)).map(u=>{
    const fxs=p.patch.filter(f=>f.universe===u)
    const used=fxs.reduce((sum,f)=>sum+getMode(s,f).footprint,0)
    return '<div class="occupancy"><strong>Universo '+u+'</strong><span>'+used+' / 512</span><div>'+fxs.map(f=>
      '<i style="left:'+((f.address-1)/5.12)+'%;width:'+(getMode(s,f).footprint/5.12)+'%" title="'+e(f.name)+'"></i>').join('')+'</div></div>'
  }).join('')
  const editor=f?panel('Faro','patch',field('Nome',input('patch.name',f.name))+
    liveLock(locked,field('Profilo',select('patch.profile',f.profile,codes))+field('Modalità',select('patch.mode',f.mode,fixture?.modes.map(m=>[m.id,m.name])??[]))+
    '<div class="two">'+field('Universo',num('patch.universe',f.universe,0,32767))+
    field('Indirizzo',num('patch.address',f.address,1,512))+'</div>'+(mode?addressCheckView(s,f):'')+
    row(action('patch-auto','Primo indirizzo libero')),'il patch (profilo, modalità, universo, indirizzo)')+
    row(button('patch-save',locked?'Salva nome':'Salva',{className:'primary',disabled:mode?!addressCheck(s,f).ok:false}))+
    (p.patch.some(r=>r.id===f.id)?row(action('patch-identify','Identifica')+action('patch-cal','Calibra')+action('patch-test','Test canali')+
      button('patch-remove','Rimuovi',{value:f.id,className:'danger',disabled:locked,title:'Rimuovi '+f.name}))+
    (locked?'':'<div class="row">'+field('Copie',num('patch-copies',s.copies??1,1,32))+action('patch-copy','Duplica')+'</div>'):'')+
    ''):''
  const g=s.groupDraft
  const groups=panel('Gruppi','live','<div class="effects">'+p.groups.map(v=>button('group-edit',icon(groupIcon(s,v.id),15)+' '+e(v.name),{value:v.id,className:'chip'+(g?.id===v.id?' active':'')})).join('')+
    '</div>'+row(action('group-new','Nuovo gruppo'))+(g?.automatic?
    '<p class="empty">Gruppo automatico · '+g.members.length+(g.members.length===1?' faro':' fari')+'</p><ul class="automatic-members">'+
    fnames(s).filter(([id])=>g.members.includes(id)).map(([,name])=>'<li>'+e(name)+'</li>').join('')+'</ul>':
    g?field('Nome',input('group.name',g.name))+
    '<div class="field"><span>Icona</span><div class="group-icons" role="group" aria-label="Icona del gruppo">'+
    groupIcons.map(([key,label])=>'<button type="button" class="icon-btn" data-act="group-icon" data-value="'+key+'" aria-pressed="'+((g.icon||groupIcon(s,g.id))===key)+'" title="'+label+'" aria-label="'+label+'">'+icon(key,18)+'</button>').join('')+'</div></div>'+
    '<fieldset class="group-fixtures"><legend>Fari <span id="group-member-count">'+g.members.length+' selezionati</span></legend>'+
    '<div>'+fnames(s).map(([id,name])=>toggle('group-member.'+id,g.members.includes(id),e(name))).join('')+'</div></fieldset>'+
    row(primary('group-save','Salva gruppo')+
    button('group-remove','Rimuovi gruppo',{className:'danger',disabled:!p.groups.some(v=>v.id===g.id)})):''))
  const switcher='<div class="patch-views" role="group" aria-label="Vista patch">'+
    [['list','Lista','menu'],['dmx','DMX','grid']].map(([value,label,ico])=>'<button type="button" data-act="patch-display" data-value="'+value+
      '" aria-pressed="'+(value===(dmx?'dmx':'list'))+'">'+icon(ico,16)+label+'</button>').join('')+'</div>'
  return title('Patch','Fari, gruppi e indirizzamento',switcher+primary('batch-open',icon('plus',17)+' Aggiungi fari'))+
    batchPatchView(s)+(dmx?dmxPatchView(s):'')+
    '<div class="detail-grid'+(dmx?' patch-dmx-detail':'')+'">'+
    (dmx?'':'<div>'+panel('Fari','patch',table)+panel('Universi','sim',occupancy||'<p class="empty">Nessun universo occupato.</p>')+'</div>')+
    '<div id="patch-editor">'+editor+groups+'</div></div>'
}
export function fixtureView(s) {
  const f=s.fixtureDraft
  const mode=f?.modes.find(m=>m.id===s.modeDraft)??f?.modes[0]
  const current=s.config.fixtures.some(pr=>pr.id===f?.id)
  const usedLive=current&&s.status?.net.mode==='live'&&getProject(s).patch.some(x=>x.profile===f.id)
  const list='<div class="list">'+[...s.config.fixtures].sort((a,b)=>Number(a.demo)-Number(b.demo)).map(pr=>button('fixture-edit',
    '<span class="fixture-list-entry">'+fixtureThumb(pr)+'<span><strong>'+e(pr.model)+'</strong><small>'+
    e(pr.manufacturer)+' · '+e(pr.category)+'</small></span></span><i class="tag">'+(pr.demo?'DA VERIFICARE':'REALE')+'</i>',
    {value:pr.id,className:'list-item'+(f?.id===pr.id?' active':'')})).join('')+'</div>'
  const table=mode?'<div class="table-wrap"><table><thead><tr><th>Slot</th><th>Nome</th><th>Capacità</th><th>Min</th><th>Max</th><th>Riposo</th><th></th></tr></thead><tbody>'+
    mode.channels.map((c,i)=>'<tr><td>'+num('ch.'+i+'.index',c.index,1,512)+'</td><td>'+input('ch.'+i+'.name',c.name)+'</td><td>'+
      select('ch.'+i+'.kind',c.kind,capNames)+'</td><td>'+num('ch.'+i+'.min',c.min,0,255)+'</td><td>'+num('ch.'+i+'.max',c.max,0,255)+
      '</td><td>'+num('ch.'+i+'.initial',c.initial,0,255)+'</td><td>'+button('ch-remove','×',{value:i,title:'Rimuovi canale'})+'</td></tr>').join('')+'</tbody></table></div>':''
  const editor=f?panel('Profilo fixture','fixture','<div class="fixture-editor-icon">'+fixtureThumb(f)+
    '<div>'+field('Icona PNG','<input id="fixture-icon" type="file" accept="image/png,.png">')+
    (f.icon?button('fixture-icon-remove','Rimuovi icona',{className:'ghost'}):'')+'</div></div>'+
    '<div class="three">'+field('Produttore',input('fixture.manufacturer',f.manufacturer))+
    field('Modello',input('fixture.model',f.model))+field('Categoria',input('fixture.category',f.category))+'</div>'+
    toggle('fixture.demo',f.demo,'Profilo demo o da verificare')+
    (mode?'<div class="three">'+field('Modalità',select('mode-select',mode.id,f.modes.map(m=>[m.id,m.name])))+
    field('Nome modalità',input('mode.name',mode.name))+field('Numero slot',num('mode.footprint',mode.footprint,1,512))+'</div>':'')+
    row(action('mode-add','Nuova modalità')+button('mode-remove','Rimuovi modalità',{disabled:f.modes.length<2})+
    action('ch-add','Aggiungi canale'))+table+
    '<details><summary>JSON e range dei canali</summary><textarea id="fixture-json" rows="12" spellcheck="false">'+e(JSON.stringify(f,null,2))+
    '</textarea>'+row(action('fixture-apply-json','Applica JSON alla bozza')+action('fixture-refresh-json','Aggiorna JSON dalla bozza'))+'</details>'+
    (usedLive?'<p class="live-lock-note" role="note"><span>Art-Net acceso: questo profilo è usato nel patch e si salva ad Art-Net spento. Puoi duplicarlo o esportarlo.</span>'+
      '<button type="button" class="ghost" data-act="artnet-toggle">Spegni Art-Net</button></p>':'')+
    row(button('fixture-save','Salva profilo',{className:'primary',disabled:usedLive})+action('fixture-duplicate','Duplica')+action('fixture-export','Esporta JSON')+
      button('fixture-remove','Rimuovi',{className:'danger',disabled:!current}))) : '<p class="empty">Seleziona un profilo o creane uno.</p>'
  return title('Fixture','Libreria globale e capacità DMX',primary('fixture-new',icon('plus',17)+' Profilo'))+
    '<div class="detail-grid reverse"><div>'+panel('Libreria','fixture',list)+panel('Importazione','presets',
    field('Formato',select('import-format',s.importFormat??'native',[['native','JSON nativo'],['ofl','Open Fixture Library']]))+
    '<input aria-label="File fixture" id="fixture-file" type="file" accept=".json,application/json">'+
    '<p class="empty">Sunlite SSL / SSL2 · importatore da verificare con i file reali.</p>')+'</div><div>'+editor+'</div></div>'
}
export function stageView(s) {
  const p=getProject(s)
  s.stage??=structuredClone(p.patch.map(({id,x,y,angle})=>({id,x,y,angle})))
  const selected=s.stage.find(f=>f.id===s.stageSelected)
  const names=new Map(fnames(s))
  const fixtureTools=field('Selezione',select('stage-select',s.stageSelected??'',[['','Scegli faro'],...names]))+
    (selected?slider('stage-angle',selected.angle,'Rotazione',-180,180,1,v=>v+'°')+action('stage-identify','Identifica'):'')
  const layoutTools=field('Layout salvato',select('layout-select',s.stageLayout??'',[['','Scegli layout'],...p.layouts.map(l=>[l.id,l.name])]))+
    field('Nome nuovo layout',input('stage-layout-name',s.stageLayoutName??'','text','id="layout-name" maxlength="96"'))+
    action('layout-save','Salva versione')
  return title('Stage','Disposizione fisica ed effetti spaziali',primary('stage-save','Salva posizioni'))+
    '<div class="stage-tools">'+panel('Faro','fixture','<div class="stage-fields">'+fixtureTools+'</div>')+
    panel('Layout','stage','<div class="stage-fields">'+layoutTools+'</div>')+'</div>'+
    stageBoard(s.stage,names,s.stageSelected,'stage-select',true)
}
export function smartView(s) {
  const p=getProject(s), v=s.status?.smart??p.smart
  return title('Smart Show','Variazioni quantizzate sul clock musicale',primary('smart-save','Salva impostazioni'))+
    '<div class="detail-grid"><div>'+panel('Dinamica','smart',toggle('smart.enabled',v.enabled,'Smart Show attivo')+
      field('Profilo',select('smart.profile',v.profile,['Ambient','Lounge','Warm Up','House','Techno','Commercial','Peak Time']))+
      slider('smart.energy',v.energy,'Energia')+slider('smart.movement',v.movement,'Movimento')+slider('smart.color',v.color,'Variazione colore')+
      slider('smart.dimmer',v.dimmer,'Dimmer')+slider('smart.complexity',v.complexity,'Complessità')+
      field('Variazione ogni',select('smart.bars',v.bars,[[4,'4 battute'],[8,'8 battute'],[16,'16 battute'],[32,'32 battute']])))+'</div><div>'+
      panel('Vincoli','target',field('Zone consentite',multi('smart.zones',v.zones,p.zones.map(z=>[z,zoneLabel(z)])))+
      field('Componenti bloccate',multi('smart.locks',v.locks,[['move','Movimento'],['color','Colore'],['dim','Dimmer'],['zone','Zona']]))+
      field('Effetti esclusi',multi('smart.excluded',v.excluded,['Circle','Figure Eight','Lissajous','Fan','Wave','Horizontal Sweep','Static','Solid',
      'Alternating','Color Wave','Fade','Beat Pulse','Chase','Pulse'].map(f=>[f,effectLabel(f)])))+
      field('Palette',select('smart-palette','',[['','Usa una palette salvata'],...p.palettes.map(v=>[v.id,v.name])]))+
      '<div class="swatches">'+v.palette.map((color,i)=>'<label class="swatch" style="--swatch:'+color+'"><input aria-label="Colore '+(i+1)+
      '" data-field="smart.palette.'+i+'" type="color" value="'+color+'"></label>').join('')+'</div>')+'</div></div>'
}
export function presetView(s) {
  const p=getProject(s), draft=s.presetDraft??{name:'',fade:700,keys:['move','color','dim','optics']}
  return title('Preset e palette','Salva e richiama componenti indipendenti dello show')+
    '<div class="detail-grid"><div>'+panel('Preset','presets','<div class="list">'+(p.presets.length?p.presets.map(v=>
    '<div class="list-item"><span><strong>'+e(v.name)+'</strong><small>'+(v.automatic?'Predefinito · ':'')+v.fade+' ms · '+e(v.keys.join(', '))+'</small></span>'+row(
    button('recall','Richiama',{value:v.id,className:'action',disabled:Boolean(v.group&&v.group!=='all'&&!p.groups.some(g=>g.id===v.group))})+
    (v.automatic?'':action('preset-edit','Modifica',v.id)+button('preset-remove','×',{value:v.id,className:'danger',title:'Rimuovi preset'})))+'</div>').join(''):
    '<p class="empty">Nessun preset salvato.</p>')+'</div>')+
    panel('Palette','palette','<div class="list">'+p.palettes.map(v=>'<div class="list-item"><strong>'+e(v.name)+'</strong><span class="row">'+
    v.colors.map(c=>'<i class="mini-swatch" style="background:'+c+'"></i>').join('')+button('palette-remove',icon('trash',16),{value:v.id,className:'ghost palette-remove',title:'Rimuovi palette'})+'</span></div>').join('')+
    '</div>'+field('Nome della palette','<input id="palette-name" maxlength="96">')+action('palette-save','Salva colori correnti'))+'</div><div>'+
    panel('Nuovo preset','plus',field('Nome',input('preset.name',draft.name))+
    field('Transizione (ms)',num('preset.fade',draft.fade,0,15000,50))+
    field('Componenti',multi('preset.keys',draft.keys,[['move','Movimento'],['color','Colore'],['dim','Dimmer'],['optics','Ottiche']]))+
    row(primary('preset-save','Salva controlli live')+action('preset-reset','Nuovo')))+'</div></div>'
}
export function settingsView(s) {
  const p=getProject(s), v=s.settingsDraft??p.settings
  const section=s.settingsSection??'network'
  const sections=[['network','Rete DMX','network'],['pioneer','Pioneer','deck'],['music','Clock','clock'],['show','Show e backup','shows'],
    ['security','Sicurezza','shield'],['devices','Dispositivi','tablet'],['updates',s.updates?.state==='available'?'Aggiornamenti · '+s.updates.release.tag:'Aggiornamenti','download'],['developer','Sviluppatore','activity']]
  let content
  if(section==='network'){
    content=panel('Art-Net','link',liveLock(s.status?.net.mode==='live','<div class="two">'+field('IP destinazione',input('settings.ip',v.ip))+
      field('Refresh (Hz)',num('settings.rate',v.rate,10,44))+
      toggle('settings.broadcast',v.broadcast,'Broadcast legacy')+toggle('settings.manualUnicast',v.manualUnicast??false,'Unicast manuale senza discovery')+'</div>',
      'la destinazione Art-Net')+
      '<div class="two">'+field('Broadcast discovery',input('settings.discovery',v.discovery))+'</div>'+
      row(action('artnet-discover','Cerca nodi Art-Net'))+
      '<p class="empty" id="discovery-status" role="status"></p><div id="net-detail"></div>')
  }else if(section==='pioneer'){
    content=pioneerSettings(s)
  }else if(section==='music'){
    content=clockSettings(s)
  }else if(section==='show'){
    content=panel('Impianto attivo','shows',field('Show attivo',select('location-select',s.config.active,Object.entries(s.config.projects).map(([id,p])=>[id,p.name])))+
      field('Nome location','<input id="location-name" maxlength="96" value="'+e(p.name)+'">')+
      row(action('location-rename','Rinomina')+action('location-clone','Duplica location')))+
      panel('Backup','presets',row(action('backup','Esporta backup'))+
        field('Ripristino JSON','<input id="backup-file" type="file" accept=".json,application/json">'))
  }else if(section==='updates'){
    content=updateSettings(s.updates)
  }else if(section==='devices'){
    content=devicesSettings()
  }else if(section==='developer'){
    content=developerSettings(s)
  }else{
    content=panel('Sicurezza delle uscite','power',toggle('settings.smokeLimitsEnabled',v.smokeLimitsEnabled!==false,'Limiti fumo')+
      '<p class="empty">Durata massima e pausa tra due erogazioni. Il comando resta a pressione.</p>'+
      '<fieldset id="smoke-limit-values" class="smoke-limit-values" aria-label="Tempi del fumo"'+(v.smokeLimitsEnabled===false?' disabled':'')+'>'+
      field('Durata massima fumo (ms)',num('settings.smokeMax',v.smokeMax,250,5000,50))+
      field('Pausa minima tra erogazioni (ms)',num('settings.smokeCooldown',v.smokeCooldown,1000,60000,100))+'</fieldset>'+
      field('Durata massima con limiti disattivati (ms)',num('settings.smokeUnlimitedMax',v.smokeUnlimitedMax??20000,5000,120000,1000))+
      '<p class="empty">Vale anche con i limiti spenti: dopo questo tempo il fumo si ferma. Rilascia e ripremi per ripartire.</p>'+
      slider('settings.strobeMax',v.strobeMax,'Limite strobe',.01,.5,.01))+
    panel('Password di accesso','link','<p class="empty" id="password-state" role="status">'+
      (s.passwordConfigured?'Password attiva · chiave di recupero disponibile':'Accesso con chiave del server')+
      '</p><form id="password-form">'+
      field('Password attuale o chiave del server','<input type="password" name="current" autocomplete="current-password" required>')+
      field('Nuova password','<input type="password" name="password" autocomplete="new-password" minlength="12" maxlength="128" required>')+
      field('Ripeti la nuova password','<input type="password" name="confirm" autocomplete="new-password" minlength="12" maxlength="128" required>')+
      '<p class="empty">Da 12 a 128 caratteri. Usa la chiave del server se dimentichi la password.</p>'+
      '<div class="row wrap"><button type="submit" class="primary">Salva password</button>'+
      action('logout','Esci')+'</div></form>')
  }
  return title('Impostazioni','',['updates','pioneer','devices','developer'].includes(section)?'':primary('settings-save','Salva impostazioni'))+
    '<div class="settings-shell"><div class="settings-tabs" role="group" aria-label="Sezioni impostazioni">'+sections.map(([key,label,mark])=>
      '<button type="button" data-act="settings-section" data-value="'+key+'" aria-pressed="'+(key===section)+'">'+
      icon(mark,18)+' '+label+'</button>').join('')+'</div><div class="settings-grid">'+content+'</div></div>'
}
export function simulatorView(s) {
  const p=getProject(s), universes=sortedUnique(p.patch.map(f=>f.universe))
  const f=p.patch.find(f=>f.id===s.rawFixture)??p.patch[0], mode=f?getMode(s,f):null
  return title('Monitor DMX','Frame in uscita, posizioni Pan/Tilt e diagnostica')+
    '<div class="detail-grid"><div>'+panel('Universo DMX','sim',field('Universo',select('sim-universe',s.universe,universes))+
      '<div class="dmx-grid">'+Array.from({length:512},(_,i)=>'<div><small>'+String(i+1).padStart(3,'0')+
        '</small><strong data-slot="'+i+'">0</strong></div>').join('')+'</div>')+
    panel('Stato del rig','fixture','<div class="table-wrap"><table><thead><tr><th>Faro</th><th>Livello</th><th>Pan/Tilt</th><th>Effetti</th></tr></thead><tbody>'+
      p.patch.map(f=>'<tr data-sim="'+e(f.id)+'"><td>'+e(f.name)+'</td><td data-intensity>–</td><td data-position>–</td><td data-effects>–</td></tr>').join('')+
      '</tbody></table></div>')+'</div><div>'+panel('Diagnostica','link','<div id="diag"><p class="empty">Attesa telemetria…</p></div>')+
    panel('Test canali','settings',(f&&mode?field('Faro',select('raw-fixture',f.id,fnames(s)))+
    (s.status?.net.mode==='live'?'<p class="empty">Il test dei singoli canali è disponibile ad Art-Net spento.</p>':mode.channels.map(c=>
    ['pan','panFine','tilt','tiltFine','shutter','smoke','strobe','movementSpeed','special'].includes(c.kind)?
      '<p class="empty">'+c.index+' · '+e(c.name)+' · controllo asse o funzione protetta</p>':
      slider('raw.'+c.index,s.status?.raw[f.id]?.[c.index]??0,c.index+' · '+e(c.name),0,255,1,v=>v)).join('')+
    row(action('raw-clear','Rilascia override',f.id))):'<p class="empty">Nessun faro.</p>'))+'</div></div>'
}
export function updatePages(s) {
  const t=s.status
  if(!t)return
  const p=getProject(s)
  if(s.page==='stage')for(const el of document.querySelectorAll('[data-stage]')){
    if(!(el instanceof HTMLElement))continue
    const f=t.fixture.find(f=>f.id===el.dataset.stage)
    if(f){el.style.setProperty('--beam',f.color); el.style.setProperty('--intensity',String(f.intensity)); el.classList.toggle('lighting',f.intensity>.005)}
  }
  if(s.page==='simulator'){
    const u=s.universe??sortedUnique(p.patch.map(f=>f.universe))[0]
    const frame=s.dmxFrames?.[u]
    document.querySelectorAll('[data-slot]').forEach((el,i)=>{
      const n=frame?.[i]??0
      el.textContent=String(n);el.parentElement.classList.toggle('sending',n>0)
    })
    for(const el of document.querySelectorAll('[data-sim]')){
      if(!(el instanceof HTMLElement))continue
      const f=t.fixture.find(f=>f.id===el.dataset.sim)
      if(!f)continue
      el.querySelector('[data-intensity]').textContent=f.smoke?'Fumo':pct(f.intensity)
      el.querySelector('[data-position]').textContent=f.position.map(pct).join(' / ')
      el.querySelector('[data-effects]').textContent=[f.move,f.colorFx,f.dim].join(' · ')
    }
    const diag=document.querySelector('#diag')
    if(diag) diag.innerHTML='<dl><dt>Refresh misurato</dt><dd>'+t.hz.toFixed(1)+' Hz</dd><dt>Tick in ritardo</dt><dd>'+t.late+
      '</dd><dt>Frame UDP inviati</dt><dd>'+t.net.sent+'</dd><dt>Errori UDP</dt><dd>'+t.net.errors+'</dd><dt>Nodi rilevati</dt><dd>'+
      t.net.nodes.length+'</dd><dt>BPM / fase</dt><dd>'+t.clock.bpm.toFixed(1)+' / '+t.clock.phase.toFixed(2)+'</dd></dl>'+
      (t.net.lastError?'<p class="empty">'+e(t.net.lastError)+'</p>':'')
  }
  if(s.page==='settings'){
    updateDeveloperSettings(s)
    updatePioneerSettings(s)
    updateDjLinkSettings(s)
    updateClockSettings(s)
    const n=document.querySelector('#net-detail')
    const scan=t.net.discovery, busy=s.discoveryPending||scan?.running===true, live=t.net.mode==='live'
    const trigger=document.querySelector('[data-act=artnet-discover]')
    if(trigger instanceof HTMLButtonElement){
      trigger.disabled=busy||!s.online
      trigger.textContent=busy?'Ricerca in corso…':'Cerca nodi Art-Net'
    }
    const message=document.querySelector('#discovery-status')
    const text=scan?.running?'Ricerca su '+scan.broadcasts.join(', ')+'…':
      busy?'Avvio ricerca…':scan?.nodes.length?'Ricerca completata su '+scan.broadcasts.join(', ')+'.':
      scan?.error || (scan?'Nessuna risposta su '+scan.broadcasts.join(', ')+'.':'')
    if(message && message.textContent!==text)message.textContent=text
    if(!n)return
    const nodes=new Map()
    for(const node of scan?.nodes??t.net.nodes){
      const previous=nodes.get(node.ip)
      nodes.set(node.ip,previous?{...previous,ports:sortedUnique([...previous.ports,...node.ports])}:node)
    }
    const results=nodes.size?'<div class="table-wrap"><table><thead><tr><th>Nodo</th><th>IPv4</th><th>Universi</th><th></th></tr></thead><tbody>'+
      [...nodes.values()].map(node=>'<tr><td>'+e(node.name)+'</td><td>'+e(node.ip)+'</td><td>'+
        e(sortedUnique(node.ports).join(', ')||'—')+'</td><td>'+
        (node.broadcast?button('artnet-node','Usa indirizzo',{value:node.ip,disabled:live,
          title:live?'Spegni Art-Net per scegliere un nodo':'Usa '+node.ip+' come destinazione'}):'')+'</td></tr>').join('')+
      '</tbody></table></div>':''
    if(n instanceof HTMLElement && n.dataset.results!==results){
      n.dataset.results=results
      n.innerHTML=results
    }
  }
}
