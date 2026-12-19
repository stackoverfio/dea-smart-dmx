const path = {
  grid:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  trash:'M3 6h18m-2 0-1 14H6L5 6m4 0V3h6v3m-5 4v6m4-6v6',
  shows:'M3 7h18v13H3zm0 0 2-4 16 1m-15 8h5m-5 4h9',
  beam:'M3 9h6v6H3zM9 10l12-6v16L9 14m3-2h9', external:'M13 4h7v7m0-7L10 14m-1-8H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4',
  activity:'M2 12h5l3-8 4 16 3-8h5', temperature:'M10 14.8V5a2 2 0 0 1 4 0v9.8a4.5 4.5 0 1 1-4 0zM12 9v8m0 1h.01',
  live:'M3 16h3V8H3zm7 4h3V4h-3zm7-5h3V9h-3z',
  patch:'M7 3v4m10-4v4M5 7h14v4a7 7 0 0 1-14 0zm7 11v4',
  fixture:'M5 5h14v10H5zm2 10-3 5m13-5 3 5',
  target:'M12 2v5m0 10v5M2 12h5m10 0h5m-10-7a7 7 0 1 0 0 14 7 7 0 0 0 0-14z',
  stage:'M3 3h18v18H3zM3 9h18M9 9v12',
  smart:'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z',
  presets:'M6 3h9l3 3v15H6zm2 10h8m-8 4h8', settings:'M5 3v18m7-18v18m7-18v18M2 8h6m1 8h6m1-8h6',
  sim:'M3 5h18v13H3zm5 16h8m-4-3v3', clock:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4v6l4 2',
  bolt:'M13 2 4 14h7l-1 8 10-12h-8z', head:'M8 21h8M12 18v3M6 5v8a6 6 0 0 0 12 0V5M9 8h6v5a3 3 0 0 1-6 0z', par:'M4 8h9l5-3v14l-5-3H4zM8 16v5M5 21h6',
  ledbar:'M3 9h18v6H3zM7 9v6M11 9v6M15 9v6', laser:'M3 12h6M9 9h4v6H9zM13 12l8-7M13 12h8M13 12l8 7', reboot:'M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4', power:'M12 2v10m-5-7a9 9 0 1 0 10 0',
  move:'M2 12h20m-10-10v20M8 6l4-4 4 4m-8 12 4 4 4-4M6 8l-4 4 4 4m12-8 4 4-4 4',
  palette:'M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-4c-1-1 0-2 2-2h1c5 0 5-12-5-12zM7 11h.1m3-4h.1m5 1h.1m2 3h.1',
  dim:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2m10-7a3 3 0 1 0-6 0 3 3 0 0 0 6 0z',
  plus:'M12 4v16M4 12h16', left:'m15 5-7 7 7 7', right:'m9 5 7 7-7 7', circle:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  check:'m4 12 5 5L20 6', link:'M8 16l8-8m-5-1 2-2a4 4 0 0 1 6 6l-2 2m-4 4-2 2a4 4 0 0 1-6-6l2-2',
  menu:'M3 6h18M3 12h18M3 18h18',
  lock:'M6 11h12v10H6zm2 0V7a4 4 0 0 1 8 0v4', grip:'M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01', network:'M4 4h16v6H4zm0 10h16v6H4zM8 7h.01M8 17h.01', deck:'M3 5h18v14H3zm9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0 3.5v1',
  shield:'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', tablet:'M6 2h12v20H6zm5 17h2', download:'M12 3v12m-5-5 5 5 5-5M4 21h16', downbeat:'M19 4v16M15 12H4m4-4-4 4 4 4',
  sidebar:'M3 4h18v16H3zM9 4v16', terminal:'M3 4h18v16H3zM7 9l3 3-3 3M12 15h5', reset:'M4 10a8 8 0 1 1 1 7M4 5v5h5',
  smoke:'M3 8c3-4 5 4 9 0s6-4 9 0M3 13c3-4 5 4 9 0s6-4 9 0M3 18c3-4 5 4 9 0s6-4 9 0',
  eight:'M12 12c-3-7-10-7-10 0s7 7 10 0 10-7 10 0-7 7-10 0',
  horizontal:'M3 12h18M7 8l-4 4 4 4m10-8 4 4-4 4', vertical:'M12 3v18M8 7l4-4 4 4m-8 10 4 4 4-4',
  wave:'M2 12c3-9 7-9 10 0s7 9 10 0', fan:'M12 20 3 7l9 4 9-4-9 13M12 4v7',
  square:'M5 5h14v14H5z', diamond:'M12 3l9 9-9 9-9-9z', spiral:'M12 12a2 2 0 1 1 2 2 4 4 0 1 1-4-4 6 6 0 1 1 6 6 8 8 0 1 1-8-8',
  cross:'M4 4l16 16M20 4 4 20', lissajous:'M4 12C4 1 20 1 20 12S4 23 4 12s16-11 16 0S4 23 4 12',
  split:'M3 5h7v14H3zm11 0h7v14h-7z', rainbow:'M3 17a9 9 0 1 1 18 0M7 17a5 5 0 1 1 10 0M11 17a1 1 0 1 1 2 0',
  chase:'M2 8h13l-4-4m4 4-4 4M9 16h13l-4-4m4 4-4 4',
  bounce:'M3 17l5-9 5 9 5-9 3 5', shuffle:'M3 6h3c4 0 6 12 10 12h5m-4-4 4 4-4 4M3 18h3c2 0 3-2 4-4m4-4c1-3 2-4 4-4h3m-4-4 4 4-4 4',
  fade:'M3 19V5m0 14h18M6 17 10 13l4-5 5-3', alternate:'M3 8h7l-3-3m3 3-3 3m7 5h7l-3-3m3 3-3 3',
  pulse:'M2 15h5l4-9 3 12 3-5h5', off:'M5 12h14', solid:'M4 12h16', sparkle:'M12 2l2 7 7 3-7 2-2 8-2-8-7-2 7-3z', strobe:'M13 2L4 14h7l-1 8 9-12h-7z'
}
export const icon=(key,size=19)=>'<svg aria-hidden="true" viewBox="0 0 24 24" width="'+size+'" height="'+size+'" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+(path[key]??path.activity)+'"/></svg>'
export const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const $=(selector,root=document)=>root.querySelector(selector)
export const $$=(selector,root=document)=>[...root.querySelectorAll(selector)]
export const selected=(a,b)=>a===b?' selected':''
export const active=v=>v?' active':''
export const checked=v=>v?' checked':''
export const pct=v=>Math.round(v*100)+'%'
export const select=(key,value,list,attrs='')=>'<select data-field="'+escape(key)+'" '+attrs+'>'+list.map(i=>{
  const [v,label]=Array.isArray(i)?i:[i,i]
  return '<option value="'+escape(v)+'"'+selected(value,v)+'>'+escape(label)+'</option>'
}).join('')+'</select>'
export const button=(action,label,{value='',className='',disabled=false,title=''}={})=>'<button type="button" class="'+className+'" data-act="'+escape(action)+'" data-value="'+escape(value)+'" '+(disabled?'disabled ':'')+(title?'title="'+escape(title)+'"':'')+'>'+label+'</button>'
export const field=(label,content,classes='')=>'<label class="field '+classes+'"><span>'+label+'</span>'+content+'</label>'
export const input=(key,value,type='text',attrs='')=>'<input type="'+type+'" data-field="'+escape(key)+'" value="'+escape(value)+'" '+attrs+'>'
/** Con Art-Net acceso i campi che cambiano l'uscita restano visibili ma bloccati, con il motivo e il pulsante per spegnere. */
export const liveLock=(locked,content,what)=>locked?'<fieldset class="live-lock" disabled>'+content+'</fieldset>'+
  '<p class="live-lock-note" role="note"><span>Art-Net acceso: '+escape(what)+' si modifica ad Art-Net spento.</span>'+
  '<button type="button" class="ghost" data-act="artnet-toggle">Spegni Art-Net</button></p>':content
