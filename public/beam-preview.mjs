import { escape, getMode, getProject, icon } from './ui.mjs'

const minmax=(value,min,max)=>Math.max(min,Math.min(max,value))
const lerp=(a,b,t)=>a+(b-a)*t
const baseW=1000, baseH=516
const point=(x,depth)=>[500+x*(178+302*depth),175+294*depth]
const colorParts=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))
const paint=(rgb,a=1)=>'rgba('+rgb.map(Math.round).join(',')+','+a+')'
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
let surface=null, animation=0

function line(ctx,points,color,width=1) {
  ctx.beginPath()
  points.forEach(([x,y],i)=>i===0?ctx.moveTo(x,y):ctx.lineTo(x,y))
  ctx.strokeStyle=color
  ctx.lineWidth=width
  ctx.stroke()
}
function oval(ctx,x,y,radius,fill,aspect=.23) {
  ctx.beginPath()
  ctx.ellipse(x,y,radius,radius*aspect,0,0,Math.PI*2)
  ctx.fillStyle=fill
  ctx.fill()
}
function room(ctx) {
  const bg=ctx.createLinearGradient(0,0,0,baseH)
  bg.addColorStop(0,'#0c101b')
  bg.addColorStop(.63,'#181d29')
  bg.addColorStop(1,'#0d1018')
  ctx.fillStyle=bg
  ctx.fillRect(0,0,baseW,baseH)
  const left=point(-1.06,0), right=point(1.06,0)
  const floor=ctx.createLinearGradient(0,left[1],0,baseH)
  floor.addColorStop(0,'#1e2630')
  floor.addColorStop(1,'#131923')
  ctx.beginPath()
  ;[left,right,point(1.06,1.15),point(-1.06,1.15)].forEach(([x,y],i)=>i===0?ctx.moveTo(x,y):ctx.lineTo(x,y))
  ctx.fillStyle=floor;ctx.fill()
  for(let i=0;i<=12;i++){
    const x=(i-6)/6
    line(ctx,[point(x,0),point(x,1.15)],'#52627335')
  }
  for(const z of [0,.08,.17,.28,.4,.54,.71,.9,1.15]){
    line(ctx,[point(-1.06,z),point(1.06,z)],'#56667a45')
  }
  for(const x of [-1.06,1.06]){
    line(ctx,[[point(x,0)[0],18],point(x,0),point(x,1.15)],'#56667a50')
  }
}
function positions(f) {
  const depth=.06+f.y*.87, x=f.x*1.72-.86
  const [sx,sy]=point(x,depth)
  const height=f.kind==='wash'?76:123
  const source=[sx,sy-height-depth*25]
  return {source,depth,x,ground:[sx,sy]}
}
function beamStyle(profile,caps) {
  if(caps.has('smoke'))return 'smoke'
  if(caps.has('pan')||caps.has('tilt'))return profile?.category.toLowerCase().includes('spot')?'spot':'beam'
  if(['red','green','blue','white','amber','uv','dimmer','colorWheel'].some(c=>caps.has(c)))return 'wash'
  return 'none'
}
function mount(canvas) {
  const ctx=canvas.getContext('2d')
  if(!ctx)return null
  return {canvas,ctx,fixture:[],values:new Map(),last:0,show:false,width:0,height:0,ratio:0}
}
function sync(surface,s) {
  const p=getProject(s)
  surface.show=Boolean(s.status && !s.status.blackout)
  if(surface.project!==p || surface.profiles!==s.config.fixtures){
    surface.project=p
    surface.profiles=s.config.fixtures
    surface.fixture=p.patch.map(f=>{
      const caps=new Set(getMode(s,f)?.channels.map(c=>c.kind))
      const profile=s.config.fixtures.find(pr=>pr.id===f.profile)
      return {...f,kind:beamStyle(profile,caps)}
    }).sort((a,b)=>a.y-b.y)
  }
  const slots=new Map(s.status?.fixture.map(f=>[f.id,f]))
  const ids=new Set()
  for(const f of surface.fixture){
    ids.add(f.id)
    const v=slots.get(f.id)
    const target={pan:v?.position[0]??.5,tilt:v?.position[1]??.5,gain:surface.show?v?.intensity??0:0,
      rgb:colorParts(v?.color??'#e5ecee'),smoke:surface.show&&Boolean(v?.smoke)}
    const current=surface.values.get(f.id)
    if(current)current.target=target
    else surface.values.set(f.id,{...target,target})
  }
  for(const id of surface.values.keys())if(!ids.has(id))surface.values.delete(id)
}
function update(f,alpha,blackout) {
  f.pan=lerp(f.pan,f.target.pan,alpha)
  f.tilt=lerp(f.tilt,f.target.tilt,alpha)
  f.gain=blackout?0:lerp(f.gain,f.target.gain,alpha)
  f.rgb=f.rgb.map((v,i)=>lerp(v,f.target.rgb[i],alpha))
  f.smoke=f.target.smoke
}
function geometry(f,v,anchor) {
  const [sX,sY]=anchor.source
  const [x,y]=point(minmax(anchor.x*.4+(v.pan-.5)*5.5,-1.7,1.7),
    minmax(.57+anchor.depth*.27+(v.tilt-.5)*1.8,.12,1.35))
  const width=f.kind==='spot'?32:15
  const distance=Math.max(1,Math.hypot(x-sX,y-sY))
  const angle=[(y-sY)/distance,-(x-sX)/distance]
  const radius=width*(.72+(y-sY)/490)
  return {x,y,sX,sY,angle,radius}
}
function light(ctx,v,g) {
  const {x,y,sX,sY,angle,radius}=g
  const [dx,dy]=angle
  const rgb=v.rgb, gain=v.gain
  if(gain<.008)return
  const gl=ctx.createRadialGradient(x,0,0,x,0,radius*1.45)
  gl.addColorStop(0,paint(rgb,Math.min(.85,.72*gain)))
  gl.addColorStop(.46,paint(rgb,.27*gain))
  gl.addColorStop(1,paint(rgb,0))
  ctx.save()
  ctx.translate(0,y);ctx.scale(1,.29)
  oval(ctx,x,0,radius*1.45,gl,1)
  ctx.restore()
  const air=ctx.createLinearGradient(sX,sY,x,y)
  air.addColorStop(0,paint(rgb,Math.min(.88,.77*gain)))
  air.addColorStop(.39,paint(rgb,.42*gain))
  air.addColorStop(1,paint(rgb,.115*gain))
  ctx.beginPath()
  ctx.moveTo(sX-dx*2,sY-dy*2)
  ctx.lineTo(x-dx*radius,y-dy*radius)
  ctx.quadraticCurveTo(x,y+radius*.26,x+dx*radius,y+dy*radius)
  ctx.lineTo(sX+dx*2,sY+dy*2)
  ctx.closePath()
  ctx.fillStyle=air
  ctx.fill()
  line(ctx,[[sX,sY],[x,y]],paint(rgb,.32*gain),1+gain*2)
}
const lensRadius=anchor=>8+6*anchor.depth

