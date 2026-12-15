import { capabilities, requireThat, uid, validateProfile, clamp } from './model.mjs'
import { decodeColor } from './effects.mjs'

const emitter=['red','green','blue','white','amber','uv']
export const hazardous = ['smoke','strobe','shutter','movementSpeed','special']
const byRole = (c,role) => c.ranges.find(r=>r.role===role)
export function writePosition(frame, fixture, channels, kind, value) {
  const coarse=channels.find(c=>c.kind===kind)
  if(!coarse) return
  const fine=channels.find(c=>c.kind===kind+'Fine')
  const base=fixture.address-2
  const min=fine?coarse.min*256:coarse.min
  const max=fine?(coarse.max+1)*256-1:coarse.max
  const limits=fixture.calibration?.limits
  const axis=kind==='pan'?'x':'y'
  const lower=limits?.[axis+'min']??0
  const upper=limits?.[axis+'max']??1
  const safeMin=min+Math.ceil((max-min)*lower-1e-10)
  const safeMax=min+Math.floor((max-min)*upper+1e-10)
  const raw=clamp(Math.round(min+clamp(value)*(max-min)),safeMin,safeMax)
  if(fine){
    frame[base+coarse.index]=raw>>8
    frame[base+fine.index]=raw&255
  }else frame[base+coarse.index]=raw
}
function nearest(c,color) {
  let best=null, min=Infinity
  for(const r of c.ranges.filter(r=>r.color)) {
    const d=decodeColor(r.color).reduce((s,v,i)=>s+(v-color[i])**2,0)
    if(d<min){ best=r; min=d }
  }
  return best?.min ?? c.initial
}
export function renderFixture(frame,f,channels,v) {
  const dedicated=channels.some(c=>c.kind==='dimmer' || c.kind==='shutter' && byRole(c,'dimmer'))
  const amount=dedicated && !v.blackout ? 1 : v.intensity
  for (const c of channels) {
    const idx=f.address+c.index-2
    let value=c.initial
    let analog
    switch(c.kind) {
      case 'dimmer': analog=v.intensity; break
      case 'smoke': if(v.smoke) analog=1; break
      case 'strobe': if(!v.blackout && v.strobe>0 && v.intensity>0) analog=v.strobe; break
      case 'shutter': {
        const r=!v.blackout && v.intensity>0 &&
          (v.strobe>0 && byRole(c,'strobe') || byRole(c,'dimmer') || byRole(c,'open'))
        if(r){
          const level=r.role==='strobe'?v.strobe:r.role==='dimmer'?v.intensity:0
          value=Math.round(r.min+level*(r.max-r.min))
        }
        break
      }
      case 'colorWheel':
        if(!byRole(c,'closed') || !v.blackout && v.rgb.some(component=>component>0))value=nearest(c,v.rgb)
        break
      default:
        if(emitter.includes(c.kind)) analog=v.components[emitter.indexOf(c.kind)]*amount
        else if(Object.hasOwn(v.optics,c.kind)) analog=v.optics[c.kind]
    }
    if(analog!==undefined) value=Math.round(c.min+analog*(c.max-c.min))
    if(v.blackout && (c.kind==='dimmer' || emitter.includes(c.kind))) value=c.min
    if(!v.blackout && v.raw && Object.hasOwn(v.raw,c.index) && !hazardous.includes(c.kind)
      && !['pan','panFine','tilt','tiltFine'].includes(c.kind)) {
      value=Math.round(c.min+(v.raw[c.index]/255)*(c.max-c.min))
      if(c.kind==='dimmer' || (!dedicated && emitter.includes(c.kind))) value=Math.round(c.min+(value-c.min)*v.master)
    }
    frame[idx]=value
  }
  writePosition(frame,f,channels,'pan',v.position[0])
  writePosition(frame,f,channels,'tilt',v.position[1])
}

