import { $,zoneLabel,button,field,select,toggle,slider,getProject,getMode,fixtureThumb,icon,escape } from './ui.mjs'
const bound=(v,a,b)=>Math.max(a,Math.min(b,v))
export const moving=s=>getProject(s).patch.filter(f=>getMode(s,f)?.channels.some(c=>c.kind==='pan'||c.kind==='tilt'))
export function calibrationGroups(s) {
  const fixtures=moving(s)
  return getProject(s).groups
    .map(g=>({...g,heads:fixtures.filter(f=>g.members.includes(f.id))}))
    .filter(g=>g.heads.length)
}
export function calibrationFixtures(s) {
  const fixtures=moving(s)
  const selected=new Set(s.calIds??[fixtures[0]?.id])
  return fixtures.filter(f=>selected.has(f.id))
}
export function toggleCalibrationSelection(selected,ids) {
  const next=new Set(selected)
  const remove=ids.every(id=>next.has(id))
  for(const id of ids)if(remove)next.delete(id)
  else next.add(id)
  return [...next]
}
export function startCalibration(s,fid=s.calLead) {
  const fixtures=calibrationFixtures(s)
  const f=fixtures.find(f=>f.id===fid)??fixtures[0]
  if(!f){s.cal=s.calLead=null;return null}
  const p=getProject(s)
  const key=p.zones.includes(s.cal?.zone)?s.cal.zone:p.zones[0]
  const shape=s.cal?.shape??'circle'
  s.calLead=f.id
  s.cal={id:f.id,zone:key,draft:structuredClone(f.calibration),undo:[],redo:[],symmetric:false,identify:true,
    shape,loopRunning:false,tool:'zone',dirty:false}
  s.cal.draft.zones[key]??=defaultZone(s.cal.draft.limits)
  return s.cal
}
const defaultZone=l=>({x:(l.xmin+l.xmax)/2,y:(l.ymin+l.ymax)/2,...l})
export const zoneCenter=z=>z.manualCenter?
  [bound(z.x,z.xmin,z.xmax),bound(z.y,z.ymin,z.ymax)]:
  [(z.xmin+z.xmax)/2,(z.ymin+z.ymax)/2]
function syncZoneCenter(z) {
  const [x,y]=zoneCenter(z)
  z.x=x;z.y=y
}
export function moveCalibrationCenter(c,x,y) {
  const z=c.draft.zones[c.zone], l=c.draft.limits
  if(z.manualCenter){
    z.x=bound(x,z.xmin,z.xmax);z.y=bound(y,z.ymin,z.ymax)
  }else{
    const [cx,cy]=zoneCenter(z)
    const dx=bound(x-cx,l.xmin-z.xmin,l.xmax-z.xmax)
    const dy=bound(y-cy,l.ymin-z.ymin,l.ymax-z.ymax)
    z.xmin+=dx;z.xmax+=dx;z.ymin+=dy;z.ymax+=dy
    syncZoneCenter(z)
  }
}
export function remember(c) {
  c.undo.push(structuredClone(c.draft))
  c.undo=c.undo.slice(-60); c.redo=[]; c.dirty=true
}
export function normalize(c) {
  const l=c.draft.limits
  l.xmin=Math.min(l.xmin,l.xmax); l.ymin=Math.min(l.ymin,l.ymax)
  for(const [key,z] of Object.entries(c.draft.zones)) {
    const previous=[z.xmin,z.xmax,z.ymin,z.ymax]
    z.xmin=bound(z.xmin,l.xmin,l.xmax); z.xmax=bound(z.xmax,z.xmin,l.xmax)
    z.ymin=bound(z.ymin,l.ymin,l.ymax); z.ymax=bound(z.ymax,z.ymin,l.ymax)
    const current=[z.xmin,z.xmax,z.ymin,z.ymax]
    if(key===c.zone||previous.some((value,i)=>value!==current[i]))syncZoneCenter(z)
  }
}
export function changeZone(c,name) {
  c.zone=name
  c.draft.zones[name]??=defaultZone(c.draft.limits)
}
const handles=['nw','n','ne','e','se','s','sw','w']
export const corners=(z,h)=>[h.includes('w')?z.xmin:h.includes('e')?z.xmax:(z.xmin+z.xmax)/2,
  h.includes('n')?z.ymin:h.includes('s')?z.ymax:(z.ymin+z.ymax)/2]
