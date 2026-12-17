// Riordino del Patch trascinando la maniglia di riga (dito o mouse). Le frecce nel menu di riga restano come alternativa.

/** @param {HTMLElement} root @param {(id:string,index:number)=>void} move */
export function bindPatchDrag(root,move) {
  /** @type {{id:string,pointer:number,row:HTMLTableRowElement,target:number|null}|null} */
  let drag=null
  const rows=()=>/** @type {HTMLTableRowElement[]} */ ([...root.querySelectorAll('tr[data-patch-row]')])
  function clear(){rows().forEach(row=>row.classList.remove('drop-before','drop-after','dragging'))}
  root.addEventListener('pointerdown',ev=>{
    const handle=ev.target instanceof Element?ev.target.closest('[data-patch-drag]'):null
    const row=handle?.closest('tr')
    if(!(handle instanceof HTMLElement)||!(row instanceof HTMLTableRowElement)||ev.button>0)return
    ev.preventDefault()
    handle.setPointerCapture?.(ev.pointerId)
    drag={id:handle.dataset.patchDrag??'',pointer:ev.pointerId,row,target:null}
    row.classList.add('dragging')
  })
  root.addEventListener('pointermove',ev=>{
    if(!drag||ev.pointerId!==drag.pointer)return
    const list=rows(), from=list.indexOf(drag.row)
    clear();drag.row.classList.add('dragging');drag.target=null
    const over=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('tr[data-patch-row]')
    if(!(over instanceof HTMLTableRowElement)||over===drag.row)return
    const box=over.getBoundingClientRect(), after=ev.clientY>box.top+box.height/2
    let index=list.indexOf(over)+(after?1:0)
    if(index>from)index--
    if(index===from)return
    over.classList.add(after?'drop-after':'drop-before')
    drag.target=index
  })
  const end=ev=>{
    if(!drag||ev.pointerId!==drag.pointer)return
    const {id,target}=drag
    drag=null;clear()
    if(ev.type==='pointerup'&&target!==null)move(id,target)
  }
  root.addEventListener('pointerup',end)
  root.addEventListener('pointercancel',end)
}