const kindMap = {
  Red:'red',Green:'green',Blue:'blue',White:'white',Amber:'amber',UV:'uv',
  Intensity:'dimmer',Pan:'pan',Tilt:'tilt',PanTiltSpeed:'movementSpeed',ColorPreset:'colorWheel',
  WheelSlot:'gobo',Gobo:'gobo',GoboRotation:'goboRotation',Prism:'prism',PrismRotation:'prismRotation',
  Focus:'focus',Zoom:'zoom',Fog:'smoke',Frost:'frost',ShutterStrobe:'shutter'
}
export function importOfl(data,manufacturer='OFL') {
  requireThat(data && Array.isArray(data.modes) && data.availableChannels && typeof data.name==='string', 'Fixture OFL non valida')
  const warnings=new Set()
  const modes=data.modes.map((mode,i)=>{
    requireThat(Array.isArray(mode.channels),'Modalità OFL non valida')
    const channels=mode.channels.flatMap((key,index)=>{
      if(key===null) return []
      if(typeof key!=='string') throw new Error('Canali matrice OFL non supportati')
      const def=data.availableChannels[key]
      const parent=Object.entries(data.availableChannels).find(([,v])=>v.fineChannelAliases?.[0]===key)
      if(!def && !parent) throw new Error('Canale OFL non risolto: '+key)
      const caps=def?.capabilities ?? (def?.capability?[def.capability]:[])
      const first=caps[0]
      let kind=kindMap[first?.color]??kindMap[first?.type]??'special'
      if(parent){
        const p=parent[1].capability ?? parent[1].capabilities?.[0]
        if(['Pan','Tilt'].includes(p?.type)) kind=kindMap[p.type]+'Fine'
      }
      if(kind==='gobo' && first?.type==='WheelSlot') {
        const wheel=data.wheels?.[first.wheel ?? key]
        if(wheel?.slots?.some(s=>s.type==='Color')) kind='colorWheel'
      }
      const ranges=caps.flatMap(cap=>{
        const vr=cap.dmxRange ?? (caps.length===1?[0,255]:null)
        const high=def?.dmxValueResolution ?? '8bit'
        if(!vr || high!=='8bit') return []
        const r={min:vr[0],max:vr[1],name:cap.comment?.slice(0,96)||cap.type}
        if(cap.shutterEffect==='Open') r.role='open'
        if(cap.shutterEffect==='Closed') r.role='closed'
        if(cap.shutterEffect==='Strobe') r.role='strobe'
        const wheel=data.wheels?.[cap.wheel ?? key]
        const slot=wheel?.slots?.[Number(cap.slotNumber)-1]
        if(slot?.colors?.length===1) r.color=slot.colors[0]
        if(cap.colors?.length===1) r.color=cap.colors[0]
        return [r]
      })
      let initial=Number.isInteger(def?.defaultValue)?clamp(def.defaultValue,0,255):0
      let min=0, max=255
      if(kind==='shutter'){
        const closed=ranges.find(r=>r.role==='closed')
        if(!closed) throw new Error('Shutter OFL senza range di chiusura riconoscibile')
        initial=closed.min
      }
      if(kind==='smoke') {
        requireThat(initial===0,'Fumo OFL: valore di riposo da verificare')
        min=1
        warnings.add('Verificare manualmente il range attivo del fumo')
      }
      if(kind==='special') warnings.add('Canali speciali importati come valori iniziali fissi')
      if(caps.length>1 && !['shutter','colorWheel','gobo'].includes(kind)) warnings.add('Verificare i canali multifunzione')
      return [{index:index+1,name:key.slice(0,96),kind,min,max,initial,ranges}]
    })
    return {id:'mode-'+i,name:mode.name.slice(0,96),footprint:mode.channels.length,channels}
  })
  const profile={version:1,id:uid(),manufacturer,model:data.name.slice(0,96),category:data.categories?.[0]??'OFL',demo:true,modes}
  requireThat(modes.every(m=>m.channels.every(c=>capabilities.includes(c.kind))),'Mappatura OFL non valida')
  validateProfile(profile)
  return {profile,warnings:[...warnings,'Profilo importato in verifica. Controllare i canali prima di disattivare la marcatura demo.']}
}
export const importers={
  native: value => { validateProfile(value); return {profile:value,warnings:[]} },
  ofl: importOfl
}
