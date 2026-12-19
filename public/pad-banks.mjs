// I primi otto slot di ciascun banco mantengono la numerazione degli show storici.
export const padBanks=[
  [0,1,2,3,4,5,6,7,16,17,18,19,20,21,22,23],
  [8,9,10,11,12,13,14,15,24,25,26,27,28,29,30,31]
]

export const defaultScene=preset=>Boolean(preset?.automatic||
  /^auto-moving(?:-\d+)?-move-(center|circle|sweep-x|sweep-y)$/.test(preset?.id??''))

export function modifiedName(original,used){
  for(let n=1;;n++){
    const suffix=(n===1?'':' '+n)+' (mod)'
    const name=original.slice(0,96-suffix.length).trimEnd()+suffix
    if(!used.has(name))return name
  }
}
