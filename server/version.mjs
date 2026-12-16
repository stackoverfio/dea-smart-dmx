// Versioni semver MAJOR.MINOR.PATCH con pre-release opzionale (es. 0.3.0-beta.1), senza metadati di build.
const pattern=/^v?(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})(?:-((?:0|[1-9]\d{0,7}|\d*[A-Za-z-][0-9A-Za-z-]{0,19})(?:\.(?:0|[1-9]\d{0,7}|\d*[A-Za-z-][0-9A-Za-z-]{0,19})){0,4}))?$/

export function parseVersion(value){
  const text=String(value??'')
  if(text.length>64)return null
  const match=pattern.exec(text)
  if(!match)return null
  return {core:match.slice(1,4).map(Number),pre:match[4]?match[4].split('.'):[]}
}

export const validVersion=value=>typeof value==='string'&&parseVersion(value)!==null
export const isPrerelease=value=>(parseVersion(value)?.pre.length??0)>0

// Precedenza semver: positivo se a è più recente di b; una pre-release precede la stabile omonima.
export function compareVersions(a,b){
  const left=parseVersion(a), right=parseVersion(b)
  if(!left||!right)return Number.NaN
  for(let i=0;i<3;i++)if(left.core[i]!==right.core[i])return left.core[i]-right.core[i]
  if(!left.pre.length||!right.pre.length)return right.pre.length-left.pre.length
  for(let i=0;i<Math.max(left.pre.length,right.pre.length);i++){
    const x=left.pre[i], y=right.pre[i]
    if(x===undefined||y===undefined)return x===undefined?-1:1
    if(x===y)continue
    const xn=/^\d+$/.test(x), yn=/^\d+$/.test(y)
    if(xn&&yn)return Number(x)-Number(y)
    if(xn!==yn)return xn?-1:1
    return x<y?-1:1
  }
  return 0
}

export const newerVersion=(tag,installed)=>compareVersions(tag,installed)>0
