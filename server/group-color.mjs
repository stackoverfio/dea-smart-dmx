import { blend, decodeColor } from './effects.mjs'
import { ease, unit } from './movement.mjs'
import { requireThat, validateGroupColorValue } from './model.mjs'

const visible = new Set(['red','green','blue','colorWheel'])
export function groupColorMembers(groups,patch,groupA,groupB) {
  const members=id=>new Set(groups.find(group=>group.id===id)?.members)
  const a=members(groupA), b=members(groupB)
  const slots=new Map()
  for(const f of patch) {
    if(!f.channels.some(c=>visible.has(c.kind)))continue
    if(a.has(f.id))slots.set(f.id,0)
    else if(b.has(f.id))slots.set(f.id,1)
  }
  return slots
}
export function validateGroupColor(value,groups,patch) {
  validateGroupColorValue(value)
  requireThat(groups.some(g=>g.id===value.groupA) && groups.some(g=>g.id===value.groupB),'Gruppi colore inesistenti')
  const slots=groupColorMembers(groups,patch,value.groupA,value.groupB)
  if(value.enabled)requireThat([...slots.values()].includes(0) && [...slots.values()].includes(1),
    'Ogni gruppo deve avere almeno una luce disponibile. Gli apparecchi condivisi seguono il gruppo A.')
  return slots
}
export function groupColorPair(config,elapsedBeats) {
  const a=decodeColor(config.colorA),b=decodeColor(config.colorB)
  if(config.mode==='split')return [a,b]
  const step=Math.max(0,elapsedBeats)/config.beats
  const swap=Math.floor(step)%2===1
  const left=swap?b:a, right=swap?a:b
  if(config.mode==='alternate')return [left,right]
  const ratio=ease(unit(step))
  return [blend(left,right,ratio),blend(right,left,ratio)]
}
