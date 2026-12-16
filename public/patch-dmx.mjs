import { $, button, escape, field, getMode, getProject, icon, input, select, sortedUnique } from './ui.mjs'

const slots=512, columns=16

export function dmxSegments(start,size) {
  const segments=[]
  let index=Math.max(1,start)
  const end=Math.min(slots,start+size-1)
  while(index<=end){
    const row=Math.floor((index-1)/columns)+1
    const column=(index-1)%columns+1
    const length=Math.min(end-index+1,columns-column+1)
    segments.push({row,column,length,address:index})
    index+=length
  }
  return segments
}

export function dmxDestination(fixtures,fixture,address) {
  if(!Number.isInteger(address)||address<1||address+fixture.size-1>slots){
    return {ok:false,reason:'Il blocco deve rimanere tra 1 e 512.'}
  }
  const end=address+fixture.size-1
  const conflict=fixtures.find(f=>f.id!==fixture.id && f.address<=end && f.address+f.size-1>=address)
  return conflict?{ok:false,reason:'Canali occupati da '+conflict.name+'.'}:{ok:true,end}
}

export function patchUniverse(s) {
  const universes=sortedUnique([0,...getProject(s).patch.map(f=>f.universe)])
  return {universes,universe:universes.includes(s.patchUniverse)?s.patchUniverse:universes[0]}
}

export function dmxFixtures(s,universe) {
  return getProject(s).patch.filter(f=>f.universe===universe).map(f=>{
    const mode=getMode(s,f)
    return {...f,size:mode.footprint,modeName:mode.name}
  }).sort((a,b)=>a.address-b.address)
}

/** Canali liberi di un universo, come intervalli [inizio, fine]. @param {{address:number,size:number}[]} fixtures */
export function freeRanges(fixtures) {
  const ranges=[]
  let next=1
  for(const f of [...fixtures].sort((a,b)=>a.address-b.address)){
    if(f.address>next)ranges.push([next,f.address-1])
    next=Math.max(next,f.address+f.size)
  }
  if(next<=slots)ranges.push([next,slots])
  return ranges
}

/** Verifica l'indirizzo del faro in modifica rispetto agli altri fari dello stesso universo. */
export function addressCheck(s,draft) {
  const mode=getMode(s,draft)
  const size=mode?.footprint??1, start=draft.address, end=start+size-1
  const others=dmxFixtures(s,draft.universe).filter(f=>f.id!==draft.id)
  const outside=!Number.isInteger(start)||start<1||end>slots
  const conflicts=others.filter(f=>f.address<=end&&f.address+f.size-1>=start)
  const free=freeRanges(others).find(([a,b])=>b-a+1>=size)
  return {size,start,end,outside,conflicts,others,firstFree:free?.[0]??null,ok:!outside&&!conflicts.length}
}

const bar=(start,size,className,title)=>'<i class="'+className+'" style="left:'+((start-1)/5.12)+'%;width:'+(size/5.12)+'%" title="'+escape(title)+'"></i>'
export function addressCheckView(s,draft) {
  const c=addressCheck(s,draft)
  const text=c.outside?'Il faro deve stare tra 1 e 512: con '+c.size+' canali l’ultimo indirizzo possibile è '+(slots-c.size+1)+'.':
    c.conflicts.length?'Sovrapposto a '+c.conflicts.map(f=>f.name+' ('+f.address+'–'+(f.address+f.size-1)+')').join(', ')+'.':
    'Canali '+c.start+'–'+c.end+' liberi.'
  return '<div class="patch-address-check'+(c.ok?'':' conflict')+'" id="patch-address-check" role="status">'+
    '<div class="patch-address-bar" aria-hidden="true">'+c.others.map(f=>bar(f.address,f.size,'',f.name+' · '+f.address+'–'+(f.address+f.size-1))).join('')+
    (c.outside?'':bar(c.start,c.size,'draft',draft.name??''))+'</div>'+
    '<small><strong>Universo '+escape(String(draft.universe))+' · '+c.start+'–'+c.end+'</strong> · '+c.size+' canali. '+escape(text)+
    (!c.ok&&c.firstFree?' Primo indirizzo libero: '+c.firstFree+'.':'')+'</small></div>'
}

