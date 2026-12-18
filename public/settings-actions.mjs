import { ask } from './dialog.mjs'
// Impostazioni: rete Art-Net, Pioneer e DJ Link, aggiornamenti, Raspberry Pi, location, backup e dispositivi.
// Spostate da app.mjs senza cambi di comportamento: le dipendenze arrivano dal contesto dell'app.
import { $ } from './ui.mjs'
import { api } from './controller-connection.mjs'
import { djLinkDefaults } from './djlink-settings.mjs'
import { renderDevices } from './devices-settings.mjs'
import { renderUpdateStatus } from './update-settings.mjs'
import { updateHostControls } from './host-view.mjs'
import { updatePages } from './pages.mjs'

/** @param {any} ctx */
export function settingsActions(ctx) {
  const {cfgUpdate,clone,command,download,draft,loadDevices,p,projectName,render,renderLogin,s,show,uid}=ctx
  const actions={
    'settings-save':()=>cfgUpdate('Impostazioni salvate',(_,p)=>{
      if(s.settingsDraft)p.settings=clone(s.settingsDraft)
      if(s.musicDraft)p.music=clone(s.musicDraft)
      if(s.djLinkDraft)p.djLink=clone(s.djLinkDraft)
    }),
    'settings-section':section=>{
      s.settingsSection=section
      render()
      $('[data-act=settings-section][aria-pressed=true]')?.focus({preventScroll:true})
      if(section==='devices')void loadDevices()
    },
    'pioneer-section':section=>{
      s.pioneerSection=section
      render()
      $('[data-act=pioneer-section][aria-pressed=true]')?.focus({preventScroll:true})
    },
    'djlink-use-detected':name=>{
      const adapter=s.host?.interfaces.find(info=>info.name===name&&info.eligible)
      if(!adapter)return
      const draft=s.djLinkDraft??=clone(p().djLink??djLinkDefaults)
      draft.interface=adapter.name
      delete draft.interfaceMac
      if(adapter.mac)draft.interfaceMac=adapter.mac
      render()
    },
    'check-pc-update':async()=>{
      s.updates=await api('/api/updates/check','POST',{})
      renderUpdateStatus(s)
    },
    'install-update':async()=>{
      const tag=s.updates?.release?.tag
      const beta=s.updates?.release?.prerelease?' È una beta, non ancora collaudata dal vivo.':''
      const notice=s.updates?.platform==='windows'?'Il motore si fermerà e si aprirà il programma di installazione. Completa la procedura e riapri DEA Smart DMX.':'L’app si riavvierà.'
      if(!tag||!await ask((beta?beta.trim()+' ':'')+notice,{title:'Installare la release '+tag+'?',confirm:'Installa'}))return
      s.updates=await api('/api/updates','POST',{tag})
      renderUpdateStatus(s)
    },
    'install-version':async tag=>{
      const item=s.updates?.releases?.find(release=>release.tag===tag)
      if(!item)return
      const message=item.older?
        'Torni a '+tag+' dalla '+s.updates.installed+'. Il database viene salvato prima dell’installazione. Ciò che hai creato con funzioni nuove '+
        '(per esempio le icone dei gruppi) può non comparire nella versione precedente. Se la versione non si avvia, il Pi torna da solo a quella attuale. L’app si riavvierà.':
        (item.prerelease?'È una beta, non ancora collaudata dal vivo. ':'')+'L’app si riavvierà.'
      if(!await ask(message,{title:(item.older?'Tornare alla versione ':'Installare la versione ')+tag+'?',confirm:item.older?'Torna a '+tag:'Installa',danger:item.older}))return
      s.updates=await api('/api/updates','POST',{tag,older:item.older})
      renderUpdateStatus(s)
    },
    'install-upload':async()=>{
      const upload=s.updates?.upload
      if(!upload||!await ask('L’app si riavvierà; in caso di errore torna alla versione precedente.',{title:'Installare la versione '+upload.version+'?',confirm:'Installa'}))return
      s.updates=await api('/api/updates','POST',{sha256:upload.sha256})
      renderUpdateStatus(s)
    },
    'discard-upload':async()=>{
      s.updates=await api('/api/updates/package','DELETE')
      renderUpdateStatus(s)
    },
    'pi-terminal':async()=>{
      if(!await ask('Lo schermo passa al terminale del Raspberry Pi; l’interfaccia resta aperta e le luci non cambiano. '+
        'Per tornare qui premi Ctrl+Alt+F7 (oppure scrivi smart-dmx-kiosk schermo).',{title:'Andare al terminale?',confirm:'Vai al terminale'}))return
      await api('/api/host/terminal','POST',{})
    },
    'pi-power':async action=>{
      const reboot=action==='reboot'
      const recovery=s.hostControls?.recoveryEnabled?' Con il ripristino attivo le luci possono riaccendersi al prossimo avvio.':''
      if(!await ask(('Art-Net si interromperà.'+recovery).trim(),{title:reboot?'Riavviare il Raspberry Pi?':'Spegnere il Raspberry Pi?',confirm:reboot?'Riavvia':'Spegni',danger:true}))return
      s.piRequest=true
      updateHostControls(s)
      try{
        await api('/api/host/power','POST',{action,confirm:true})
        s.hostPower={action,at:Date.now()}
        show(reboot?'Riavvio richiesto':'Spegnimento richiesto')
      }finally{s.piRequest=false;updateHostControls(s)}
    },
    'pi-recovery':async()=>{
      const enabled=!s.hostControls?.recoveryEnabled
      if(enabled&&!await ask('Dopo un riavvio il Pi potrà riaccendere Art-Net e le luci senza una nuova conferma.',{title:'Attivare il ripristino automatico?',confirm:'Attiva'}))return
      s.hostControls=await api('/api/host/recovery','PUT',{enabled,confirm:enabled})
      updateHostControls(s)
    },
    'pi-recovery-cancel':async()=>{
      await api('/api/host/recovery/cancel','POST')
      show('Ripristino Art-Net annullato')
    },
    'djlink-save':()=>cfgUpdate('Impostazioni Pioneer salvate',(_,p)=>{
      p.djLink=clone(s.djLinkDraft??p.djLink??djLinkDefaults)
      if(!p.djLink.interfaceMac){
        const adapter=s.host?.interfaces.find(info=>info.name===p.djLink.interface&&info.eligible)
        if(adapter?.mac)p.djLink.interfaceMac=adapter.mac
      }
    }),
    'djlink-report':()=>download('diagnosi-pro-dj-link.json',{
      date:new Date().toISOString(),settings:p().djLink??djLinkDefaults,clock:s.status?.clock,
      receiver:s.status?.djLink,midi:s.pioneerMidi
    }),
    'artnet-discover':async()=>{
      const broadcast=$('[data-field="settings.discovery"]').value.trim()
      s.discoveryPending=true
      updatePages(s)
      try {await command({type:'discoverArtNet',broadcast})}
      finally {s.discoveryPending=false;updatePages(s)}
    },
    'artnet-node':ip=>{
      if(s.status?.net.mode==='live')throw new Error('Spegni Art-Net prima di cambiare la destinazione Art-Net.')
      const node=s.status?.net.discovery?.nodes.find(n=>n.ip===ip)
      if(!node)throw new Error('Nodo non disponibile. Ripeti la ricerca Art-Net.')
      draft()
      Object.assign(s.settingsDraft??=clone(p().settings),{ip:node.ip,discovery:node.broadcast,broadcast:false,manualUnicast:false})
      for(const key of ['ip','discovery'])$('[data-field="settings.'+key+'"]').value=s.settingsDraft[key]
      for(const key of ['broadcast','manualUnicast'])$('[data-field="settings.'+key+'"]').checked=false
      show('Destinazione selezionata. Premi Salva impostazioni.')
    },
    'location-rename':()=>{const name=projectName();return cfgUpdate('Location rinominata',(_,p)=>{p.name=name})},
    'location-clone':()=>{const name=projectName();return cfgUpdate('Location duplicata',(c,p)=>{
      const id=uid();c.projects[id]={...clone(p),name:(name===p.name?name.slice(0,88)+' copia':name)};c.active=id
    })},
    backup:()=>download('smart-dmx-backup.json',s.config),
    logout:async()=>{await api('/api/logout','POST',{});s.config=null;s.status=null;renderLogin()},
    'device-disconnect':async id=>{
      if(!await ask('Per rientrare servirà di nuovo la password.',{title:'Disconnettere il dispositivo?',confirm:'Disconnetti',danger:true}))return
      s.devices=await api('/api/devices/'+id,'DELETE');renderDevices(s);show('Dispositivo disconnesso')
    },
    'devices-disconnect-others':async()=>{
      if(!await ask('Gli altri dispositivi dovranno rientrare con la password.',{title:'Disconnettere gli altri dispositivi?',confirm:'Disconnetti',danger:true}))return
      s.devices=await api('/api/devices/disconnect-others','POST',{});renderDevices(s);show('Altri dispositivi disconnessi')
    },
  }
  return {actions}
}