export const toggle=(key,on,label)=>'<label class="toggle"><input data-field="'+key+'" type="checkbox"'+checked(on)+'><span>'+label+'</span></label>'
export const slider=(key,value,label,min=0,max=1,step=.01,format=pct)=>'<label class="slider"><span>'+label+'<output>'+escape(format(value))+'</output></span><input type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'" data-field="'+key+'"></label>'
export const panel=(name,ico,content,tail='',cls='')=>'<section class="panel '+cls+'"><header class="panel-head"><h2>'+icon(ico)+escape(name)+'</h2>'+tail+'</header>'+content+'</section>'
export const chip=(act,txt,val,on,disabled)=>button(act,escape(txt),{value:val,className:'chip'+active(on),disabled})
export function readField(el) {
  if(el.type==='checkbox') return el.checked
  if(el.type==='number'||el.type==='range') return el.valueAsNumber
  if(el.multiple) return [...el.selectedOptions].map(o=>o.value)
  return el.value
}
// Scelta multipla a chip grandi: il select nascosto resta la fonte del valore, i chip lo comandano (vedi app.mjs).
export const multi=(key,values,list)=>'<div class="chip-multi"><select multiple hidden data-field="'+key+'">'+
  list.map(([id,n])=>'<option value="'+escape(id)+'"'+(values.includes(id)?' selected':'')+'>'+escape(n)+'</option>').join('')+'</select>'+
  '<div class="chip-row" role="group">'+list.map(([id,n])=>'<button type="button" class="chip" data-multi-opt="'+escape(id)+'" aria-pressed="'+values.includes(id)+'">'+
  escape(n)+'</button>').join('')+'</div></div>'
