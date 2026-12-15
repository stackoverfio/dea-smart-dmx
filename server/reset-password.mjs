import { stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { openStorage } from './storage.mjs'

async function reset(args) {
  if(args.length && (args.length!==2 || args[0]!=='--data' || !args[1])) {
    throw new Error('Uso: node server/reset-password.mjs [--data cartella-dati]')
  }
  const database=resolve(args[1]??process.env.DMX_DATA??'data','controller.sqlite')
  const info=await stat(database).catch(error=>{
    if(error.code==='ENOENT')throw new Error('Database non trovato: '+database)
    throw error
  })
  if(!info.isFile())throw new Error('Percorso del database non valido')
  const storage=openStorage(database)
  try {
    console.log(storage.clearPassword()?'Password azzerata. Accedi con la chiave del server.':
      'Nessuna password impostata. Accedi con la chiave del server.')
  }finally{storage.close()}
}

try {await reset(process.argv.slice(2))}
catch(error){console.error(error.message);process.exitCode=1}
