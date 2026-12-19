import { isIP } from 'node:net'
import { paletteEffects } from '../public/color-palette.mjs'

export const uid = () => globalThis.crypto.randomUUID()
export const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x))
export const capabilities = [
  'dimmer','shutter','strobe','red','green','blue','white','amber','uv',
  'pan','panFine','tilt','tiltFine','movementSpeed','colorWheel','gobo',
  'goboRotation','prism','prismRotation','focus','zoom','frost','smoke','special'
]
export const isOptical = channel=>!['smoke','special'].includes(channel.kind)
export const isGenericSmoke = (profile,channels)=>profile.id==='smoke'&&channels.length===1&&
  channels[0].kind==='smoke'&&channels[0].initial===0
export function reserveSmokeShortcut(config) {
  let changed=false
  for(const project of Object.values(config.projects)){
    for(const pad of project.livePads??[]){
      if(pad.shortcut==='Space'){delete pad.shortcut;changed=true}
    }
  }
  return changed
}
export const movement = ['Static','Circle','Figure Eight','Horizontal Sweep','Vertical Sweep',
  'Wave','Fan','Square','Diamond','Spiral','Bounce','Random Smooth','Cross','Lissajous']
export const colors = ['Solid','Two Color','Accent','Rainbow','Color Chase','Color Bounce','Color Wave',
  'Random Palette','Alternating','Fade']
export const dimmers = ['Off','Solid','Pulse','Beat Pulse','Chase','Strobe','Sparkle','Alternating','Random']
// Effetti dimmer tolti nella 0.3: erano varianti di Pulse con la forma al massimo.
const legacyDimmers = new Set(['Wave','Fade','Bounce'])
// Limite di sicurezza dello strobo dimmer: sedicesime fino a 180 BPM.
export const STROBE_MAX_HZ = 12

// Porta configurazioni, backup e ripristini salvati con versioni precedenti al formato attuale.
export function upgradeLegacy(value,key) {
  if(!value || typeof value!=='object')return value
  if(Array.isArray(value)){value.forEach(item=>upgradeLegacy(item));return value}
  if(key==='dim' && legacyDimmers.has(value.fx)){value.fx='Pulse';value.fade=1}
  if(key==='settings')delete value.strobeEnabled
  for(const [k,v] of Object.entries(value))upgradeLegacy(v,k)
  return value
}
export const distributions = ['Sync','Progressive','Mirrored','Odd Even','Center Out','Outside In','Left to Right','Right to Left',
  'Front to Back','Back to Front','Radial','Random']
export const profiles = ['Ambient','Lounge','Warm Up','House','Techno','Commercial','Peak Time']
export const zoneDefaults = ['Dancefloor','Ceiling','Stage','DJ Booth','Full Room']
export const axes = { x: .5, y: .5 }
export const full = () => ({ xmin: 0, xmax: 1, ymin: 0, ymax: 1 })
export const zone = (x = .5, y = .5) => ({x, y, xmin: x-.17, xmax: x+.17, ymin: y-.17, ymax: y+.17})
export const calibration = () => ({ limits: full(), invertX: false, invertY: false, rotation: 0,
  maxSpeed: .55, smoothing: .08, zones: Object.fromEntries(zoneDefaults.map((z,i) => [z, zone(.5, [.5,.32,.6,.67,.5][i])])) })
export const defaultPalette=['#0000ff','#ff0000','#00ff00','#00ffff','#ff00ff','#ffff00',
  '#ff8000','#80ff00','#00ff80','#0080ff','#8000ff','#ff0080']
export const layer = () => ({
  move: {fx:'Circle', speed:1, division:.25, sync:true, x:1, y:1, rotation:0, phase:0, spread:.65,
    distribution:'Progressive', mirror:false, reverse:false, smooth:0, offsetX:0, offsetY:0, zone:'Dancefloor'},
  color: { fx:'Solid', palette:defaultPalette.slice(), speed:1, division:.5, sync:true, white:0, amber:0, uv:0, distribution:'Left to Right' },
  dim: { fx:'Solid', min:0, max:1, speed:1, division:1, sync:true, fade:.3, spread:.75, distribution:'Left to Right', reverse:false },
  optics: {}
})
export const smartDefaults = () => ({ enabled:false, profile:'House', energy:.65, movement:.75, color:.7, dimmer:.8,
  complexity:.55, bars:8, zones:['Dancefloor'], palette:['#38e6af','#725dff','#ff6395'], locks:[], excluded:[] })
