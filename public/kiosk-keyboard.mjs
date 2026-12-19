// Solo il server può identificare la sessione kiosk. La preferenza resta nel suo profilo.
const preference='dea.kiosk.keyboard'
const modes={auto:'Automatica',always:'Sempre attiva',off:'Disattivata'}
function mode(){
  try{return localStorage.getItem(preference)??'auto'}catch{return 'auto'}
}

export function keyboardSettings(){
  return '<label class="field">Tastiera virtuale<select id="kiosk-keyboard-mode">'+
    Object.entries(modes).map(([id,label])=>'<option value="'+id+'"'+(id===mode()?' selected':'')+'>'+label+'</option>').join('')+
    '</select></label><p>In automatico si apre solo quando tocchi un campo di testo o numerico.</p>'
}

const letters=['qwertyuiopè','asdfghjklòà','zxcvbnmìùé']
const symbols=['!@#$%&*()=?','+-_/.,:;<>','[]{}|~^€£°',"'"+'"'+String.fromCharCode(92,96)]
const digits=['789','456','123','-0.']
const editable=el=>(el instanceof HTMLTextAreaElement||el instanceof HTMLInputElement&&
  ['text','password','number','search','email','tel','url'].includes(el.type))&&
  !el.readOnly&&!el.matches(':disabled')&&el.inputMode!=='none'

export function installKeyboard(app,isLocal){
  const board=document.createElement('section')
  board.id='kiosk-keyboard'
  board.setAttribute('aria-label','Tastiera virtuale')
  board.hidden=true
  document.body.append(board)
  let field=null, shifted=false, layout='abc', touchTarget=null

  function close(){
    field=null
    board.hidden=true
    app.style.removeProperty('--content-height')
  }
  function fit(){
    if(!field)return
    if(!field.isConnected||document.activeElement!==field)return close()
    app.style.setProperty('--content-height','calc(var(--viewport-height) - var(--safe-top) - var(--safe-bottom) - '+board.offsetHeight+'px)')
    field.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})
  }
  function draw(){
    board.replaceChildren()
    const numeric=layout==='num'
    board.classList.toggle('numeric',numeric)
    function row(){
      const line=document.createElement('div')
      board.append(line)
      return (label,action='',width=1)=>{
        const key=document.createElement('button')
        key.type='button'
        key.tabIndex=-1
        key.textContent=label
        key.dataset.key=action
        key.style.flexGrow=String(width)
        if(action==='shift')key.setAttribute('aria-pressed',String(shifted))
        line.append(key)
      }
    }
    const rows=numeric?digits:layout==='symbols'?symbols:['1234567890',...letters]
    for(const chars of rows){
      const add=row()
      for(const char of chars)add(shifted?char.toUpperCase():char)
    }
    const add=row()
    if(!numeric){
      add(layout==='symbols'?'ABC':'#+=','symbols',1.5)
      if(layout==='abc')add('⇧','shift',1.4)
      add('Spazio','space',4)
      if(field instanceof HTMLTextAreaElement)add('↵','newline')
    }
    add('⌫','delete',1.5)
    add('Invio','enter',2)
    fit()
  }

  // Il click arriva dopo il posizionamento del cursore, anche su un campo già attivo.
  document.addEventListener('pointerdown',ev=>{
    touchTarget=ev.pointerType==='touch'?ev.target:null
  },true)
  document.addEventListener('click',ev=>{
    const el=ev.target
    if(board.contains(/** @type {Node} */(el)))return
    if(!isLocal())return close()
    const enabled=mode()
    if(!(el instanceof HTMLInputElement||el instanceof HTMLTextAreaElement)||!editable(el)||el!==document.activeElement||enabled==='off'||enabled==='auto'&&touchTarget!==el)return close()
    field=el
    shifted=false
    layout=field.type==='number'||['numeric','decimal'].includes(field.inputMode)||
      ['settings.ip','settings.discovery'].includes(field.dataset.field)?'num':'abc'
    board.hidden=false
    draw()
  },true)
  document.addEventListener('change',ev=>{
    const el=ev.target
    if(el instanceof HTMLSelectElement&&el.id==='kiosk-keyboard-mode'){
      try{localStorage.setItem(preference,el.value)}catch{el.value=mode()}
    }
  },true)
  document.addEventListener('focusout',ev=>{
    if(ev.target===field)requestAnimationFrame(fit)
  })
  document.addEventListener('keydown',ev=>{
    if(field&&['Escape','Enter'].includes(ev.key))close()
  })
  window.addEventListener('resize',fit)
  window.addEventListener('blur',close)
  new MutationObserver(()=>{if(field&&!field.isConnected)close()}).observe(app,{childList:true})
  // Chromium mantiene selezione, undo, maxlength ed eventi input/change nativi anche per number.
  board.addEventListener('mousedown',ev=>ev.preventDefault())
  board.addEventListener('click',ev=>{
    const key=ev.target
    if(!isLocal())return close()
    if(!(key instanceof HTMLButtonElement)||!field||field!==document.activeElement||!editable(field))return
    const action=key.dataset.key
    if(action==='enter'){
      const input=field
      close()
      input.blur()
      return
    }
    if(action==='shift'){shifted=!shifted;draw();return}
    if(action==='symbols'){layout=layout==='abc'?'symbols':'abc';shifted=false;draw();return}
    if(action==='delete')document.execCommand('delete')
    else{
      document.execCommand('insertText',false,action==='space'?' ':action==='newline'?'\n':key.textContent)
      if(shifted){shifted=false;draw()}
    }
  })
}
