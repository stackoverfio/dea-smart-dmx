import { button, escape, field, fixtureThumb, getProject, icon, input, select } from './ui.mjs'

const searchable=profile=>[profile.manufacturer,profile.model,profile.category,profile.reference??''].join(' ').toLowerCase()
export function filterPatchCatalog(query) {
  const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  let visible=0
  for(const card of document.querySelectorAll('[data-fixture-search]')){
    if(!(card instanceof HTMLElement))continue
    card.hidden=!words.every(word=>card.dataset.fixtureSearch.includes(word))
    if(!card.hidden)visible++
  }
  const empty=document.querySelector('#batch-empty-catalog')
  if(empty instanceof HTMLElement)empty.hidden=visible>0
}
function catalogCard(profile) {
  return '<button type="button" class="fixture-picker-card" data-act="batch-add" data-value="'+escape(profile.id)+
    '" data-fixture-search="'+escape(searchable(profile))+'">'+fixtureThumb(profile)+
    '<span class="fixture-picker-copy"><small>'+escape(profile.manufacturer)+'</small><strong>'+escape(profile.model)+'</strong><small>'+
    escape(profile.category)+' · '+profile.modes.map(m=>m.footprint).join(' / ')+' ch</small></span><i>'+icon('plus',18)+'</i></button>'
}
function queueRow(s,item,i) {
  const profile=s.config.fixtures.find(p=>p.id===item.profile)
  if(!profile)return ''
  const modes=profile.modes.map(m=>[m.id,m.name+' · '+m.footprint+' canali'])
  const mode=profile.modes.length>1?
    field('Modalità DMX',select('batch.mode.'+i,item.mode,[['','Scegli modalità'],...modes],'aria-label="Modalità DMX riga '+(i+1)+'"')):
    '<span class="batch-single-mode">'+escape(modes[0][1])+'</span>'
  return '<div class="batch-row">'+
    '<div class="batch-row-profile">'+fixtureThumb(profile)+'<span><strong>'+escape(profile.model)+'</strong><small>'+
    escape(profile.manufacturer)+'</small></span></div>'+mode+
    field('Quantità',input('batch.count.'+i,item.count??'','number','min="1" max="256" step="1" aria-label="Quantità riga '+(i+1)+'"'))+
    button('batch-remove','×',{value:i,title:'Rimuovi riga '+(i+1)})+'</div>'
}
export function batchPatchView(s) {
  const b=s.patchBatch
  if(!b)return ''
  const project=getProject(s)
  const profiles=[...s.config.fixtures].sort((a,b)=>Number(a.demo)-Number(b.demo)||
    (a.manufacturer+' '+a.model).localeCompare(b.manufacturer+' '+b.model,'it'))
  const placements=b.preview?.placements??[]
  const blocked=s.status?.net.mode==='live'
  const incomplete=!b.items.length||b.items.some(item=>!item.mode||!Number.isInteger(item.count)||item.count<1||item.count>256)
  return '<section class="panel batch-patch" id="batch-patch" aria-label="Aggiungi fari"><header class="panel-head"><h2>'+
    icon('plus')+' Aggiungi fari</h2>'+button('batch-close','Chiudi',{className:'ghost',disabled:b.pending})+'</header>'+
    '<div class="batch-grid"><section class="batch-catalog"><h3>Libreria fixture</h3>'+
    field('Cerca per marca o modello',input('batch.query',b.query,'search','placeholder="Es. BeamZ MHL74"'))+
    '<div class="fixture-picker-grid">'+profiles.map(catalogCard).join('')+'</div>'+
    '<p class="empty" id="batch-empty-catalog" hidden>Nessuna fixture trovata.</p>'+
    '<a class="small-link" href="#fixtures">Gestisci libreria '+icon('right',13)+'</a></section>'+
    '<section class="batch-queue"><div class="batch-queue-head"><div><h3>Fari da patchare</h3><small>'+escape(project.name)+'</small></div>'+
    field('Universo DMX',input('batch.universe',b.universe??'','number','min="0" max="32767" step="1"'))+'</div>'+
    '<p class="empty">Assegnazione automatica al primo blocco di canali liberi.</p>'+
    '<div class="batch-rows">'+(b.items.length?b.items.map((item,i)=>queueRow(s,item,i)).join(''):
      '<p class="empty">Seleziona un modello nella libreria per aggiungerlo alla coda.</p>')+'</div>'+
    (blocked?'<p class="empty">Art-Net acceso: per aggiungere fari spegni Art-Net.</p>':'')+
    (b.error?'<p class="batch-error" role="alert">'+escape(b.error)+'</p>':'')+
    '<div class="row wrap">'+button('batch-preview','Anteprima indirizzi',{className:'action',disabled:incomplete||blocked||b.pending})+
    button('batch-commit',placements.length?'Aggiungi '+placements.length+' '+(placements.length===1?'faro':'fari'):'Conferma aggiunta',
      {className:'primary',disabled:!placements.length||blocked||b.pending})+'</div>'+
    (placements.length?'<div class="table-wrap batch-plan"><table><caption>Indirizzi nell’universo '+b.universe+
      '</caption><thead><tr><th>Apparecchio</th><th>Modalità</th><th>Canali DMX</th></tr></thead><tbody>'+
      placements.map(p=>'<tr><td>'+escape(p.name)+'</td><td>'+escape(p.modeName)+'</td><td>'+p.address+'–'+
        (p.address+p.footprint-1)+'</td></tr>').join('')+'</tbody></table></div>':'')+
    '</section></div></section>'
}