// Tetto all'erogazione continua del fumo anche con i limiti disattivati (macchine a erogazione costante).
export const SMOKE_UNLIMITED_MAX=20000
export function emptyProject(name) {
  const base=layer()
  base.move.fx='Static'
  return {version:1,name,patch:[],groups:[],zones:zoneDefaults.slice(),presets:[],palettes:[],layouts:[],
    settings:{ip:'2.0.0.10',broadcast:false,discovery:'2.255.255.255',rate:40,
      smokeLimitsEnabled:true,smokeMax:1800,smokeCooldown:5000,smokeUnlimitedMax:SMOKE_UNLIMITED_MAX,strobeMax:.25},
    djLink:{interface:'auto-xdj',midiInput:'XDJ-XZ (2) MIDI 1',follow:true,player:0,midiClock:true},
    base,smart:smartDefaults(),music:{bpm:124,source:'manual'}}
}
export function lookup(fixtures, fixture) {
  return fixtures.find(p=>p.id===fixture.profile)?.modes.find(m=>m.id===fixture.mode)
}
export const requireThat = (ok, message) => { if (!ok) throw new Error(message) }
export const number = (v, min, max) => typeof v==='number' && Number.isFinite(v) && v>=min && v<=max
export const integer = (v,min,max) => Number.isInteger(v) && number(v,min,max)
const slug = v => typeof v==='string' && /^[a-zA-Z0-9_-]{1,64}$/.test(v) && !['__proto__','constructor','prototype'].includes(v)
const name = v => typeof v==='string' && v.trim().length>0 && v.length<=96 && !['__proto__','constructor','prototype'].includes(v)
const distinct = list => new Set(list).size===list.length
const array = (v,max) => Array.isArray(v) && v.length<=max
const boolean = v => typeof v==='boolean'
export const rgb = v => typeof v==='string' && /^#[0-9a-f]{6}$/i.test(v)
const palette = v => array(v,16) && v.length>0 && v.every(rgb)
const rect = r => r && number(r.xmin,0,r.xmax) && number(r.xmax,r.xmin,1) && number(r.ymin,0,r.ymax) && number(r.ymax,r.ymin,1)
export function validateCalibration(c, zones) {
  requireThat(c && rect(c.limits) && number(c.rotation,-360,360) && boolean(c.invertX) && boolean(c.invertY)
    && number(c.maxSpeed,.01,2) && number(c.smoothing,0,2) && c.zones && typeof c.zones==='object', 'Calibrazione non valida')
  for(const [key,z] of Object.entries(c.zones)) {
    const l=c.limits
    requireThat(zones.includes(key) && rect(z) && number(z.x,z.xmin,z.xmax) && number(z.y,z.ymin,z.ymax) &&
      (z.manualCenter===undefined||boolean(z.manualCenter)) &&
      z.xmin>=l.xmin && z.xmax<=l.xmax && z.ymin>=l.ymin && z.ymax<=l.ymax, 'Zona fuori dai limiti assoluti')
  }
}
export function validFixtureIcon(icon) {
  if(typeof icon!=='string')return false
  if(/^\/fixture-icons\/[a-z0-9][a-z0-9-]{0,63}\.png$/.test(icon))return true
  return icon.length<=350000 && /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(icon)
}
export function validateProfile(p) {
  requireThat(p?.version===1 && slug(p.id) && name(p.manufacturer) && name(p.model) && name(p.category)
    && boolean(p.demo) && array(p.modes,32) && p.modes.length>0, 'Profilo fixture non valido')
  requireThat(p.icon===undefined || validFixtureIcon(p.icon),'Icona fixture PNG non valida o troppo grande')
  requireThat(distinct(p.modes.map(m=>m.id)), 'ID modalità duplicati')
  for(const m of p.modes) {
    requireThat(slug(m.id) && name(m.name) && integer(m.footprint,1,512) && array(m.channels,512)
      && m.channels.length>0 && distinct(m.channels.map(c=>c.index)), 'Modalità o indici non validi')
    for(const c of m.channels) {
      requireThat(capabilities.includes(c.kind) && name(c.name) && integer(c.index,1,m.footprint)
        && integer(c.min,0,255) && integer(c.max,c.min,255) && integer(c.initial,0,255)
        && array(c.ranges,256), 'Canale non valido')
      let previous=-1
      for(const range of [...c.ranges].sort((a,b)=>a.min-b.min)) {
        requireThat(integer(range.min,previous+1,255) && integer(range.max,range.min,255) && name(range.name)
          && (range.color===undefined || rgb(range.color))
          && (range.role===undefined || ['open','closed','strobe'].includes(range.role) || c.kind==='shutter' && range.role==='dimmer'), 'Range canale non valido o sovrapposto')
        previous=range.max
      }
      if(['shutter','strobe','smoke'].includes(c.kind)) {
        const idle = c.kind==='shutter' ? c.ranges.find(r=>r.role==='closed') : null
        requireThat(idle && number(c.initial,idle.min,idle.max) ||
          c.kind!=='shutter' && (c.initial<c.min || c.initial>c.max), 'Definire un valore inattivo esplicito per shutter, strobe o smoke')
      }
    }
    for (const kind of ['pan','tilt']) {
      const coarse = m.channels.filter(c=>c.kind===kind)
      const fine = m.channels.filter(c=>c.kind===kind+'Fine')
      requireThat(coarse.length<=1 && fine.length<=1 && (!fine.length || coarse.length===1 && fine[0].min===0 && fine[0].max===255),
        'Coppia coarse/fine non valida')
    }
    if(!p.demo) {
      const optical = m.channels.some(c=>['red','green','blue','white','amber','uv','colorWheel','gobo'].includes(c.kind))
      const canClose = m.channels.some(c=>c.kind==='shutter' || c.kind==='dimmer' && c.min===0)
      requireThat(!m.channels.some(c=>c.kind==='dimmer' && c.min>0) || canClose, 'Dimmer reale con minimo non nullo richiede shutter chiudibile')
      const wheels=m.channels.filter(c=>['colorWheel','gobo'].includes(c.kind))
      const canCloseWheels=wheels.every(c=>c.kind==='colorWheel' &&
        c.ranges.some(r=>r.role==='closed'&&integer(c.initial,r.min,r.max)))
      const emitters = m.channels.filter(c=>['red','green','blue','white','amber','uv'].includes(c.kind))
      requireThat(!optical || canClose || (canCloseWheels && emitters.every(c=>c.min===0)),
        'La modalità reale deve avere una mappatura utilizzabile per il blackout')
    }
  }
}
export function validateLayer(l, zones) {
  const {move:m,color:c,dim:d,optics:o} = l
  requireThat(movement.includes(m.fx) && distributions.includes(m.distribution)
    && zones.includes(m.zone) && [m.x,m.y,m.spread,m.smooth].every(v=>number(v,0,1))
    && [m.offsetX,m.offsetY].every(v=>number(v,-1,1)) && number(m.phase,-1,1)
    && number(m.rotation,-360,360) && boolean(m.mirror) && boolean(m.reverse), 'Parametri movimento non validi')
  requireThat(colors.includes(c.fx) && palette(c.palette) && [c.white,c.amber,c.uv].every(v=>number(v,0,1)), 'Parametri colore non validi')
  requireThat(c.solidIndex===undefined||integer(c.solidIndex,0,c.palette.length-1),'Colore fisso fuori dalla palette')
  requireThat(c.distribution===undefined||distributions.includes(c.distribution),'Ordine colore non valido')
  requireThat(c.reverse===undefined||boolean(c.reverse),'Direzione colore non valida')
  if(c.effectColors!==undefined){
    requireThat(c.effectColors&&typeof c.effectColors==='object'&&!Array.isArray(c.effectColors),'Colori effetto non validi')
    for(const [fx,indices] of Object.entries(c.effectColors)){
      requireThat(paletteEffects.includes(fx)&&array(indices,['Two Color','Accent'].includes(fx)?2:c.palette.length)&&indices.length>0&&
        distinct(indices)&&indices.every(index=>integer(index,0,c.palette.length-1)),'Colori effetto non validi')
    }
  }
  requireThat(c.emitter===undefined||['white','amber','uv'].includes(c.emitter),'Canale colore dedicato non valido')
  requireThat(dimmers.includes(d.fx) && distributions.includes(d.distribution) && number(d.min,0,d.max)
    && number(d.max,d.min,1) && number(d.spread,0,1) && number(d.fade,.01,1) && boolean(d.reverse), 'Parametri dimmer non validi')
  requireThat([m,c,d].every(v=>number(v.speed,.05,8) && number(v.division,.125,8) && boolean(v.sync)), 'Velocità non valida')
  requireThat(o && Object.entries(o).every(([k,v])=>['gobo','goboRotation','prism','prismRotation','focus','zoom','frost'].includes(k)
    && number(v,0,1)), 'Controllo ottico non valido')
}
export function validateSmart(s,zones) {
  requireThat(boolean(s.enabled) && profiles.includes(s.profile) && [s.energy,s.movement,s.color,s.dimmer,s.complexity].every(v=>number(v,0,1))
    && [4,8,16,32].includes(s.bars) && array(s.zones,32) && s.zones.length>0 && s.zones.every(z=>zones.includes(z))
    && palette(s.palette) && array(s.locks,4) && s.locks.every(k=>['move','color','dim','zone'].includes(k))
    && array(s.excluded,48) && s.excluded.every(f=>[...movement,...colors,...dimmers].includes(f)), 'Smart Show non valido')
}
export function validateGroupColorValue(value) {
  requireThat(value && boolean(value.enabled) && slug(value.groupA) && slug(value.groupB) && value.groupA!==value.groupB
    && ['split','alternate','crossfade','wave','rainbow','accent','keep'].includes(value.mode)
    && ((value.dimGroupA===undefined&&value.dimGroupB===undefined)||(slug(value.dimGroupA)&&slug(value.dimGroupB)&&value.dimGroupA!==value.dimGroupB))
    && (value.dimMode===undefined||['keep','pulse','beat','alternate','crossfade'].includes(value.dimMode))
    && (value.dimBeats===undefined||[1,2,4,8,16].includes(value.dimBeats))
    && (value.depth===undefined||number(value.depth,0,1))
    && (value.mode!=='keep'||(value.dimMode!==undefined&&value.dimMode!=='keep'))
    && [1,2,4,8,16].includes(value.beats) && rgb(value.colorA) && rgb(value.colorB),
    'Scegli due gruppi diversi, modalità, intervallo e colori validi')
}
export function validateShowState(s,zones) {
  requireThat(s?.version===1 && number(s.master,0,1) && number(s.clock?.bpm,30,300)
    && ['manual','simulation'].includes(s.clock?.source) && array(s.overrides,65) && array(s.levels,65),
    'Impostazioni live dello show non valide')
  validateLayer(s.base,zones)
  validateSmart(s.smart,zones)
  let largest=0
  for(const [id,entries] of s.overrides) {
    requireThat(slug(id) && entries && Object.keys(entries).length<=4,'Override salvato non valido')
    for(const [k,item] of Object.entries(entries)){
      requireThat(['move','color','dim','optics'].includes(k) && integer(item.order,0,Number.MAX_SAFE_INTEGER)
        && (item.span===undefined || array(item.span,64) && item.span.length>1 && item.span.every(slug)),
        'Ordine dei layer salvati non valido')
      largest=Math.max(largest,item.order)
      validateLayer({...s.base,[k]:item.value},zones)
    }
  }
  requireThat(largest<Number.MAX_SAFE_INTEGER,'Ordine dei layer salvati fuori intervallo')
  for(const [id,value] of s.levels) requireThat(slug(id) && number(value,0,1),'Dimming di gruppo salvato non valido')
  if(s.groupColor!==null)validateGroupColorValue(s.groupColor)
}
export function validateProject(p, fixtures) {
  requireThat(p?.version===1 && name(p.name) && array(p.patch,256) && array(p.groups,66) && array(p.zones,32)
    && p.zones.length>0 && distinct(p.zones) && p.zones.every(name), 'Location non valida')
  requireThat(distinct(p.patch.map(f=>f.id)) && distinct(p.groups.map(g=>g.id)), 'ID duplicati nella location')
  const universes = new Map()
  for (const f of p.patch) {
    const mode = lookup(fixtures,f)
    requireThat(mode && slug(f.id) && name(f.name) && integer(f.universe,0,32767)
      && integer(f.address,1,513-mode.footprint) && number(f.x,0,1) && number(f.y,0,1) && number(f.angle,-360,360),
      'Fixture, modalità, indirizzo o posizione non validi')
    if(!universes.has(f.universe)) universes.set(f.universe,new Uint8Array(512))
    const occupied=universes.get(f.universe)
    for(let i=f.address-1;i<f.address-1+mode.footprint;i++) {
      requireThat(!occupied[i], 'Conflitto DMX: universo '+f.universe+' / indirizzo '+(i+1))
      occupied[i]=1
    }
    validateCalibration(f.calibration,p.zones)
    for(const [kind,axis] of [['pan','x'],['tilt','y']]){
      const ch=mode.channels.find(c=>c.kind===kind)
      if(!ch)continue
      const range=mode.channels.some(c=>c.kind===kind+'Fine')?(ch.max-ch.min+1)*256-1:ch.max-ch.min
      const l=f.calibration.limits
      requireThat(range>0 && Math.ceil(range*l[axis+'min']-1e-10)<=Math.floor(range*l[axis+'max']+1e-10),
        'Limiti assoluti troppo stretti per la risoluzione di '+kind+' di '+f.name)
    }
  }
  requireThat(universes.size<=32, 'Massimo 32 universi contemporanei')
  // Stesso elenco di groupIcons in public/ui.mjs.
  const groupIconIds=['head','par','ledbar','beam','strobe','laser','smoke','sparkle','stage','live']
  for (const g of p.groups) {
    requireThat(slug(g.id) && name(g.name) && array(g.members,256) && distinct(g.members)
      && (g.icon===undefined||groupIconIds.includes(g.icon))
      && (g.automatic===undefined?g.members.every(id=>p.patch.some(f=>f.id===id)):
        ['moving','fixed'].includes(g.automatic)&&g.members.every(slug)), 'Gruppo non valido')
  }
  requireThat(p.groups.filter(g=>!g.automatic).length<=64,'Massimo 64 gruppi personalizzati')
  const s=p.settings
  requireThat(isIP(s.ip)===4 && isIP(s.discovery)===4 && boolean(s.broadcast) &&
    (s.manualUnicast===undefined || boolean(s.manualUnicast)) &&
    (s.broadcast || !s.ip.endsWith('.255')) && integer(s.rate,10,44)
    && (s.smokeLimitsEnabled===undefined || boolean(s.smokeLimitsEnabled))
    && integer(s.smokeMax,250,5000) && integer(s.smokeCooldown,1000,60000)
    && (s.smokeUnlimitedMax===undefined || integer(s.smokeUnlimitedMax,5000,120000))
    && number(s.strobeMax,.01,.5), 'Impostazioni Art-Net o sicurezza non valide')
  requireThat(number(p.music.bpm,30,300) && ['manual','simulation'].includes(p.music.source), 'Impostazioni musicali non valide')
  if(p.djLink!==undefined){
    const link=p.djLink
    requireThat(link&&typeof link.interface==='string'&&
      (link.interface===''||/^[A-Za-z0-9][A-Za-z0-9_.-]{0,14}$/.test(link.interface))&&
      (link.interfaceMac===undefined||typeof link.interfaceMac==='string'&&
        /^(?:[a-fA-F0-9]{2}:){5}[a-fA-F0-9]{2}$/.test(link.interfaceMac))&&
      boolean(link.follow)&&integer(link.player,0,254)&&
      (link.midiInput===undefined||typeof link.midiInput==='string'&&link.midiInput.length<=96)&&
      (link.midiClock===undefined||boolean(link.midiClock)),
      'Impostazioni Pioneer non valide')
  }
  validateLayer(p.base,p.zones)
  validateSmart(p.smart,p.zones)
  if(p.savedAt!==undefined)requireThat(typeof p.savedAt==='string' && p.savedAt.length<=30 && Number.isFinite(Date.parse(p.savedAt)),
    'Data di salvataggio non valida')
  if(p.showState!==undefined)validateShowState(p.showState,p.zones)
  requireThat(array(p.presets,106) && array(p.palettes,100) && array(p.layouts,32), 'Librerie location non valide')
  for (const item of p.presets) {
    requireThat(slug(item.id) && name(item.name) && integer(item.fade,0,15000) && array(item.keys,4) && item.keys.length>0
      && item.keys.every(k=>['move','color','dim','optics'].includes(k))
      && (item.group===undefined||slug(item.group)) && (item.automatic===undefined||item.automatic===true&&slug(item.group)), 'Preset non valido')
    validateLayer(item.layer,p.zones)
  }
  requireThat(p.presets.filter(item=>!item.automatic).length<=100,'Massimo 100 preset personalizzati')
  for(const item of p.palettes) requireThat(slug(item.id) && name(item.name) && palette(item.colors), 'Palette non valida')
  if(p.livePads!==undefined){
    requireThat(array(p.livePads,32),'Banco Live V2 non valido')
    for(const pad of p.livePads){
      requireThat(pad && integer(pad.slot,0,31) && name(pad.name) && [0,1,4].includes(pad.timing) &&
        (pad.mode===undefined||pad.mode==='toggle'||pad.mode==='flash') &&
        array(pad.entries,2) && pad.entries.length>0, 'Pad Live V2 non valido')
      requireThat(pad.shortcut===undefined||
        pad.shortcut==='Space'||typeof pad.shortcut==='string'&&/^[A-Z0-9]$/.test(pad.shortcut),'Tasto del pad non valido')
      for(const entry of pad.entries){
        requireThat(entry && slug(entry.preset) && slug(entry.group),'Destinazione del pad non valida')
        const keys=entry.keys
        requireThat(keys===undefined || array(keys,4) && keys.length>0 && distinct(keys) &&
          keys.every(key=>['color','dim','move','optics'].includes(key)), 'Parametri del pad non validi')
        if(entry.layer!==undefined){
          requireThat(entry.layer && typeof entry.layer==='object' && !Array.isArray(entry.layer) &&
            Object.keys(entry.layer).every(key=>['color','dim','move','optics'].includes(key)&&(!keys||keys.includes(key))),
          'Controlli locali del pad non validi')
          validateLayer({...p.base,...entry.layer},p.zones)
        }
      }
    }
    requireThat(distinct(p.livePads.map(pad=>pad.slot)),'Pad Live V2 duplicato')
    requireThat(distinct(p.livePads.flatMap(pad=>pad.shortcut?[pad.shortcut]:[])),'Tasto già assegnato a un pad dello show')
  }
  for(const l of p.layouts) {
    requireThat(slug(l.id) && name(l.name) && array(l.positions,256) && l.positions.every(f=>slug(f.id) && number(f.x,0,1)
      && number(f.y,0,1) && number(f.angle,-360,360)), 'Layout non valido')
  }
}
export function validateConfig(c) {
  upgradeLegacy(c)
  requireThat(c?.version===1 && slug(c.active) && c.projects && Object.hasOwn(c.projects,c.active)
    && array(c.fixtures,300) && Object.keys(c.projects).length<=32 && distinct(c.fixtures.map(p=>p.id)), 'Backup non valido')
  c.fixtures.forEach(validateProfile)
  for(const [id,p] of Object.entries(c.projects)) {
    requireThat(slug(id), 'ID location non valido')
    validateProject(p,c.fixtures)
  }
}
/**
 * Canali occupati (1) e liberi (0) di un universo, escluso eventualmente un fixture.
 * @param {import('../types/model.js').Project} project @param {import('../types/model.js').FixtureProfile[]} fixtures
 * @param {number} universe @param {string} [ignoreId]
 */
export function universeSlots(project,fixtures,universe,ignoreId) {
  const slots=new Uint8Array(512)
  for(const f of project.patch){
    if(f.universe===universe && f.id!==ignoreId)
      slots.fill(1,f.address-1,f.address-1+lookup(fixtures,f).footprint)
  }
  return slots
}
/** @param {Uint8Array} slots @param {number} size @param {number} [start] @returns {number|null} */
export function firstFreeAddress(slots,size,start=1) {
  for(let i=start-1;i+size<=512;i++) if(!slots.subarray(i,i+size).includes(1)) return i+1
  return null
}
export function autoAddress(project, fixtures, fixture, start=1) {
  const mode=lookup(fixtures,fixture)
  requireThat(mode,'Profilo o modalità DMX non validi')
  const slots=universeSlots(project,fixtures,fixture.universe,fixture.id)
  const address=firstFreeAddress(slots,mode.footprint,start)
  requireThat(address!==null,'Spazio insufficiente nell’universo')
  return address
}
