import { blend, decodeColor, colorAt } from './effects.mjs'
import { ease, unit } from './movement.mjs'
import { requireThat, validateGroupColorValue } from './model.mjs'

const visible = new Set(['red','green','blue','colorWheel'])
export const canColor=f=>f.channels.some(c=>visible.has(c.kind))
export function groupColorMembers(groups,patch,groupA,groupB,dim=false) {
  const members=id=>new Set(groups.find(group=>group.id===id)?.members)
  const a=members(groupA), b=members(groupB)
  const slots=new Map()
  for(const f of patch) {
    if(!canColor(f)&&!(dim&&f.channels.some(c=>c.kind==='dimmer')))continue
    if(a.has(f.id))slots.set(f.id,0)
    else if(b.has(f.id))slots.set(f.id,1)
  }
  return slots
}
export function validateGroupColor(value,groups,patch) {
  validateGroupColorValue(value)
  function members(a,b,dim){
    requireThat(groups.some(g=>g.id===a)&&groups.some(g=>g.id===b),'Gruppi inesistenti')
    const slots=groupColorMembers(groups,patch,a,b,dim)
    if(value.enabled)requireThat([...slots.values()].includes(0)&&[...slots.values()].includes(1),
      'Ogni gruppo deve avere almeno una luce disponibile. Gli apparecchi condivisi seguono il gruppo A.')
    return slots
  }
  const color=value.mode==='keep'?new Map():members(value.groupA,value.groupB,false)
  const dim=value.dimMode&&value.dimMode!=='keep'?members(value.dimGroupA??value.groupA,value.dimGroupB??value.groupB,true):new Map()
  return {color,dim,order:[...color.keys()]}
}

// Un comando parziale modifica solo la scheda richiesta, anche con più controller collegati.
export function mergeCombo(current,part,input){
  requireThat(part===undefined||part==='color'||part==='dim','Scheda combo non valida')
  if(input!==null){
    requireThat(input&&typeof input==='object','Configurazione combo non valida')
    if(!part)validateGroupColorValue(input)
    if(part==='color')requireThat(input.mode&&input.mode!=='keep'&&input.beats&&input.colorA&&input.colorB,'Scegli un effetto colore')
    if(part==='dim')requireThat(input.dimMode&&input.dimMode!=='keep','Scegli un effetto dimmer')
  }
  const old=current?.enabled?current:null
  const color=part==='dim'?old:input
  const dim=part==='color'?old:input
  const mode=color?.mode??'keep', dimMode=dim?.dimMode??'keep'
  if(part&&mode==='keep'&&dimMode==='keep'&&input===null)return null
  if(!part&&input===null)return null
  const dimGroupA=dim?.dimGroupA??dim?.groupA, dimGroupB=dim?.dimGroupB??dim?.groupB
  const useColor=mode!=='keep'
  return {enabled:part?true:input?.enabled,mode,dimMode,
    groupA:useColor?color.groupA:dimGroupA,groupB:useColor?color.groupB:dimGroupB,
    colorA:color?.colorA??'#56e8b3',colorB:color?.colorB??'#8c68ff',beats:color?.beats??1,
    ...(dimMode!=='keep'&&{dimGroupA,dimGroupB}),dimBeats:dim?.dimBeats??1,depth:dim?.depth??1}
}
export function groupColorPair(config,elapsedBeats) {
  if(config.mode==='keep')return [null,null]
  const a=decodeColor(config.colorA),b=decodeColor(config.colorB)
  if(config.mode==='split'||config.mode==='accent')return [a,b]
  const step=Math.max(0,elapsedBeats)/config.beats
  if(config.mode==='rainbow')return [0,.5].map(rank=>colorAt({fx:'Rainbow'},step,rank,0))
  if(config.mode==='wave'){
    // B attraversa gli stessi due colori mezzo intervallo dopo A.
    const wave=t=>.5-.5*Math.cos(t*Math.PI)
    return [blend(a,b,wave(step)),blend(a,b,wave(step-.5))]
  }
  const swap=Math.floor(step)%2===1
  const left=swap?b:a, right=swap?a:b
  if(config.mode==='alternate')return [left,right]
  const ratio=ease(unit(step))
  return [blend(left,right,ratio),blend(right,left,ratio)]
}

// Un fattore per gruppo, calcolato una volta per frame sulla stessa griglia del colore.
export function groupDimPair(config,elapsedBeats){
  const t=Math.max(0,elapsedBeats)/(config.dimBeats??1)
  const depth=config.depth??1
  const level=x=>1-depth*(1-x)
  switch(config.dimMode){
    case 'pulse':{
      const v=level(.5-.5*Math.cos(t*2*Math.PI))
      return [v,v]
    }
    case 'beat':{
      const v=level((1-unit(t))**3)
      return [v,v]
    }
    case 'alternate':return Math.floor(t)%2?[level(0),1]:[1,level(0)]
    case 'crossfade':{
      const v=.5+.5*Math.cos(t*Math.PI)
      return [level(v),level(1-v)]
    }
    default:return null
  }
}
