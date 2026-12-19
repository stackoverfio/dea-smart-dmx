export const paletteEffects=['Accent','Two Color','Color Chase','Color Bounce','Color Wave','Random Palette','Alternating','Fade']
export const spatialColorEffects=['Rainbow','Color Chase','Color Bounce','Color Wave','Alternating']

export function effectColorSlots(color,fx=color.fx) {
  const limit=['Two Color','Accent'].includes(fx)?2:color.palette.length
  return color.effectColors?.[fx]??Array.from({length:Math.min(limit,color.palette.length)},(_,index)=>index)
}

export function replacePalette(color,palette) {
  const next={...color,palette,solidIndex:0}
  const slots=new Map()
  palette.forEach((value,index)=>{
    const key=value.toLowerCase()
    if(!slots.has(key))slots.set(key,[])
    slots.get(key).push(index)
  })
  const mapped=color.palette.map(value=>slots.get(value.toLowerCase())?.shift())
  if(color.solidIndex!==undefined)next.solidIndex=mapped[color.solidIndex]??0
  if(color.effectColors){
    next.effectColors=Object.fromEntries(Object.entries(color.effectColors).map(([fx,indices])=>[
      fx,indices.map(index=>mapped[index]).filter(index=>index!==undefined)
    ]).filter(([,indices])=>indices.length))
  }
  return next
}
