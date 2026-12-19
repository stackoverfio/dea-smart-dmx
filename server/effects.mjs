import { clamp, layer, profiles, STROBE_MAX_HZ } from './model.mjs'
import { mix, unit, ease, hash } from './movement.mjs'
import { paletteEffects, effectColorSlots } from '../public/color-palette.mjs'
export const decodeColor = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
export const colorHex = rgb => '#'+rgb.map(v=>Math.round(clamp(v)*255).toString(16).padStart(2,'0')).join('')
export const blend = (a,b,t) => a.map((v,i)=>mix(v,b[i],t))

export function colorAt(c,p,rank,index) {
  if(c.fx==='Solid')return decodeColor(c.palette[c.solidIndex??0]??c.palette[0])
  const palette=paletteEffects.includes(c.fx)?effectColorSlots(c).map(index=>decodeColor(c.palette[index])):[]
  const n=palette.length
  const wave = v => .5-.5*Math.cos(v*Math.PI*2)
  const continuous = t => {
    const pos=unit(t)*n, i=Math.floor(pos)
    return blend(palette[i],palette[(i+1)%n],pos-i)
  }
  switch(c.fx) {
    case 'Accent': return palette[index%n]
    case 'Two Color': return blend(palette[0],palette[1%n],wave(p))
    case 'Rainbow': return [0,1,2].map(i=>clamp(Math.abs(unit(p+rank+i/3)*6-3)-1))
    case 'Color Chase': return palette[Math.floor(unit(p+rank)*n)]
    case 'Color Bounce': return palette[Math.min(n-1,Math.floor(wave(p+rank)*n))]
    case 'Color Wave': return continuous(p+rank)
    case 'Random Palette': return palette[Math.floor(hash(Math.floor(p)+index*73)*n)]
    case 'Alternating': return palette[((index+Math.floor(p))%n+n)%n]
    case 'Fade': return continuous(p)
    default: return decodeColor(c.palette[c.solidIndex??0]??c.palette[0])
  }
}
// Lampi al secondo consentiti: tetto di sicurezza e almeno tre frame Art-Net per lampo (acceso + spento visibili).
export const strobeLimit = frameHz => Math.min(STROBE_MAX_HZ,frameHz/3)
// Velocità dello strobo in cicli per beat (a tempo) o al secondo. A tempo dimezza finché rientra nel limite,
// così i lampi restano agganciati al beat.
export function strobeRate(d,bpm,frameHz) {
  const limit=strobeLimit(frameHz)
  let rate=d.speed*d.division
  if(!d.sync)return Math.min(rate,limit)
  while(rate*bpm/60>limit+1e-9)rate/=2
  return rate
}
// minDuty: durata minima del lampo in frazione di ciclo. step: cicli trascorsi dal frame precedente.
// Se l'inizio di un ciclo cade tra due frame il lampo si accende comunque: con frame irregolari
// (timer del Pi) un lampo breve non viene mai saltato.
export function dimmerAt(d,p,index,minDuty=0,step=0) {
  if(d.fx==='Off')return 0
  const sine=.5-.5*Math.cos(p*Math.PI*2), fraction=unit(p)
  let value
  switch(d.fx) {
    case 'Pulse': value=Math.pow(sine,1/d.fade); break
    case 'Beat Pulse': value=Math.pow(1-fraction,1/d.fade); break
    case 'Chase': value=clamp((d.fade-fraction)/d.fade); break
    case 'Strobe': value=Number(fraction<clamp(d.fade,minDuty,1-minDuty)||fraction<Math.min(step,.5)); break
    case 'Sparkle': value=hash(Math.floor(p*4)+index*113)>.82 ? 1-unit(p*4) : 0; break
    case 'Alternating': value=Number(unit((Math.floor(p)+index)/2)<.5); break
    case 'Random': value=mix(hash(Math.floor(p)+index),hash(Math.ceil(p)+index),ease(fraction)); break
    default: value=1
  }
  return mix(d.min,d.max,value)
}
export class BeatClock {
  constructor(now,bpm,source='manual') {
    this.now=now; this.beats=0; this.bpm=bpm; this.source=source; this.taps=[]
    this.slew=0
  }
  at(now) {
    const elapsed=(now-this.now)*this.bpm/60000
    return this.beats+elapsed+this.slew*clamp(elapsed)
  }
  set(now,bpm,source) {
    this.beats=this.at(now); this.now=now; this.bpm=bpm; this.source=source
    this.slew=0
  }
  reset(now,phase=0) {
    this.beats=Math.floor(this.at(now))+phase
    this.now=now
    this.slew=0
  }
  followBeat(now,beatAt){
    const phase=(now-beatAt)*this.bpm/60000
    const correction=unit(phase-this.at(now)+.5)-.5
    // Apply the correction over a beat so queued cues keep a forward clock.
    this.set(now,this.bpm,this.source)
    this.slew=clamp(correction,-.12,.12)
  }
  tap(now) {
    const gap=now-this.taps.at(-1)
    if(!(gap>=200 && gap<=2000)) this.taps=[]
    this.taps.push(now)
    this.taps=this.taps.slice(-6)
    if(this.taps.length>=2) this.set(now,60000*(this.taps.length-1)/(now-this.taps[0]),'tap')
  }
  state(now) {
    const beats=this.at(now)
    return { bpm:this.bpm, source:this.source, beats, phase:unit(beats), beat:Math.floor(beats)%4+1, bar:Math.floor(beats/4)+1 }
  }
}
export function procedural(s,beat,fallback) {
  const preset=profiles.indexOf(s.profile)
  const epoch=Math.floor(beat/(s.bars*4))
  const pool = (items,otherwise) => {
    const allowed=items.filter(x=>!s.excluded.includes(x))
    return allowed.length ? allowed[Math.floor(hash(epoch+preset+items.length)*allowed.length)] : otherwise
  }
  const e=clamp(s.energy*(.55+preset*.1))
  const l=layer()
  l.move={...l.move,fx:pool(e>.48 && s.complexity>.45 ? ['Circle','Figure Eight','Lissajous','Fan','Wave'] :
    ['Static','Circle','Horizontal Sweep'], 'Static'),x:e*s.movement,y:e*s.movement*.8,speed:.35+e,
    zone:s.locks.includes('zone')?fallback.move.zone:s.zones[epoch%s.zones.length]}
  l.color={...l.color,fx:pool(s.color>.45?['Solid','Alternating','Color Wave','Fade']:['Solid'],'Solid'),
    speed:.25+s.color*.7,palette:s.palette,solidIndex:0}
  l.dim={...l.dim,fx:pool(e>.45?['Beat Pulse','Chase','Pulse']:['Solid','Pulse'],'Solid'),
    min:.1, max:.18+.82*s.dimmer*e,speed:.5+e,fade:e>.45?l.dim.fade:1}
  for(const key of ['move','color','dim']) if(s.locks.includes(key)) l[key]=fallback[key]
  return l
}
