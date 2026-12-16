import { button, escape, panel } from './ui.mjs'

export function updateSettings(){
  return panel('Aggiornamenti Raspberry Pi','power','<div id="update-status"></div>')
}

export function renderUpdateStatus(s){
  const node=document.querySelector('#update-status')
  if(!(node instanceof HTMLElement))return
  const update=s.updates, release=update?.release
  const pending=update?.job?.state==='pending'
  const armed=s.status?.net.mode==='live'||Boolean(s.status?.wizardTest)
  const states={offline:'Collega una LAN con DHCP e Internet alla porta Ethernet del Pi.',
    unsupported:'Gli aggiornamenti dall’app sono disponibili sul Raspberry Pi installato con lo script.',
    current:'Stai usando l’ultima release.',checking:'Verifica su GitHub in corso…',
    available:'È disponibile la release '+(release?.tag??''),error:update?.error}
  const status=pending?'Aggiornamento '+update.job.tag+' in corso.':
    update?.job?.state==='failed'?'Aggiornamento '+update.job.tag+' fallito. '+(update.job.error??''):
    update?.job?.state==='installed'&&update.job.tag==='v'+update.installed&&!release?'Aggiornamento '+update.job.tag+' completato.':
    states[update?.state]??'Attesa dello stato del Raspberry Pi…'
  const html='<p role="status">'+escape(status)+'</p>'+
    (update?'<p class="empty">Versione installata · '+escape(update.installed)+'</p>':'')+
    (release?'<h3>'+escape(release.title)+'</h3>'+
      '<pre class="update-changelog">'+escape(release.changelog||'Changelog assente.')+'</pre>'+
      '<p><a href="'+escape(release.page)+'" target="_blank" rel="noopener noreferrer">Apri la release su GitHub</a></p>'+
      button('install-update','Installa aggiornamento',{className:'primary',disabled:pending||armed||!s.online})+
      (armed?'<p class="empty">Spegni Art-Net e chiudi la prova del wizard prima di installare.</p>':''):'')
  if(node.dataset.content!==html){node.dataset.content=html;node.innerHTML=html}
}
