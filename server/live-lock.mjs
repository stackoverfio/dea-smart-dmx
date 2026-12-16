// Con Art-Net acceso restano bloccate solo le modifiche che cambiano dove e come escono i canali:
// patch (universo, indirizzo, profilo, modo, limiti assoluti), profili usati dal patch e destinazione Art-Net.
// Tutto il resto (fumo, libreria non usata, cambio show con lo stesso impianto) si può fare dal vivo.

/** @param {any} config @param {string} [projectId] */
export function outputKey(config,projectId=config.active) {
  const p=config.projects[projectId]
  const s=p.settings
  const used=new Set(p.patch.map(/** @param {any} f */f=>f.profile))
  return JSON.stringify([
    [s.ip,s.broadcast===true,s.rate,s.manualUnicast??null],
    p.patch.map(/** @param {any} f */f=>[f.id,f.universe,f.address,f.profile,f.mode,f.calibration?.limits??null])
      .sort(/** @param {any[]} a @param {any[]} b */(a,b)=>String(a[0]).localeCompare(String(b[0]))),
    config.fixtures.filter(/** @param {any} profile */profile=>used.has(profile.id))
      .sort(/** @param {any} a @param {any} b */(a,b)=>String(a.id).localeCompare(String(b.id)))
  ])
}

/** Show caricabili con Art-Net acceso: stesso patch e stessa destinazione dello show attivo. @param {any} config */
export function liveShows(config) {
  const current=outputKey(config)
  return Object.keys(config.projects).filter(id=>id===config.active||outputKey(config,id)===current)
}

/**
 * Motivo del rifiuto, o null se la nuova configurazione può essere applicata mentre Art-Net trasmette.
 * @param {any} previous @param {any} next @param {{restore?:boolean,recovery?:boolean}} [options]
 */
export function liveChangeError(previous,next,{restore=false,recovery=false}={}) {
  if(recovery&&(restore||next.active!==previous.active||outputKey(next)!==outputKey(previous)))
    return 'Annulla il ripristino prima di cambiare show, patch, limiti assoluti o destinazione Art-Net'
  if(outputKey(next)===outputKey(previous))return null
  return next.active!==previous.active
    ? 'Lo show scelto usa un patch o una destinazione Art-Net diversi: spegni Art-Net per caricarlo'
    : 'Spegni Art-Net prima di cambiare il patch, i limiti assoluti o la destinazione Art-Net'
}
