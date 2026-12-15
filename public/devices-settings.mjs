import { button, escape, panel } from './ui.mjs'

export function devicesSettings(){
  return panel('Dispositivi collegati','link','<div id="devices-status"><p class="empty">Caricamento dei dispositivi…</p></div>')
}

function ago(time,now=Date.now()){
  const minutes=Math.max(0,Math.round((now-time)/60000))
  if(minutes<1)return 'adesso'
  if(minutes<60)return minutes+' min fa'
  const hours=Math.round(minutes/60)
  if(hours<48)return hours+' h fa'
  return Math.round(hours/24)+' giorni fa'
}

export function renderDevices(s){
  const node=document.querySelector('#devices-status')
  if(!(node instanceof HTMLElement))return
  const data=s.devices
  if(!data){return}
  const days=data.sessionDayOptions.map(d=>'<option value="'+d+'"'+(d===data.sessionDays?' selected':'')+'>'+
    d+(d===1?' giorno':' giorni')+'</option>').join('')
  const others=data.devices.filter(d=>!d.current).length
  const html='<label class="field"><span>Esci in automatico dopo questo tempo senza uso</span><select id="session-days">'+days+'</select></label>'+
    '<p class="empty">Finché un dispositivo è collegato la sessione non scade, quindi non serve rientrare durante lo show.</p>'+
    '<div class="list">'+data.devices.map(d=>'<div class="list-item device-item"><div>'+
      '<strong>'+escape(d.name||d.agent)+'</strong>'+(d.current?' <span class="chip">questo dispositivo</span>':'')+
      '<p class="empty">'+escape(d.agent)+' · '+escape(d.ip||'IP sconosciuto')+' · '+
      (d.connections?'<span class="device-online">collegato ora</span>':'ultimo uso '+ago(d.lastSeen))+
      (d.password?'':' · accesso con chiave del server')+'</p>'+
      '<input data-device-name="'+escape(d.id)+'" maxlength="48" value="'+escape(d.name)+'" placeholder="Dai un nome, es. iPad consolle" aria-label="Nome del dispositivo"></div>'+
      (d.current?button('logout','Esci',{className:'action'}):button('device-disconnect','Disconnetti',{value:d.id,className:'danger'}))+
      '</div>').join('')+'</div>'+
    (others?'<div class="row wrap">'+button('devices-disconnect-others','Disconnetti tutti gli altri',{className:'danger'})+'</div>':'')
  // Non riscrivere la lista mentre si sta scrivendo un nome.
  if(node.contains(document.activeElement)&&document.activeElement?.matches('input'))return
  if(node.dataset.content!==html){node.dataset.content=html;node.innerHTML=html}
}
