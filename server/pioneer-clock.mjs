const minimumLevel=.04
const switchMargin=.08

export function mixerLevels(values){
  if(values?.[17]===undefined||values[18]===undefined)return null
  const crossfade=values[11], assignments=[values[65],values[66]]
  const useCrossfader=crossfade!==undefined&&assignments.every(value=>[0,64,127].includes(value))
  const angle=(crossfade??0)/127*Math.PI/2
  return [17,18].map((control,index)=>{
    const side=assignments[index]
    const gain=useCrossfader&&side!==64?(side===0?Math.cos(angle):Math.sin(angle)):1
    return values[control]/127*gain
  })
}

export function mixerClockDeck(devices,levels,previous){
  if(!levels)return null
  const candidates=devices.filter(device=>levels[device.player-1]>=minimumLevel)
    .sort((a,b)=>levels[b.player-1]-levels[a.player-1])
  const first=candidates[0]
  if(!first)return null
  const current=candidates.find(device=>device.key===previous)
  return current&&levels[first.player-1]-levels[current.player-1]<switchMargin?current:first
}
