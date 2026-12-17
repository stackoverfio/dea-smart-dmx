// Conferme e avvisi dentro l'app: scuri, con il verbo dell'azione, mai il confirm() bianco del sistema.
import { escape } from './ui.mjs'

/** @type {((value:boolean)=>void)|null} */
let pending=null

function dialogNode() {
  let node=document.getElementById('app-confirm')
  if(node instanceof HTMLDialogElement)return node
  node=document.createElement('dialog')
  node.id='app-confirm'
  node.className='app-confirm'
  node.setAttribute('aria-labelledby','app-confirm-title')
  node.addEventListener('cancel',ev=>{ev.preventDefault();settle(false)})
  node.addEventListener('click',ev=>{
    const target=ev.target instanceof Element?ev.target.closest('[data-confirm]'):null
    if(target)settle(target.getAttribute('data-confirm')==='yes')
  })
  document.body.append(node)
  return /** @type {HTMLDialogElement} */ (node)
}
function settle(value) {
  const done=pending
  pending=null
  const node=document.getElementById('app-confirm')
  if(node instanceof HTMLDialogElement&&node.open)node.close()
  done?.(value)
}

/**
 * Chiede conferma con un dialogo scuro. Restituisce true solo se si preme il pulsante dell'azione.
 * @param {string} message
 * @param {{title?:string,confirm?:string,cancel?:string,danger?:boolean}} [options]
 * @returns {Promise<boolean>}
 */
export function ask(message,options={}) {
  settle(false)
  const node=dialogNode()
  const title=options.title??'Confermi?'
  node.classList.toggle('danger',Boolean(options.danger))
  node.innerHTML='<h2 id="app-confirm-title">'+escape(title)+'</h2><p>'+escape(message)+'</p>'+
    '<div class="app-confirm-actions"><button type="button" data-confirm="no" autofocus>'+escape(options.cancel??'Annulla')+'</button>'+
    '<button type="button" data-confirm="yes" class="'+(options.danger?'danger':'primary')+'">'+escape(options.confirm??'Conferma')+'</button></div>'
  return new Promise(resolve=>{
    pending=resolve
    try {node.showModal()} catch {node.setAttribute('open','')}
  })
}