function washGlow(ctx,v,anchor,faceScale) {
  if(v.gain<.008)return
  const [x,y]=anchor.source
  const radius=lensRadius(anchor)*(3.1+v.gain*4)
  ctx.save()
  ctx.translate(x,y)
  ctx.scale(1,faceScale)
  const glow=ctx.createRadialGradient(0,0,0,0,0,radius)
  glow.addColorStop(0,paint(v.rgb,.64*v.gain))
  glow.addColorStop(.24,paint(v.rgb,.44*v.gain))
  glow.addColorStop(.56,paint(v.rgb,.13*v.gain))
  glow.addColorStop(1,paint(v.rgb,0))
  oval(ctx,0,0,radius,glow,1)
  ctx.restore()
}

function washFace(ctx,v,anchor,faceScale) {
  const [x,y]=anchor.source
  const radius=lensRadius(anchor)
  const lit=v.gain>.008
  ctx.save()
  ctx.translate(x,y)
  ctx.scale(1,faceScale)
  oval(ctx,0,0,radius+2,'#67798b',1)
  oval(ctx,0,0,radius,'#101722',1)
  oval(ctx,0,0,radius*.79,lit?paint(v.rgb,.18+.35*v.gain):'#212b37',1)
  const leds=lit?v.rgb.map(channel=>lerp(83,lerp(channel,255,.32),Math.sqrt(v.gain))):[58,72,86]
  const dot=paint(leds)
  oval(ctx,0,0,radius*.18,dot,1)
  for(let i=0;i<6;i++){
    const angle=Math.PI*i/3
    oval(ctx,Math.cos(angle)*radius*.48,Math.sin(angle)*radius*.48,radius*.15,dot,1)
  }
  ctx.restore()
}

