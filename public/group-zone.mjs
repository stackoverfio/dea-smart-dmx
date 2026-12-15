const clamp=(value,min,max)=>Math.max(min,Math.min(max,value))

// Map the guide's entire rectangle into the travel available on each axis.
export function transferGroupZone(source, target, key) {
  const from=source.zones[key], a=source.limits, b=target.limits
  const zone={}
  for(const axis of ['x','y']){
    const min=axis+'min', max=axis+'max'
    const span=a[max]-a[min]
    const map=value=>{
      if(a[min]===b[min]&&a[max]===b[max])return value
      const fraction=span>0?(value-a[min])/span:.5
      return clamp(b[min]+(b[max]-b[min])*fraction,b[min],b[max])
    }
    zone[min]=map(from[min])
    zone[max]=map(from[max])
    zone[axis]=from.manualCenter?clamp(map(from[axis]),zone[min],zone[max]):(zone[min]+zone[max])/2
  }
  if(from.manualCenter)zone.manualCenter=true
  return zone
}