const position=seg=>'grid-row:'+seg.row+';grid-column:'+seg.column+'/span '+seg.length
const label=f=>f.name+' · '+f.address+'–'+(f.address+f.size-1)
function segmentButtons(f,selected,blocked) {
  const tone=[...f.profile].reduce((sum,c)=>sum+c.charCodeAt(0),0)%5
  return dmxSegments(f.address,f.size).map((seg,i)=>
    '<div class="dmx-fixture tone-'+tone+(f.id===selected?' selected':'')+'" style="'+position(seg)+'" data-segment="'+escape(f.id)+'">'+
    '<button type="button" class="dmx-grab" data-act="dmx-select" data-value="'+escape(f.id)+
    '" data-dmx-grab="'+escape(f.id)+'" aria-label="'+escape(label(f))+
    '" title="'+escape(label(f))+'" '+(i?'tabindex="-1" ':'')+'aria-pressed="'+(f.id===selected)+'"><span>'+
    escape(i?'↳ '+f.name:f.name)+'</span></button>'+
    (!i&&seg.length>=3&&!blocked?button('patch-remove','×',{value:f.id,className:'dmx-segment-remove',title:'Rimuovi '+f.name}):'')+'</div>'
  ).join('')
}

export function dmxPatchView(s) {
  const {universes,universe}=patchUniverse(s)
  const fixtures=dmxFixtures(s,universe)
  const selected=fixtures.find(f=>f.id===s.dmxSelected)
  const blocked=s.status?.net.mode==='live'
  const used=fixtures.reduce((sum,f)=>sum+f.size,0)
  const grid=Array.from({length:slots},(_,i)=>
    '<span class="patch-dmx-slot" data-dmx-slot="'+(i+1)+'" style="grid-row:'+
    (Math.floor(i/columns)+1)+';grid-column:'+(i%columns+1)+'" aria-hidden="true">'+(i+1)+'</span>').join('')
  return '<section class="panel patch-dmx-panel" aria-label="Patch DMX">'+
    '<div class="patch-dmx-controls"><div class="patch-dmx-main">'+field('Universo',select('dmx-universe',universe,universes.map(u=>[u,'Universo '+u])))+
    '<div><strong>'+used+' / 512</strong><small>canali occupati</small></div></div>'+
    (selected?'<div class="patch-dmx-focus"><div><strong>'+escape(selected.name)+'</strong><small>'+
      escape(selected.modeName)+' · '+selected.size+' canali · '+selected.address+'–'+(selected.address+selected.size-1)+'</small></div>'+
      field('Indirizzo',input('dmx-address',s.dmxAddress??selected.address,'number','min="1" max="'+(513-selected.size)+'" step="1"'))+
      button('dmx-move','Sposta',{value:selected.id,className:'action',disabled:blocked})+
      button('patch-edit','Modifica',{value:selected.id,className:'ghost'})+
      button('patch-remove','Rimuovi',{value:selected.id,className:'danger',disabled:blocked,title:'Rimuovi '+selected.name})+'</div>':'')+
    '</div><div class="patch-dmx-hint" id="dmx-drop-status" role="status">'+
    (blocked?'Art-Net acceso: per spostare o rimuovere i fari spegni Art-Net.':'Trascina un blocco o selezionalo per impostare l’indirizzo.')+
    '</div><div id="patch-dmx-board" aria-label="Canali DMX da 1 a 512" data-universe="'+universe+'">'+grid+
    fixtures.map(f=>segmentButtons(f,selected?.id,blocked)).join('')+'</div>'+
    (fixtures.length?'<p class="patch-free"><strong>Canali liberi</strong> '+(freeRanges(fixtures).map(([a,b])=>
      '<span>'+a+(b>a?'–'+b:'')+' <small>('+(b-a+1)+')</small></span>').join('')||'nessuno')+'</p>':
      '<p class="empty">Nessun faro patchato in questo universo.</p>')+'</section>'
}

function addressAt(board,x,y) {
  const rect=board.getBoundingClientRect()
  if(x<rect.left||x>=rect.right||y<rect.top||y>=rect.bottom)return null
  return 1+Math.floor((x-rect.left)*columns/rect.width)+columns*Math.floor((y-rect.top)*(slots/columns)/rect.height)
}

