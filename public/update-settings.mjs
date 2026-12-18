import { button, escape, field, panel } from './ui.mjs'

const mb=bytes=>(bytes/1048576).toFixed(bytes<1048576?2:1)+' MB'

// Sezione per installare un pacchetto scelto dal PC o dall'iPad, senza SSH.
function uploadSection(s,update,pending,armed){
  if(!update||update.state==='unsupported')return ''
  const progress=s.updateProgress, upload=update.upload
  const busy=Boolean(progress)||update.receiving
  const intro='<h3>Aggiorna da file</h3><p class="empty">Scegli Installa-Smart-DMX-Raspberry.sh dalla release. '+
    'Seleziona insieme anche il file .sha256 per verificare l’integrità del download.</p>'
  if(progress){
    const ratio=progress.total?Math.round(progress.loaded/progress.total*100):0
    return intro+'<p role="status">'+(ratio<100?'Caricamento '+ratio+'% · '+mb(progress.loaded)+' di '+mb(progress.total):
      'Verifica del pacchetto sul Raspberry…')+'</p><progress max="100" value="'+ratio+'"></progress>'
  }
  if(upload){
    return intro+'<p role="status">Pacchetto pronto · versione '+escape(upload.version)+' · '+mb(upload.size)+'</p>'+
      '<p class="empty">'+(upload.verified?'SHA-256 confermato dal file .sha256.':'SHA-256 non confrontato: nessun file .sha256 scelto.')+
      ' Impronta '+escape(upload.sha256.slice(0,12))+'…'+escape(upload.sha256.slice(-8))+'</p>'+
      (upload.prerelease?'<p class="empty">Versione beta: non ancora collaudata dal vivo.</p>':'')+
      (upload.version===update.installed?'<p class="empty">È la stessa versione già installata: verrà reinstallata.</p>':'')+
      button('install-upload','Installa '+escape(upload.tag),{className:'primary',disabled:pending||armed||!s.online})+' '+
      button('discard-upload','Annulla',{disabled:pending})+
      (armed?'<p class="empty">Spegni Art-Net e chiudi la prova del wizard prima di installare.</p>':'')
  }
  return intro+(armed?'<p class="empty">Spegni Art-Net e chiudi la prova del wizard prima di caricare un aggiornamento.</p>':
    field('Pacchetto di aggiornamento','<input id="update-file" type="file" multiple'+(pending||busy||!s.online?' disabled':'')+'>'))
}

// Altre versioni del canale, anche precedenti. La più recente resta quella suggerita, in cima.
function versionsSection(s,update,pending,armed){
  const list=update?.releases??[]
  if(!list.length)return ''
  const suggested=update.release?.tag
  const date=value=>value?new Date(value).toLocaleDateString('it-IT',{day:'numeric',month:'short',year:'numeric'}):''
  return '<details class="update-versions"><summary>Installa un’altra versione</summary>'+
    '<p class="empty">Le versioni precedenti servono per tornare indietro se una release dà problemi. Prima di installare il Pi salva il database; '+
    'se la versione scelta non si avvia, l’installazione torna da sola a quella attuale.</p><ul>'+
    list.map(item=>'<li'+(item.tag===suggested?' class="suggested"':'')+'><div><strong>'+escape(item.tag)+'</strong>'+
      (item.tag===suggested?'<span class="update-badge new">Consigliata</span>':'')+
      (item.prerelease?'<span class="update-badge">Beta</span>':'')+
      (item.older?'<span class="update-badge old">Precedente</span>':'')+
      '<small>'+escape(date(item.publishedAt))+'</small></div>'+
      button('install-version',item.older?'Torna a questa':'Installa',{value:item.tag,className:item.tag===suggested?'primary':'ghost',
        disabled:pending||armed||!s.online})+'</li>').join('')+'</ul></details>'
}

export function updateSettings(update=undefined){
  const platform=update?.platform==='windows'?'Windows':update?.platform==='debian'?'Debian':'Raspberry Pi'
  return panel('Aggiornamenti '+platform,'power','<div id="update-status"></div>')
}

// Stabile: solo versioni collaudate. Beta: anche le pre-release pubblicate su GitHub.
function channelSection(update,pending){
  if(!update||update.state==='unsupported')return ''
  const beta=update.channel==='beta'
  const option=(value,label)=>'<option value="'+value+'"'+(update.channel===value?' selected':'')+'>'+label+'</option>'
  return field('Canale aggiornamenti','<select id="update-channel"'+(pending?' disabled':'')+'>'+
      option('stable','Stabile (consigliato)')+option('beta','Beta')+'</select>')+
    '<p class="empty">'+(beta?'Ricevi anche le versioni beta, non ancora collaudate dal vivo. Non usarle durante uno spettacolo importante.':
      'Ricevi solo le versioni stabili, già collaudate dal vivo.')+
    (!beta&&update.prerelease?' Stai usando una beta: riceverai la prossima versione stabile, senza tornare indietro.':'')+'</p>'
}

