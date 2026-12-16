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
// Griglia del palco (12 colonne × 8 righe, come nella pagina Palco). I fari nella stessa cella contano come un solo punto.
export const STAGE_COLUMNS=12, STAGE_ROWS=8
const cell=(v,n)=>Math.min(n-1,Math.max(0,Math.floor(v*n)))
export const stageRow=f=>cell(f.y,STAGE_ROWS)
const stageColumn=f=>cell(f.x,STAGE_COLUMNS)
// Ordini orizzontali: calcolati dentro ogni riga, e tutte le righe girano in parallelo.
// Il punteggio usa il centro della colonna, così i fari nella stessa cella hanno lo stesso rango.
const center=f=>(stageColumn(f)+.5)/STAGE_COLUMNS
const rowOrders={
  'Left to Right': f=>center(f),
  'Right to Left': f=>-center(f),
  'Center Out': f=>Math.abs(center(f)-.5),
  'Outside In': f=>-Math.abs(center(f)-.5)
}
// Ordini davanti/dietro: un passo per riga occupata.
const depthOrders={
  'Front to Back': f=>-stageRow(f),
  'Back to Front': f=>stageRow(f)
}
const spatialOrders={...rowOrders,...depthOrders,'Radial': f=>Math.atan2(f.y-.5,f.x-.5)}
export const isSpatialOrder=order=>Object.hasOwn(spatialOrders,order)
// Rango in [0,1) e posizione intera (slot) di ogni faro; i punteggi uguali condividono lo stesso passo.
function steps(list,score,ranks,name){
  const values=[...new Set(list.map(score))].sort((a,b)=>a-b)
  for(const f of list){
    const slot=values.indexOf(score(f))
    const entry=ranks.get(f.id)
    entry[name]=slot/values.length
    entry.slots[name]=slot
  }
}
export function rankFixtures(list) {
  const count=Math.max(1,list.length)
  const ranks=new Map(list.map((f,i)=>[f.id,{Sync:0,Progressive:i/count,'Odd Even':i%2*.5,Mirrored:0,Random:hash(i),count,slots:{}}]))
  const rows=new Map()
  for(const f of list){
    const row=stageRow(f)
    if(!rows.has(row))rows.set(row,[])
    rows.get(row).push(f)
  }
  for(const [name,score] of Object.entries(rowOrders))for(const row of rows.values())steps(row,score,ranks,name)
  for(const [name,score] of Object.entries(depthOrders))steps(list,score,ranks,name)
  const radial=list.toSorted((a,b)=>spatialOrders.Radial(a)-spatialOrders.Radial(b))
  radial.forEach((f,i)=>{const entry=ranks.get(f.id);entry.Radial=i/count;entry.slots.Radial=i})
  return ranks
}