export function bindDmxDrag(root,{getState,move,show}) {
  let drag=null, animation=0, suppressClick=false
  const removeGhost=board=>board.querySelectorAll('.dmx-ghost').forEach(el=>el.remove())
  function refresh(d) {
    const channel=addressAt(d.board,d.x,d.y)
    const address=channel===null?null:channel-d.offset
    if(d.address===address)return
    d.address=address
    d.result=address===null?{ok:false,reason:'Rilascia il blocco dentro la griglia.'}:dmxDestination(d.fixtures,d.fixture,address)
    removeGhost(d.board)
    if(address!==null){
      const ghost=dmxSegments(address,d.fixture.size).map(seg=>'<span aria-hidden="true" class="dmx-ghost'+
        (d.result.ok?'':' invalid')+'" style="'+position(seg)+'"></span>').join('')
      d.board.insertAdjacentHTML('beforeend',ghost)
    }
    const label=$('#dmx-drop-status',root)
    if(label){
      label.textContent=d.result.ok?d.fixture.name+' → '+address+'–'+d.result.end:d.result.reason
      label.classList.toggle('invalid',!d.result.ok)
    }
  }
  function frame() {
    animation=0
    const d=drag
    if(!d?.moved)return
    if(!d.board.isConnected){drag=null;return}
    const bounds=d.workspace?.getBoundingClientRect()
    if(bounds&&d.y>=bounds.top&&d.y<=bounds.bottom){
      const toTop=d.y-bounds.top,toBottom=bounds.bottom-d.y
      const step=toBottom<48?Math.ceil((48-toBottom)/4):toTop<70?-Math.ceil((70-toTop)/6):0
      if(step)d.workspace.scrollTop+=step
    }
    refresh(d)
    animation=requestAnimationFrame(frame)
  }
  function finish(ev,commit) {
    const d=drag
    if(!d||d.pointer!==ev.pointerId)return
    drag=null
    if(animation)cancelAnimationFrame(animation)
    animation=0
    if(!d.moved)return
    d.x=ev.clientX;d.y=ev.clientY
    if(commit&&d.board.isConnected)refresh(d)
    removeGhost(d.board)
    d.board.classList.remove('dragging')
    d.board.querySelectorAll('.drag-source').forEach(el=>el.classList.remove('drag-source'))
    const label=$('#dmx-drop-status',root)
    if(label&&d.board.isConnected){
      label.textContent='Trascina un blocco o selezionalo per impostare l’indirizzo.'
      label.classList.remove('invalid')
    }
    suppressClick=true
    setTimeout(()=>{suppressClick=false},400)
    if(!commit||!d.board.isConnected)return
    if(!d.result?.ok){show(d.result?.reason??'Destinazione non valida.',true);return}
    if(d.address!==d.fixture.address)move(d.fixture.id,d.address,d.revision)
  }
  root.addEventListener('pointerdown',ev=>{
    suppressClick=false
    if(drag&&!drag.board.isConnected)drag=null
    const target=ev.target.closest('[data-dmx-grab]')
    if(!target||!ev.isPrimary||ev.button!==0||drag)return
    const s=getState()
    if(s.status?.net.mode==='live')return
    const board=target.closest('#patch-dmx-board')
    const fixtures=dmxFixtures(s,Number(board.dataset.universe))
    const fixture=fixtures.find(f=>f.id===target.dataset.dmxGrab)
    const address=addressAt(board,ev.clientX,ev.clientY)
    if(!fixture||address===null)return
    target.setPointerCapture(ev.pointerId)
    drag={board,fixture,fixtures,workspace:board.closest('.workspace'),pointer:ev.pointerId,revision:s.revision,
      x:ev.clientX,y:ev.clientY,originX:ev.clientX,originY:ev.clientY,offset:address-fixture.address,moved:false}
  })
  root.addEventListener('pointermove',ev=>{
    const d=drag
    if(!d||d.pointer!==ev.pointerId)return
    d.x=ev.clientX;d.y=ev.clientY
    if(!d.moved && Math.hypot(d.x-d.originX,d.y-d.originY)>=6){
      d.moved=true
      d.board.classList.add('dragging')
      d.board.querySelectorAll('[data-segment="'+d.fixture.id+'"]').forEach(el=>el.classList.add('drag-source'))
      frame()
    }
    if(d.moved)ev.preventDefault()
  })
  root.addEventListener('pointerup',ev=>finish(ev,true))
  root.addEventListener('pointercancel',ev=>finish(ev,false))
  root.addEventListener('lostpointercapture',ev=>finish(ev,false))
  root.addEventListener('click',ev=>{
    if(suppressClick&&ev.target.closest('[data-dmx-grab]')){
      ev.preventDefault();ev.stopImmediatePropagation()
      suppressClick=false
    }
  },true)
}
