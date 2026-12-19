import { escape, field, getProject, input, panel, select } from './ui.mjs'
import { deckOptions, djLinkDefaults } from './djlink-settings.mjs'

const num=(key,value,min,max,step=1)=>input(key,value,'number','min="'+min+'" max="'+max+'" step="'+step+'"')
const sources=[['manual','Interna / Tap'],['simulation','Simulazione musicale'],['pioneer','Pioneer XDJ‑XZ']]

// Una sola sorgente: Pioneer è salvato come djLink.follow, le altre in music.source.
export const clockSource=(music,link)=>link?.follow?'pioneer':music.source

export function clockSettings(s){
  const p=getProject(s), music=s.musicDraft??p.music, link=s.djLinkDraft??p.djLink??djLinkDefaults
  const source=clockSource(music,link)
  const internal=source==='pioneer'?'Clock interno di riserva':'Clock interno'
  return panel('Sorgente del clock','clock',
    field('Sorgente','<select data-field="clock.source" id="clock-source" aria-label="Sorgente del clock">'+
      sources.map(([value,label])=>'<option value="'+value+'"'+(value===source?' selected':'')+'>'+escape(label)+'</option>').join('')+
      '</select>')+
    (source==='pioneer'?
      field('Deck da seguire','<select data-field="clock.deck" id="clock-deck" aria-label="Deck da seguire">'+
        deckOptions(s.status?.djLink?.devices??[],link.player)+'</select>')+
      '<p class="empty">In <strong>Automatico</strong> i fader MIDI scelgono il deck; senza MIDI vale il deck rilevato da Pro DJ Link. '+
      'Se mancano BPM validi, subentra il clock interno di riserva. Pioneer si riaggancia automaticamente. '+
      'Interfaccia e ingresso MIDI si impostano in Impostazioni → Pioneer.</p>':'')+
    '<p id="clock-status" class="empty" role="status"></p>')+
    panel(internal,'clock','<div class="two">'+
      (source==='pioneer'?field('Modalità di riserva',select('music.source',music.source,[['manual','Interna / Tap'],['simulation','Simulazione musicale']])):'')+
      field('BPM iniziale',num('music.bpm',music.bpm,30,300,.1))+'</div>'+
      '<div class="two">'+field('Fase beat',num('phase-input',s.phase??0,0,.99,.01))+
      '<div class="row"><button type="button" class="action" data-act="beat" data-value="">Imposta fase</button></div></div>')
}

export function clockStatus(clock,djLink,saved,draftChanged){
  if(!clock)return ''
  const bpm=clock.bpm.toFixed(1)+' BPM'
  let text
  if(clock.source==='djlink'){
    const device=djLink?.devices.find(item=>item.key===djLink.selected)
    text='Pioneer'+(device?' · Deck '+device.player:'')+' · '+bpm+(djLink?.selectedByMidi?' · scelto dai fader':'')
  }else if(clock.source==='held')text='Segnale Pioneer perso · Tengo '+bpm+' finché non premi TAP o il segnale torna'
  else if(saved?.follow)text='Pioneer in attesa di beat validi · Clock interno a '+bpm
  else text=({tap:'TAP',simulation:'Simulazione'})[clock.source]??'Clock interno'
  if(!text.includes('BPM'))text+=' · '+bpm
  return text+(draftChanged?' · Premi Salva impostazioni per applicare':'')
}

export function updateClockSettings(s){
  const node=document.querySelector('#clock-status')
  if(!node)return
  const p=getProject(s), saved=p.djLink
  const changed=Boolean(s.musicDraft||s.djLinkDraft)&&
    clockSource(s.musicDraft??p.music,s.djLinkDraft??saved)!==clockSource(p.music,saved)
  const text=clockStatus(s.status?.clock,s.status?.djLink,saved,changed)
  if(node.textContent!==text)node.textContent=text
  const deck=document.querySelector('#clock-deck')
  if(deck instanceof HTMLSelectElement){
    const options=deckOptions(s.status?.djLink?.devices??[],(s.djLinkDraft??saved??djLinkDefaults).player)
    if(deck.dataset.options!==options){deck.dataset.options=options;deck.innerHTML=options}
  }
}
