const scope=/** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self))
const cacheName='smart-dmx-shell-v93'
const shell=['/','/css/base.css','/css/shell.css','/css/pages.css','/css/responsive.css','/css/live-v2.css','/css/features.css','/app.mjs','/ui.mjs','/live.mjs','/live-v2.mjs','/beam-preview.mjs','/calibration.mjs','/group-zone.mjs','/pages.mjs','/patch-batch.mjs','/patch-dmx.mjs','/shows.mjs','/fixture-icons/beamz-mhl74.png','/fixture-icons/beamz-bt410-par.png','/fixture-icons/mac-mah-flat-par-7x12w.png','/icon.svg','/icon-192.png','/icon-512.png','/manifest.webmanifest']
shell.push('/pad-banks.mjs','/kiosk-keyboard.mjs','/live-performance.mjs','/live-test.mjs','/developer-settings.mjs','/fonts/inter-var.woff2','/fonts/barlow-semi-condensed-500.woff2','/fonts/barlow-semi-condensed-600.woff2','/dialog.mjs','/patch-drag.mjs','/color-palette.mjs','/stage-board.mjs','/show-wizard.mjs','/djlink-settings.mjs','/host-view.mjs',
  '/update-settings.mjs','/devices-settings.mjs','/pioneer-settings.mjs','/clock-settings.mjs','/pioneer-dj.svg','/controller-connection.mjs','/patch-actions.mjs','/wizard-actions.mjs','/calibration-actions.mjs','/settings-actions.mjs')
scope.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(shell))))
scope.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==cacheName).map(k=>caches.delete(k))))))
scope.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin||!shell.includes(new URL(e.request.url).pathname))return
  e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)))
})