/** Nomi italiani degli effetti: un solo dizionario per Manuale, Smart Show e Preset. */
export const effectWords={Static:'Fermo',Circle:'Cerchio','Figure Eight':'Figura a otto','Horizontal Sweep':'Sweep X','Vertical Sweep':'Sweep Y',
  Wave:'Onda',Fan:'Ventaglio',Square:'Quadrato',Diamond:'Rombo',Spiral:'Spirale',Bounce:'Rimbalzo',Cross:'Croce',
  Solid:'Fisso','Two Color':'Due colori',Accent:'Accento',Rainbow:'Arcobaleno','Color Chase':'Sequenza','Color Bounce':'Rimbalzo',
  'Color Wave':'Onda colore','Random Palette':'Casuale',Alternating:'Alternato',Fade:'Dissolvenza',Pulse:'Impulso',Chase:'Sequenza',Sparkle:'Scintille',Strobe:'Strobo',Lissajous:'Lissajous','Beat Pulse':'Impulso a tempo','Random Smooth':'Casuale morbido',Random:'Casuale'}
export const effectLabel=name=>effectWords[name]??name
const zoneWords={Dancefloor:'Pista','Dance Floor':'Pista',Ceiling:'Soffitto',Stage:'Palco','DJ Booth':'Consolle DJ','Full Room':'Tutta la sala'}
/** Le zone di serie hanno un nome interno inglese: in interfaccia si mostrano in italiano. */
export const zoneLabel=name=>zoneWords[name]??name
export const beatIntervals = [[.125,'8 beat'],[.25,'4 beat'],[.5,'2 beat'],[1,'1 beat'],[2,'½ beat'],[4,'¼ beat'],[8,'⅛ beat']]
export const effects={
  move:['Static','Circle','Figure Eight','Horizontal Sweep','Vertical Sweep','Wave','Fan','Square','Diamond','Spiral','Bounce','Random Smooth','Cross','Lissajous'],
  color:['Solid','Two Color','Accent','Rainbow','Color Chase','Color Bounce','Color Wave','Random Palette','Alternating','Fade'],
  dim:['Off','Solid','Pulse','Beat Pulse','Chase','Strobe','Sparkle','Alternating','Random']
}
export const distributions=['Sync','Progressive','Mirrored','Odd Even','Center Out','Outside In','Left to Right','Right to Left',
  'Front to Back','Back to Front','Radial','Random']
export const capNames=['dimmer','shutter','strobe','red','green','blue','white','amber','uv','pan','panFine','tilt','tiltFine','movementSpeed','colorWheel','gobo','goboRotation','prism','prismRotation','focus','zoom','frost','smoke','special']
export const fixtureThumb=(profile,extra='')=>'<span class="fixture-thumb '+extra+'">'+(profile?.icon?
  '<img src="'+escape(profile.icon)+'" alt="" loading="lazy" decoding="async">':icon('fixture',22))+'</span>'
export const getMode=(s,f)=>s.config.fixtures.find(p=>p.id===f.profile)?.modes.find(m=>m.id===f.mode)
export const getProject=s=>s.config.projects[s.config.active]
export const sortedUnique=items=>[...new Set(items)].sort((a,b)=>a-b)
export const blankCalibration=(zones)=>({limits:{xmin:0,xmax:1,ymin:0,ymax:1},invertX:false,invertY:false,rotation:0,maxSpeed:.55,smoothing:.08,
  zones:Object.fromEntries(zones.map(z=>[z,{x:.5,y:.5,xmin:.35,xmax:.65,ymin:.35,ymax:.65}]))})

/** Icone dei gruppi: si scelgono nel Patch; senza scelta si deducono da tipo, contenuto e nome. */
export const groupIcons=[['head','Teste mobili'],['par','Fari fissi'],['ledbar','Barre LED'],['beam','Beam'],['strobe','Strobo'],
  ['laser','Laser'],['smoke','Fumo'],['sparkle','Effetti'],['stage','Palco'],['live','Gruppo']]
/** @param {any} s @param {string} id */
export function groupIcon(s,id){
  if(id==='all')return 'grid'
  const project=getProject(s), group=project.groups.find(g=>g.id===id)
  if(!group)return 'live'
  if(group.icon&&groupIcons.some(([key])=>key===group.icon))return group.icon
  if(group.automatic==='moving')return 'head'
  if(group.automatic==='fixed')return 'par'
  const members=project.patch.filter(f=>group.members.includes(f.id))
  if(members.length&&members.every(f=>getMode(s,f)?.channels.some(c=>c.kind==='smoke')))return 'smoke'
  const name=String(group.name).toLowerCase()
  return /fum|smoke|haze/.test(name)?'smoke':/test|mobil|moving|head/.test(name)?'head':/fiss|par\b|fixed/.test(name)?'par':
    /barr|bar\b/.test(name)?'ledbar':/strob/.test(name)?'strobe':/beam/.test(name)?'beam':/laser/.test(name)?'laser':'live'
}