function hardware(ctx,item,faceScale) {
  const {f,v,anchor,g}=item
  const [x,y]=anchor.source, [gx,gy]=anchor.ground
  if(f.kind==='none')return
  line(ctx,[[gx,gy],[x,y]],'#7a8a9d44',1)
  if(f.kind==='smoke'){
    ctx.fillStyle='#414b5b'
    ctx.fillRect(gx-8,gy-6,16,6)
    if(v.smoke){
      const haze=ctx.createRadialGradient(gx,gy-17,0,gx,gy-17,58)
      haze.addColorStop(0,'#c7dce26b');haze.addColorStop(1,'#c7dce200')
      oval(ctx,gx,gy-17,57,haze,.6)
    }
    return
  }
  if(f.kind==='wash'){
    washFace(ctx,v,anchor,faceScale)
    return
  }
  const theta=Math.atan2(g.y-y,g.x-x)-Math.PI/2
  ctx.save()
  ctx.translate(x,y)
  ctx.rotate(theta)
  ctx.fillStyle='#101722'
  ctx.strokeStyle='#68798d'
  ctx.lineWidth=1.5
  ctx.beginPath()
  ctx.roundRect(-6,-8,12,17,3)
  ctx.fill();ctx.stroke()
  const lit=v.gain>.008
  if(lit){ctx.shadowBlur=12;ctx.shadowColor=paint(v.rgb);ctx.fillStyle=paint(v.rgb,.95)}
  else ctx.fillStyle='#566373'
  ctx.fillRect(-6,4,12,3)
  ctx.restore()
}
function draw(now) {
  animation=0
  if(!surface?.canvas.isConnected){surface=null;return}
  const {canvas,ctx}=surface
  const {width,height}=canvas.getBoundingClientRect()
  if(width<1||height<1)return
  const ratio=Math.min(2,window.devicePixelRatio||1)
  const dt=surface.last?now-surface.last:150
  surface.last=now
  if(width!==surface.width||height!==surface.height||ratio!==surface.ratio){
    canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio)
    Object.assign(surface,{width,height,ratio})
  }
  ctx.setTransform(canvas.width/baseW,0,0,canvas.height/baseH,0,0)
  room(ctx)
  const alpha=reduced.matches?1:1-Math.exp(-dt/92)
  const objects=surface.fixture.map(f=>{
    const v=surface.values.get(f.id)
    update(v,alpha,!surface.show)
    const anchor=positions(f)
    return {f,v,anchor,g:f.kind==='beam'||f.kind==='spot'?geometry(f,v,anchor):null}
  })
  const faceScale=(canvas.width/baseW)/(canvas.height/baseH)
  ctx.globalCompositeOperation='screen'
  for(const {f,v,g,anchor} of objects){
    if(g)light(ctx,v,g)
    if(f.kind==='wash')washGlow(ctx,v,anchor,faceScale)
  }
  ctx.globalCompositeOperation='source-over'
  for(const item of objects)hardware(ctx,item,faceScale)
  if(!reduced.matches && surface.show)animation=requestAnimationFrame(draw)
}
export function updateBeamPreview(s) {
  const canvas=document.querySelector('#beam-canvas')
  if(!(canvas instanceof HTMLCanvasElement)){
    if(animation)cancelAnimationFrame(animation)
    animation=0;surface=null
    return
  }
  if(surface?.canvas!==canvas)surface=mount(canvas)
  if(!surface)return
  sync(surface,s)
  if(!animation)animation=requestAnimationFrame(draw)
  const label=document.querySelector('#beam-blackout')
  if(label instanceof HTMLElement)label.hidden=surface.show
  const visitors=document.querySelector('#beam-count')
  if(visitors)visitors.textContent=String(s.status?.fixture.filter(f=>f.intensity>.01).length??0)
}
export function beamPreviewView(s) {
  const p=getProject(s)
  return '<div class="page-title"><div><h1>LiveSim</h1><p>'+escape(p.name)+' · Fasci in movimento</p></div>'+
    '<div class="title-actions"><a class="small-link" href="#'+s.desk.view+'">'+icon('live',16)+' Controllo live</a>'+
    '<a class="small-link" href="#simulator">'+icon('sim',16)+' Monitor DMX</a></div></div>'+
    '<section class="beam-preview" aria-label="Anteprima scenica dei fasci"><div class="beam-preview-top"><div><i class="led"></i><strong>USCITA MOTORE</strong></div>'+
    '<small>Fari accesi <span id="beam-count">0</span></small></div>'+
    '<div class="beam-room"><canvas id="beam-canvas" role="img" aria-label="Teste mobili con fasci colorati e PAR fissi rivolti verso la telecamera"></canvas>'+
    '<div id="beam-blackout" class="beam-blackout"><strong>Blackout attivo</strong><small>Usa il pulsante Blackout in alto per accendere i fari.</small></div></div></section>'+
    '<div class="beam-caption"><span><i class="beam-key narrow"></i> Beam</span><span><i class="beam-key spot"></i> Spot</span>'+
    '<span><i class="beam-key front"></i> PAR / fissi frontali</span><small>Posizioni da Stage e movimenti dal motore DMX. Proiezione indicativa.</small></div>'
}