export function renderUpdateStatus(s){
  const node=document.querySelector('#update-status')
  if(!(node instanceof HTMLElement))return
  const update=s.updates, release=update?.release
  const pending=update?.job?.state==='pending'
  const armed=s.status?.net.mode==='live'||Boolean(s.status?.wizardTest)
  const states={offline:'Per scaricare da GitHub collega una LAN con DHCP e Internet alla porta Ethernet del Pi, oppure carica il file qui sotto.',
    unsupported:'Gli aggiornamenti dall’app sono disponibili sul Raspberry Pi installato con lo script.',
    current:update?.platform?'Nessun aggiornamento firmato disponibile per questo canale.':'Stai usando l’ultima release.',checking:'Verifica su GitHub in corso…',
    available:'È disponibile '+(release?.prerelease?'la beta ':'la release ')+(release?.tag??''),error:update?.error}
  const status=pending?'Aggiornamento '+update.job.tag+' in corso.':
    update?.job?.state==='failed'?'Aggiornamento '+update.job.tag+' fallito. '+(update.job.error??''):
    update?.job?.state==='installed'&&update.job.tag==='v'+update.installed&&!release?'Aggiornamento '+update.job.tag+' completato.':
    states[update?.state]??'Attesa dello stato del Raspberry Pi…'
  if(update?.platform){
    const remote=update.platform==='windows'&&s.desktop!=='local'
    const html='<p role="status">'+escape(status)+'</p><p>Versione installata · '+escape(update.installed)+'</p>'+
      (remote?'<p>Gestisci gli aggiornamenti dalla console locale di Windows.</p>':
      channelSection(update,pending||update.state==='checking')+
      button('check-pc-update','Controlla ora',{disabled:pending||!s.online||update.state==='checking'})+
      (update.checkedAt?'<p class="empty">Ultima verifica · '+escape(new Date(update.checkedAt).toLocaleString('it-IT'))+'</p>':'')+
      (release?'<h3>'+escape(release.title)+'</h3><pre class="update-changelog">'+escape(release.changelog)+'</pre>'+
        button('install-update','Installa aggiornamento · '+mb(release.size),{className:'primary',disabled:pending||armed||!s.online})+
        (armed?'<p>Spegni Art-Net e chiudi la prova del wizard.</p>':''):'')+
      '<p class="empty">Prima dell’installazione vengono verificati firma e SHA-256 e salvata una copia del database.</p>')
    if(node.dataset.content!==html){node.dataset.content=html;node.innerHTML=html}
    return
  }
  // Senza Internet resta comunque possibile aggiornare caricando il file.
  const html='<p role="status">'+escape(status)+'</p>'+
    (update?'<p class="empty">Versione installata · '+escape(update.installed)+(update.prerelease?' (beta)':'')+'</p>':'')+
    channelSection(update,pending)+
    (release?'<h3>'+escape(release.title)+'</h3>'+
      '<pre class="update-changelog">'+escape(release.changelog||'Changelog assente.')+'</pre>'+
      '<p><a href="'+escape(release.page)+'" target="_blank" rel="noopener noreferrer">Apri la release su GitHub</a></p>'+
      button('install-update','Installa aggiornamento',{className:'primary',disabled:pending||armed||!s.online})+
      (armed?'<p class="empty">Spegni Art-Net e chiudi la prova del wizard prima di installare.</p>':''):'')+
    versionsSection(s,update,pending,armed)+
    uploadSection(s,update,pending,armed)
  if(node.dataset.content!==html){node.dataset.content=html;node.innerHTML=html}
}

// Separa installer e file .sha256 scelti insieme e restituisce l'impronta attesa, se presente.
export async function pickInstaller(files){
  const list=[...files]
  const checksum=list.find(file=>/\.sha256$/i.test(file.name))
  const installer=list.find(file=>file!==checksum)
  if(!installer||list.length>2)throw new Error('Scegli l’installer .sh e, se vuoi, il suo file .sha256')
  if(!/\.sh$/i.test(installer.name))throw new Error('Scegli il file Installa-Smart-DMX-Raspberry.sh')
  let expected=null
  if(checksum){
    if(checksum.size>4096)throw new Error('File .sha256 non valido')
    expected=(await checksum.text()).match(/\b[a-f0-9]{64}\b/i)?.[0]?.toLowerCase()??null
    if(!expected)throw new Error('Il file .sha256 non contiene un’impronta valida')
  }
  return {installer,expected}
}

// Invia il file con avanzamento: fetch non espone il progresso del caricamento.
export function uploadInstaller(file,expected,onProgress){
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest()
    xhr.open('PUT','/api/updates/package')
    xhr.timeout=180000
    xhr.setRequestHeader('Content-Type','application/octet-stream')
    xhr.setRequestHeader('X-Installer-Name',encodeURIComponent(file.name))
    if(expected)xhr.setRequestHeader('X-Installer-Sha256',expected)
    xhr.upload.onprogress=event=>onProgress(event.loaded,event.lengthComputable?event.total:file.size)
    xhr.onload=()=>{
      let json={}
      try{json=JSON.parse(xhr.responseText)}catch{}
      if(xhr.status>=200&&xhr.status<300)resolve(json)
      else reject(new Error(json.error??'Errore del server ('+xhr.status+')'))
    }
    xhr.onerror=()=>reject(new Error('Controller non raggiungibile'))
    xhr.ontimeout=()=>reject(new Error('Il caricamento non è terminato in tempo'))
    xhr.send(file)
  })
}
