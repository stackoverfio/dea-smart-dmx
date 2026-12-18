import {icon,escape as esc} from '/ui.mjs'
import qrcode from './qr.mjs'

const el=id=>document.getElementById(id)
const text=(id,value)=>{el(id).textContent=value}
const roles=['output','discovery','control','pioneer']
const dialog=document.querySelector('dialog')
let state,inventory='',dirty=false,busy=false,sequence=0,displayedUrl='',timer
for(const node of document.querySelectorAll('[data-icon]'))node.insertAdjacentHTML('afterbegin',icon(node.dataset.icon))
const notice=value=>{text('notice',value);el('notice').hidden=!value}
function confirmAction(title,detail,label){
  text('question',title)
  text('detail',detail)
  text('proceed',label)
  dialog.returnValue='cancel'
  dialog.showModal()
  return new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue==='yes'),{once:true}))
}
function updateButtons(){
  if(!state)return
  const {net,profile,route,url}=state
  const locked=net.mode==='live'||net.discovery?.running
  el('save').disabled=!dirty||busy||locked
  el('toggle').disabled=busy||(!url&&(dirty||!profile.control))
  el('scan').disabled=busy||dirty||locked||!profile.discovery
  el('allow').disabled=busy||locked||(!route?.id&&(dirty||!profile.output||state.broadcast))
  el('control').disabled=el('port').disabled=Boolean(url)
  const separate=el('separateDiscovery').checked
  text('artLabel',separate?'Uscita Art-Net':'Art-Net')
  el('discoveryRow').hidden=!separate
  el('discovery').disabled=locked||!separate
  el('output').disabled=el('separateDiscovery').disabled=locked
  if(!separate)el('discovery').value=el('output').value
  text('dirty',dirty?'Modifiche da salvare':'Solo per questo computer')
}
function render(data,elapsed){
  state=data
  const {adapters,profile,net,url,route,devices,pairing}=data
  const live=net.mode==='live'
  const snapshot=JSON.stringify(adapters)
  if(inventory!==snapshot){
    for(const key of roles){
      const select=el(key)
      const current=dirty?select.value:profile[key]
      select.replaceChildren(new Option('Nessuna scheda',''))
      for(const row of adapters.filter(row=>row.id))select.add(new Option(row.name+' · '+row.address,row.id))
      if(current&&!adapters.some(row=>row.id===current))select.add(new Option('Scollegata · '+current.split('@')[1],current))
      select.value=current
    }
    if(!dirty){
      el('port').value=profile.port
      el('separateDiscovery').checked=profile.separateDiscovery
      if(!inventory)el('advanced').open=profile.separateDiscovery
    }
    inventory=snapshot
    el('adapters').innerHTML=adapters.map(row=>'<div class="entry"><b>'+esc(row.name)+' · '+esc(row.status||'IPv4 presente')+' · '+esc(row.type||'IPv4')+
      (row.speed?' · '+esc(row.speed):'')+'</b>'+esc(row.address)+' / '+esc(row.netmask)+' · '+esc(row.mac)+
      (row.model?'<br>'+esc(row.model):'')+(row.guid?'<br><small>'+esc(row.guid)+'</small>':'')+'</div>').join('')||'<p>Nessuna scheda IPv4 collegata.</p>'
  }
  text('version','v'+data.version)
  text('health','Attivo')
  el('health').classList.add('on')
  text('hz',data.hz?data.hz.toFixed(1)+' Hz':'Avvio…')
  text('delay',Math.round(elapsed)+' ms')
  text('mode',live?'Art-Net'+(data.blackout?' · Blackout':''):'Simulazione')
  el('mode').classList.toggle('on',live)
  text('target',data.ip+(data.broadcast?' · Broadcast':' · Unicast'))
  text('allow',route?.id?'Revoca autorizzazione':'Autorizza uscita')
  text('route',net.warning||route?.error||(live?'Spegni Art-Net dalla Live per cambiare scheda.':route?.id?
    'Scheda autorizzata. Attiva Art-Net dalla Live locale.':data.broadcast?'Seleziona un nodo unicast nelle Impostazioni della Live.':
    'L’autorizzazione vale fino allo spegnimento dell’uscita o al riavvio. Il nodo si imposta dalla Live.'))
  const scan=net.discovery
  text('nodes',scan?.running?'Ricerca in corso…':scan?.error||scan?.nodes.map(n=>n.name+' · '+n.ip).join(' / ')||(scan?'Nessuna risposta all’ultima ricerca.':''))
  text('lan',url?'Attivo':'Disattivato')
  el('lan').classList.toggle('on',!!url)
  text('toggle',url?'Disattiva controllo remoto':'Abilita controllo remoto')
  text('remote',data.error||(url?'Usa la stessa rete del controller. HTTP non cifrato.':'Scegli una scheda e salva la rete per collegare un dispositivo. Il QR contiene solo l’indirizzo.'))
  el('access').hidden=!url
  if(url!==displayedUrl){
    displayedUrl=url
    text('url',url)
    if(url){
      const qr=qrcode(0,'M')
      qr.addData(url)
      qr.make()
      el('qr').src=qr.createDataURL(6,24)
    }else el('qr').removeAttribute('src')
  }
  text('code',pairing?pairing.code+' · '+pairing.seconds+' s':'')
  text('pair',pairing?'Nuovo codice':'Genera codice')
  const peers=devices.filter(d=>!d.current)
  text('count',peers.filter(d=>d.connections).length+' online')
  const list=peers.map(d=>'<div class="entry row"><div><b>'+esc(d.name||d.agent)+'</b>'+esc(d.ip)+' · '+
    (d.connections?'Connesso'+(d.latency!=null?' · '+d.latency+' ms':''):'Sessione salvata')+'</div><button data-revoke="'+esc(d.id)+'">Disconnetti</button></div>').join('')||
    '<p>Nessuna sessione remota.</p>'
  if(el('devices').innerHTML!==list)el('devices').innerHTML=list
  const node=net.nodes.find(n=>n.ip===data.ip)
  text('stats','Obiettivo '+data.rate+' Hz · Ritardi '+data.late+' · Frame inviati '+net.sent+' · Errori UDP '+net.errors+
    (node?' · Risposta da '+node.name:live?' · Nessuna risposta recente dal nodo':''))
  updateButtons()
}
async function refresh(change){
  const n=++sequence
  clearTimeout(timer)
  const start=performance.now()
  try{
    const response=await fetch('state',{cache:'no-store',signal:AbortSignal.timeout(6000),
      ...(change?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(change)}:{})})
    const data=await response.json()
    if(n!==sequence)return
    if(!response.ok)throw new Error(data.error||'Accesso non disponibile.')
    if(change?.action==='save'){dirty=false;inventory=''}
    render(data,performance.now()-start)
    if(change)notice(change.action==='save'?'Profilo di rete salvato.':'')
  }catch(error){
    if(n!==sequence)return
    notice(error.message)
    if(!change){
      text('health','Non disponibile')
      el('health').classList.remove('on')
      el('access').hidden=true
    }
  }finally{
    if(n===sequence&&!document.hidden)timer=setTimeout(()=>refresh(),2500)
  }
}
async function change(input){
  if(busy)return
  busy=true
  updateButtons()
  try{await refresh(input)}finally{busy=false;updateButtons()}
}
el('profile').oninput=()=>{dirty=true;updateButtons()}
el('profile').onsubmit=event=>{
  event.preventDefault()
  const profile=Object.fromEntries(roles.map(key=>[key,el(key).value]))
  change({action:'save',...profile,separateDiscovery:el('separateDiscovery').checked,port:Number(el('port').value)})
}
el('refresh').onclick=()=>change({action:'refresh'})
el('toggle').onclick=async()=>{
  if(state.url)return change({action:'disable'})
  const card=state.adapters.find(a=>a.id===state.profile.control)
  if(!card)return notice('Scheda di controllo scollegata.')
  if(await confirmAction('Abilitare il controllo remoto?',card.name+' · '+card.address+':'+state.profile.port+
    '. Usa solo una LAN fidata. Il traffico HTTP non è cifrato. Le sessioni salvate possono riconnettersi.','Abilita'))change({action:'enable'})
}
el('pair').onclick=()=>change({action:'pair'})
async function configure(action){
  if(action==='allow'&&state.route?.id)return change({action:'deny'})
  const scan=action==='scan'
  const card=state.adapters.find(a=>a.id===state.profile[scan?'discovery':'output'])
  if(!card)return notice('Scheda scollegata.')
  const target=state.ip
  if(await confirmAction(scan?'Cercare nodi Art-Net?':'Autorizzare la scheda?',card.name+' · '+card.address+
    (scan?' invierà ArtPoll a '+card.broadcast+'. Nessun frame DMX.':' verso '+target+'. Per trasmettere dovrai confermare anche dalla Live.'),scan?'Invia ArtPoll':'Autorizza'))
    change({action,id:card.id,netmask:card.netmask,target})
}
el('scan').onclick=()=>configure('scan')
el('allow').onclick=()=>configure('allow')
el('devices').onclick=async event=>{
  const id=event.target.dataset.revoke
  if(!id||!await confirmAction('Disconnettere il dispositivo?','Per rientrare servirà un nuovo accesso.','Disconnetti'))return
  try{
    const response=await fetch('/api/devices/'+id,{method:'DELETE'})
    if(!response.ok)throw new Error('Disconnessione non riuscita')
    await refresh()
  }catch(error){notice(error.message)}
}
document.addEventListener('visibilitychange',()=>{
  clearTimeout(timer)
  if(!document.hidden&&!busy)refresh()
})
for(const id of ['toggle','scan','allow','save'])el(id).disabled=true
refresh()