export function calibrationPathPoint(z,shape,phase) {
  const width=z.xmax-z.xmin, height=z.ymax-z.ymin
  const turn=phase-Math.floor(phase)
  if(shape==='square'){
    let distance=turn*2*(width+height)
    if(distance<width)return [z.xmin+distance,z.ymin]
    distance-=width
    if(distance<height)return [z.xmax,z.ymin+distance]
    distance-=height
    if(distance<width)return [z.xmax-distance,z.ymax]
    return [z.xmin,z.ymax-(distance-width)]
  }
  const angle=turn*2*Math.PI
  return [z.xmin+width*(1+Math.cos(angle))/2,z.ymin+height*(1+Math.sin(angle))/2]
}
export function calibrationLoopDuration(z,shape,maxSpeed) {
  const width=z.xmax-z.xmin, height=z.ymax-z.ymin
  const distance=shape==='square'?2*(width+height):Math.PI*Math.max(width,height)
  return Math.max(8000,1000*distance/(.7*Math.min(.24,maxSpeed)))
}
export function board() {
  const grid=Array.from({length:11},(_,i)=>'<path d="M'+i*60+' 0V400 M0 '+i*40+'H600"/>').join('')
  return '<svg id="xy" viewBox="-26 -26 652 452" preserveAspectRatio="none" role="img" aria-label="Area di calibrazione pan e tilt"><g class="xy-grid">'+grid+'</g>'+
    '<rect class="limits" id="xy-limits"/><rect class="creative" id="xy-creative"/>'+
    '<ellipse id="xy-circle" class="traj"/><rect id="xy-square" class="traj"/>'+
    '<g id="xy-handles">'+['n','e','s','w'].map(h=>'<line data-edge="'+h+'" data-handle="'+h+'"/>').join('')+
    handles.map(h=>'<g data-grip="'+h+'" data-handle="'+h+'"><circle class="xy-hit" r="8"/><circle class="xy-handle" r="7"/></g>').join('')+'</g>'+
    '<g id="xy-center" data-handle="center"><circle class="xy-hit" r="9"/><path d="M-14 0H14 M0 -14V14"/><circle r="9"/></g>'+
    '<circle id="xy-target" r="11"/><circle id="xy-now" r="6"/></svg>'
}
export function calibrationView(s) {
  const project=getProject(s), all=moving(s), fixtures=calibrationFixtures(s), groups=calibrationGroups(s)
  const c=fixtures.some(f=>f.id===s.cal?.id)?s.cal:startCalibration(s)
  const selected=new Set(fixtures.map(f=>f.id))
  const tile=(act,id,label,content,pressed,lead=false)=>'<button type="button" class="cal-tile'+(lead?' lead':'')+
    '" data-act="'+act+'" data-value="'+escape(id)+'" aria-pressed="'+pressed+'">'+content+'<strong>'+escape(label)+'</strong>'+
    (lead?'<small>Faro guida</small>':'')+'</button>'
  const groupTile=(id,label,heads)=>{
    const count=heads.filter(f=>selected.has(f.id)).length
    const state=count===0?'false':count===heads.length?'true':'mixed'
    return tile(id?'cal-add-group':'cal-add-all',id,label,icon('live',18),state)
  }
  const title='<div class="page-title"><h1>Calibrazione</h1></div>'
  if(!all.length)return title+'<p class="empty">Aggiungi una fixture con Pan o Tilt nel patch.</p>'
  const targets='<section class="panel cal-targets"><h2>Fari coinvolti <span>'+fixtures.length+' / '+all.length+'</span></h2>'+
    '<h3 class="cal-subhead">Gruppi <small>tratteggiato = scelto in parte</small></h3><div class="cal-tiles cal-groups" role="group" aria-label="Gruppi">'+groupTile('','Tutti i fari',all)+
    groups.map(g=>groupTile(g.id,g.name,g.heads)).join('')+'</div>'+
    '<h3 class="cal-subhead">Fari <small>bordo chiaro = scelto · barra ciano = faro guida</small></h3><div class="cal-tiles" role="group" aria-label="Fari">'+all.map(f=>tile('cal-add-fixture',f.id,f.name,
      fixtureThumb(s.config.fixtures.find(profile=>profile.id===f.profile)),String(selected.has(f.id)),c?.id===f.id)).join('')+'</div></section>'
  if(!c)return title+targets+'<p class="empty">Seleziona un faro o un gruppo per aprire l’editor.</p>'

  return title+targets+'<section class="panel xy-panel"><div class="cal-top">'+
    field('Faro guida',select('cal-fixture',c.id,fixtures.map(f=>[f.id,f.name])))+
    field('Zona',select('cal-zone',c.zone,project.zones.map(z=>[z,zoneLabel(z)])))+
    button('cal-full','Schermo intero',{className:'ghost'})+
    button('cal-save',icon('check',16)+(fixtures.length>1?' Salva zona per '+fixtures.length+' fari':' Salva questo faro'),{className:'primary',disabled:c.saving})+'</div>'+
    (fixtures.length>1?'<p class="empty">La zona e il centro si adattano ai limiti di ogni faro selezionato. Limiti e orientamento si salvano solo sul faro guida.</p>':'')+
    '<div class="xy-toolbar"><div class="row wrap" role="group" aria-label="Modifica nella griglia">'+
    button('cal-tool','Zona creativa',{value:'zone',className:'cal-edit'})+
    button('cal-tool','Limiti massimi',{value:'limits',className:'cal-edit'})+
    button('cal-tool','Disegna zona',{value:'draw',className:'cal-edit'})+'</div>'+
    '<div class="row wrap">'+button('cal-toggle','Isola faro',{className:'action'})+
    toggle('cal-identify',c.identify,'Bianco 50%')+toggle('cal-symmetric',c.symmetric,'Simmetrico')+'</div></div>'+
    '<p class="empty" id="cal-control-status" role="status"></p>'+
    board()+'<div class="xy-foot"><span><i class="legend-line"></i> Zona creativa</span><span><i class="legend-line absolute"></i> Limiti massimi</span>'+
    '<span><i class="xy-target-key"></i> Punto richiesto</span><span><i class="led"></i> Posizione DMX</span></div>'+
    '<p class="empty" id="cal-live-lock" hidden>Art-Net acceso: i limiti massimi si modificano ad Art-Net spento. La zona creativa resta modificabile.</p>'+
    '<div class="row wrap">'+field('Percorso',select('cal-shape',c.shape,[['circle','Cerchio'],['square','Quadrato']]))+
    button('cal-test','Avvia loop',{className:'action'})+button('cal-stop','Ferma loop',{className:'ghost'})+
    button('cal-center',c.draft.zones[c.zone].manualCenter?'Memorizza centro':'Sposta area qui',{className:'action'})+
    ['nw','n','ne','e','se','s','sw','w'].map((h,i)=>button('cal-corner',['↖','↑','↗','→','↘','↓','↙','←'][i],{value:h,title:'Prova estremo '+h})).join('')+'</div>'+
    '<div class="row wrap cal-history">'+button('cal-undo','Annulla',{disabled:!c.undo.length})+button('cal-redo','Ripeti',{disabled:!c.redo.length})+
    button('cal-copy','Copia')+button('cal-paste','Incolla',{disabled:!s.calClipboard})+'</div>'+
    '<details class="cal-more"'+(c.moreOpen?' open':'')+'><summary>Orientamento, movimento e zone</summary><div class="row wrap">'+
    toggle('cal.invertX',c.draft.invertX,'Inverti Pan')+toggle('cal.invertY',c.draft.invertY,'Inverti Tilt')+'</div>'+
    toggle('cal-manual-center',c.draft.zones[c.zone].manualCenter,'Centro indipendente')+
    '<p class="empty">Consente di spostare il punto di mira all’interno della zona.</p>'+
    '<div class="cal-orientation">'+slider('cal.rotation',c.draft.rotation,'Rotazione',-180,180,1,v=>v+'°')+
    slider('cal.maxSpeed',c.draft.maxSpeed,'Velocità massima',.01,2,.01,v=>v.toFixed(2)+'/s')+
    slider('cal.smoothing',c.draft.smoothing,'Smoothing',0,2,.01,v=>v.toFixed(2)+' s')+'</div>'+
    '<div class="row wrap">'+field('Nuova zona','<input id="new-zone" maxlength="96" placeholder="Nome zona">')+
    button('zone-add','Crea zona',{className:'action'})+'</div></details></section>'
}
export function drawCalibration(s) {
  const c=s.cal, svg=$('#xy')
  if(!c||!svg) return
  const control=s.calControl
  const label=control?'Riprendi show':'Isola faro'
  const button=$('[data-act=cal-toggle]'), message=$('#cal-control-status')
  if(button&&button.textContent!==label)button.textContent=label
  const text=control?.ready?'Faro isolato dallo show.':control?'Acquisizione controllo…':''
  if(message&&message.textContent!==text)message.textContent=text
  const identify=$('[data-field=cal-identify]')
  if(identify instanceof HTMLInputElement)identify.checked=c.identify
  const start=$('[data-act=cal-test]'), stop=$('[data-act=cal-stop]')
  if(start instanceof HTMLButtonElement)start.disabled=c.loopRunning||!s.online
  if(stop instanceof HTMLButtonElement)stop.disabled=!c.loopRunning
  const z=c.draft.zones[c.zone], l=c.draft.limits, x=v=>v*600, y=v=>v*400
  const live=s.status?.net.mode==='live', limits=c.tool==='limits'&&!live, region=limits?l:z
  const symmetric=$('[data-field=cal-symmetric]')
  if(symmetric instanceof HTMLInputElement)symmetric.disabled=limits
  const lock=$('#cal-live-lock')
  if(lock instanceof HTMLElement)lock.hidden=!live
  const undo=$('[data-act=cal-undo]'), redo=$('[data-act=cal-redo]')
  if(undo instanceof HTMLButtonElement)undo.disabled=!c.undo.length
  if(redo instanceof HTMLButtonElement)redo.disabled=!c.redo.length
  const save=$('[data-act=cal-save]')
  if(save instanceof HTMLButtonElement)save.disabled=Boolean(c.saving)
  svg.classList.toggle('editing-limits',limits)
  for(const tool of document.querySelectorAll('[data-act=cal-tool]')){
    if(tool instanceof HTMLButtonElement){
      tool.disabled=tool.dataset.value==='limits'&&live
      tool.setAttribute('aria-pressed',String(tool.dataset.value===(limits?'limits':c.tool==='draw'?'draw':'zone')))
    }
  }
  for(const [id,r] of [['limits',l],['creative',z],['square',z]]) {
    const node=$('#xy-'+id)
    for(const [key,v] of Object.entries({x:x(r.xmin),y:y(r.ymin),width:x(r.xmax-r.xmin),height:y(r.ymax-r.ymin)})) node.setAttribute(key,v)
  }
  for(const h of handles) {
    const [a,b]=corners(region,h), node=svg.querySelector('[data-grip='+h+']')
    node.setAttribute('transform','translate('+x(a)+' '+y(b)+')')
  }
  for(const [h,from,to] of [['n','nw','ne'],['e','ne','se'],['s','sw','se'],['w','nw','sw']]){
    const node=svg.querySelector('[data-edge='+h+']'), [a,b]=corners(region,from), [c,d]=corners(region,to)
    node.setAttribute('x1',x(a));node.setAttribute('y1',y(b));node.setAttribute('x2',x(c));node.setAttribute('y2',y(d))
  }
  $('#xy-center').setAttribute('display',limits?'none':'inline')
  const center=zoneCenter(z)
  $('#xy-center').setAttribute('transform','translate('+x(center[0])+' '+y(center[1])+')')
  const t=s.status?.fixture.find(f=>f.id===c.id)?.position
  const now=t??center
  $('#xy-now').setAttribute('cx',x(now[0])); $('#xy-now').setAttribute('cy',y(now[1]))
  const target=$('#xy-target')
  target.setAttribute('display',c.pointer?'inline':'none')
  if(c.pointer){target.setAttribute('cx',x(c.pointer[0]));target.setAttribute('cy',y(c.pointer[1]))}
  const circle=$('#xy-circle')
  circle.setAttribute('display',c.shape==='circle'?'inline':'none')
  $('#xy-square').setAttribute('display',c.shape==='square'?'inline':'none')
  circle.setAttribute('cx',x((z.xmin+z.xmax)/2));circle.setAttribute('cy',y((z.ymin+z.ymax)/2))
  circle.setAttribute('rx',x((z.xmax-z.xmin)/2));circle.setAttribute('ry',y((z.ymax-z.ymin)/2))
}
export function setHandle(c,h,rx,ry,origin=zoneCenter(c.draft.zones[c.zone])) {
  const l=c.draft.limits,z=c.draft.zones[c.zone]
  if(c.tool==='limits'&&handles.includes(h)){
    if(h.includes('w'))l.xmin=bound(rx,0,l.xmax)
    if(h.includes('e'))l.xmax=bound(rx,l.xmin,1)
    if(h.includes('n'))l.ymin=bound(ry,0,l.ymax)
    if(h.includes('s'))l.ymax=bound(ry,l.ymin,1)
    normalize(c)
    c.pointer=[bound(rx,l.xmin,l.xmax),bound(ry,l.ymin,l.ymax)]
    return
  }
  const x=bound(rx,l.xmin,l.xmax), y=bound(ry,l.ymin,l.ymax)
  const [cx,cy]=origin
  const symmetricExtent=(value,center,min,max)=>Math.min(Math.abs(value-center), center-min, max-center)
  if(h==='center')moveCalibrationCenter(c,x,y)
  if(h==='draw'){
    const dx=symmetricExtent(x,cx,l.xmin,l.xmax), dy=symmetricExtent(y,cy,l.ymin,l.ymax)
    z.xmin=cx-dx; z.xmax=cx+dx; z.ymin=cy-dy; z.ymax=cy+dy
  }else if(h!=='point' && h!=='center') {
    for(const {axis,low,high,value,center} of [
      {axis:'x',low:'w',high:'e',value:x,center:cx},
      {axis:'y',low:'n',high:'s',value:y,center:cy}
    ]){
      const min=axis+'min', max=axis+'max'
      if(c.symmetric&&(h.includes(low)||h.includes(high))){
        const edge=h.includes(low)?Math.min(value,center):Math.max(value,center)
        const half=symmetricExtent(edge,center,l[min],l[max])
        z[min]=center-half;z[max]=center+half
      }else if(h.includes(low))z[min]=bound(value,l[min],z[max])
      else if(h.includes(high))z[max]=bound(value,z[min],l[max])
    }
  }
  if(h!=='point')syncZoneCenter(z)
  c.pointer=h==='center'?[z.x,z.y]:[x,y]
}
