import { clamp } from './model.mjs'

const tau = Math.PI*2
export const mix = (a,b,t) => a+(b-a)*t
export const unit = p => ((p%1)+1)%1
export const ease = t => t*t*(3-2*t)
export const hash = n => unit(Math.sin(n*12.9898+78.233)*43758.5453)
const triangle = p => 1-4*Math.abs(unit(p)-.5)
const points = (p, loop) => {
  const pos=unit(p)*loop.length
  const i=Math.floor(pos)
  return loop[i].map((v,j)=>mix(v,loop[(i+1)%loop.length][j],pos-i))
}
export function trajectory(fx,p,rank=.5,index=0) {
  const a=p*tau, x=Math.cos(a), y=Math.sin(a)
  switch(fx) {
    case 'Circle': return [x,y]
    case 'Figure Eight': return [y,Math.sin(2*a)]
    case 'Horizontal Sweep': return [y,0]
    case 'Vertical Sweep': return [0,y]
    case 'Wave': return [y,Math.sin(a+rank*Math.PI)*.45]
    case 'Fan': return [(rank*2-1)*(.5+.5*y),y*.55]
    case 'Square': return points(p,[[-1,-1],[1,-1],[1,1],[-1,1]])
    case 'Diamond': return points(p,[[0,-1],[1,0],[0,1],[-1,0]])
    case 'Spiral': {const r=(1-Math.cos(a/3))*.5; return [x*r,y*r]}
    case 'Bounce': return [triangle(p),Math.abs(y)*2-1]
    case 'Random Smooth': {
      const i=Math.floor(p)+index*89
      const t=ease(unit(p))
      return [mix(hash(i),hash(i+1),t)*2-1,mix(hash(i+71),hash(i+72),t)*2-1]
    }
    case 'Cross': return points(p,[[-1,-1],[1,1],[0,0],[-1,1],[1,-1],[0,0]])
    case 'Lissajous': return [Math.sin(3*a+Math.PI/2),Math.sin(2*a)]
    default: return [0,0]
  }
}
function rotate(x,y,degrees) {
  const r=degrees*Math.PI/180
  return [x*Math.cos(r)-y*Math.sin(r), x*Math.sin(r)+y*Math.cos(r)]
}
export function mapMovement(x,y,cal,z) {
  const l=cal.limits
  if(!z) return [mix(l.xmin,l.xmax,.5),mix(l.ymin,l.ymax,.5)]
  ;[x,y]=rotate(x,y,cal.rotation)
  const scale=Math.max(1,Math.abs(x),Math.abs(y))
  x=x/scale*(cal.invertX?-1:1)
  y=y/scale*(cal.invertY?-1:1)
  return [clamp(z.x+x*(x>=0?z.xmax-z.x:z.x-z.xmin),l.xmin,l.xmax),
    clamp(z.y+y*(y>=0?z.ymax-z.y:z.y-z.ymin),l.ymin,l.ymax)]
}
export function effectPosition(m,p,rank,index,cal) {
  let [x,y]=trajectory(m.fx,p,rank,index)
  if(m.mirror || m.distribution==='Mirrored') x*=index%2?-1:1
  const rounded=[x,y].map(v=>mix(v,Math.sin(v*Math.PI/2),m.smooth))
  const [rx,ry]=rotate(rounded[0]*m.x,rounded[1]*m.y,m.rotation)
  return mapMovement(rx+m.offsetX,ry+m.offsetY,cal,cal.zones[m.zone])
}
export function slew(previous, target, limits, dt, maxSpeed, smoothing) {
  const alpha=smoothing>0 ? 1-Math.exp(-dt/smoothing) : 1
  return target.map((value,i)=>{
    const start=previous[i]
    const lo=i===0?limits.xmin:limits.ymin, hi=i===0?limits.xmax:limits.ymax
    const step=clamp((value-start)*alpha,-maxSpeed*dt,maxSpeed*dt)
    return clamp(start+step,lo,hi)
  })
}
const spatialOrders={
  'Left to Right': f=>f.x,
  'Right to Left': f=>-f.x,
  'Front to Back': f=>-f.y,
  'Back to Front': f=>f.y,
  'Center Out': f=>Math.abs(f.x-.5),
  'Outside In': f=>-Math.abs(f.x-.5),
  'Radial': f=>Math.atan2(f.y-.5,f.x-.5)
}
export const isSpatialOrder=order=>Object.hasOwn(spatialOrders,order)
export function rankFixtures(list) {
  const count=Math.max(1,list.length)
  const ranks=new Map(list.map((f,i)=>[f.id,{Sync:0,Progressive:i/count,'Odd Even':i%2*.5,Mirrored:0,Random:hash(i),count}]))
  for(const [name,score] of Object.entries(spatialOrders)){
    const ordered=list.toSorted((a,b)=>score(a)-score(b))
    ordered.forEach((f,i)=>{ranks.get(f.id)[name]=i/count})
  }
  return ranks
}
