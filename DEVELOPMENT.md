# Sviluppo e API

## OTA PC

La risposta di `GET /api/updates` e l’evento WebSocket `updates` riportano `platform`, il tag installato completo, il canale, lo stato e la release disponibile. Il controller verifica le 50 release più recenti di GitHub ogni 30 minuti. `POST /api/updates/check` anticipa il controllo con un intervallo minimo di 30 secondi. `PUT /api/updates/channel` salva `stable` o `beta`. `POST /api/updates` accetta il tag proposto e restituisce 202. Il motore blocca l’avvio di Art-Net e le prove del wizard durante il lavoro. La console PC rifiuta gli upload Pi e i downgrade.

Le operazioni di modifica richiedono la sessione Desktop locale. Il processo Windows lancia il setup dal percorso fisso solo dopo il codice di uscita 42 del controller e la chiusura del database.

Nel profilo Desktop e nell’azione save, separateDiscovery è un booleano. Con false il server imposta discovery uguale a output anche se il client invia un ID di ricerca diverso. Con true conserva la selezione indipendente. Se il flag manca nei vecchi profili, una discovery non vuota diversa da output attiva la scelta separata.

Per la build Desktop vedi [DESKTOP_ROADMAP.md](DESKTOP_ROADMAP.md). Il processo privato usa una porta loopback assegnata dal sistema. Dopo GET /health restituisce sul pipe di uscita una riga JSON con il campo desktop. È un URL riservato da usare una volta entro 60 secondi su /kiosk, da escludere dai log. La chiusura del pipe di ingresso avvia lo stesso arresto ordinato di SIGTERM. DMX_DESKTOP=1 richiede una scheda autorizzata nel worker.

Il ticket locale crea la sessione del Manager e rimanda a /desktop/. GET /desktop/state restituisce profilo hardware, indirizzo di ascolto, codice temporaneo se richiesto, stato motore, rete e sessioni. POST allo stesso percorso richiede origine locale, sessione di avvio e JSON. Le azioni sono save (control, output, discovery, pioneer e port), refresh, enable, disable, pair, scan (id e netmask), allow (anche target), deny. L’identificatore della scheda combina MAC e IPv4. Il comando interno desktopRoute è riservato. L’accesso LAN riusa /api/login e /ws e non può chiamare il Manager. Il campo desktop in hello vale local o lan solo su Desktop. La latenza mostrata per il dispositivo deriva dal ping del WebSocket già esistente ogni cinque secondi.

## Comandi Live 0.6.1-beta.1

POST /api/command accetta command.flashSeq facoltativo, intero positivo crescente per client WebSocket. Ogni pressione e rilascio flash avanza la sequenza. renew ripete il numero della pressione. Anche blackout, resetLive e liveTest con action stop avanzano il limite. Un flash duplicato o superato o un rinnovo con numero diverso riceve HTTP 200 con `{"ok":true,"ignored":true}`. I client precedenti possono omettere il campo.

Reset override usa releaseManual nella vista live2. I pad attivi e in coda, il master e i livelli di gruppo restano invariati.

Il report del motore espone flashes, il numero di impulsi del client osservati durante i frame del test. Il browser lo confronta con expectedFlashes. Il conteggio non conferma la ricezione ai fari. artnet.lastError è nullo se non ci sono stati errori durante il test.

- `node tools/soak-live.mjs` simula un’ora di motore senza attese reali.
- Per una prova in tempo reale impostare DMX_SOAK_SECONDS=300 ed eseguire `npm run e2e -- e2e/rapid.spec.mjs --project=desktop`. DMX_FULL_TEST=1 abilita anche il Test Live completo in simulazione.
- Il Test Live con uscita reale include otto lampi bianchi aggiuntivi a 130 BPM. Usare la simulazione per le prove automatiche.

## Telemetria incrementale 0.6.0-beta.2

GET /api/config annuncia stream=1. Il client apre /ws?live=REVISIONE con la revisione appena ricevuta. Il server include la configurazione in hello solo se nel frattempo è cambiata. Lo stato operativo è sempre incluso e la sequenza riparte da zero. /ws resta compatibile con le app precedenti.

Dopo hello il client invia ack:0. Ogni delta ha seq crescente, value con i campi di primo livello da sostituire e, se necessario, changes con coppie [indice, campi del faro]. Un cambio di struttura sostituisce fixture. In modalità detail:1 si aggiornano anche i dettagli del clock e del MIDI. Con dmx:1 i frame del monitor sono inclusi nel delta. Il client conferma con ack:N dopo aver applicato N. Senza conferma il server salta i campioni intermedi. Un salto di sequenza, un errore di applicazione o otto secondi senza stato o ping recente provocano una riconnessione. Il clock visivo viene riallineato ogni due secondi e ai cambi di tempo, fase o sorgente. Nessuna variazione al motore DMX.

GET /api/dev/diagnostics?client=ID restituisce anche link. Su Linux i campi dipendono da iw e ss e dai permessi del servizio. Segnale e contatori Wi-Fi sono mostrati solo per una stazione singola. I dati TCP riguardano il WebSocket della sessione richiesta. Un dato assente vale null.

Nel WebSocket il messaggio pong mantiene value e aggiunge queue opzionale. Per connessione, peak misura il massimo di writableLength in byte prima degli invii e drops conta i messaggi di testo scartati per pressione sulla coda. Non comprende i buffer TCP del sistema né gli aggiornamenti MIDI accorpati. Il pannello Prestazioni Live usa il campione più recente ricevuto durante la Live. I massimi HTTP e WebSocket sono tempi di andata e ritorno applicativi. I comandi ancora in corso all’uscita contano tra gli invii ma non tra le risposte.

Su Windows usa `npm.cmd` se PowerShell blocca `npm.ps1`. Su macOS/Linux sostituiscilo con `npm`.

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd run dev
```

`npm run check` esegue lint, typecheck e la suite Node come in CI. Il typecheck usa `tsconfig.json` (JS con JSDoc, opzioni rigide come `noImplicitReturns` e `noUnusedLocals`); le forme condivise di config, show, patch e profili stanno in `types/model.d.ts` e si importano con `/** @param {import('../types/model.js').Config} config */`. Durante lo sviluppo puoi eseguire un singolo file con `node --test test/live-safety.test.mjs`. La distribuzione serve i moduli ES direttamente. Gli stili stanno in `public/css/` (base, shell, pages, responsive, live-v2, features), caricati in quest'ordine da `index.html`: l'ordine conta per la cascata, quindi una regola nuova va nel file dell'area e un file nuovo va aggiunto anche alla cache di `sw.js`. `npm run build` resta un alias del controllo sintattico e degli asset PWA. I test HTTP/WS richiedono loopback TCP locale. Il test Art-Net di rete richiede UDP locale e la porta 6454 libera. La frequenza e i tick in ritardo compaiono nel Monitor DMX.

`npm run e2e` esegue i test dell’interfaccia in `e2e/` con Playwright (dipendenza solo di sviluppo). Ogni file avvia un controller in simulazione con il rig demo su porta libera e dati temporanei, accede con la chiave e prova il layout iPad orizzontale e desktop. Un errore JavaScript o una risposta HTTP 4xx/5xx dopo l’accesso fanno fallire il test. La prima volta installa il browser con `npx playwright install chromium`.

## Dipendenze e licenze

Node.js 24 LTS include SQLite, worker, TCP, TLS e UDP. L'applicazione non installa pacchetti npm a runtime. Node.js è distribuito con [licenza MIT e avvisi per i componenti inclusi](https://github.com/nodejs/node/blob/v24.x/LICENSE). [SQLite è di pubblico dominio](https://sqlite.org/copyright.html). La specifica [Art-Net 4 di Artistic Licence](https://art-net.org.uk/downloads/art-net.pdf) guida la serializzazione. Per lo stack preferito sono stati considerati [Axum MIT](https://docs.rs/crate/axum/latest/source/Cargo.toml), [Vue MIT](https://github.com/vuejs/core/blob/main/packages/vue/LICENSE) e la [compatibilità di Vite con Node](https://vite.dev/guide/). Lo stack consegnato è quello verificato nell’ambiente di sviluppo.

## Variabili d'ambiente

| Variabile | Default |
| --- | --- |
| `DMX_HOST` | `127.0.0.1` |
| `DMX_PORT` | `8080` |
| `DMX_DATA` | `data` rispetto alla directory corrente |
| `DMX_TLS_CERT` | Percorso PEM del certificato HTTPS, facoltativo |
| `DMX_TLS_KEY` | Percorso PEM della chiave HTTPS, facoltativo |

## HTTP e WebSocket

Il login restituisce un cookie di sessione. WebSocket e richieste mutanti del browser verificano la stessa origine. Le sessioni durano 24 ore e terminano al riavvio del server. Per le richieste JSON impostare `Content-Type: application/json`.

| Metodo e percorso | Contratto |
| --- | --- |
| GET /health | Stato minimale del worker |
| POST /api/login | `{key}` contiene la chiave del server o la password personale. |
| PUT /api/auth/password | `{current, password}`, con sessione attiva e riconferma di una credenziale. Restituisce solo `passwordConfigured`. |
| POST /api/logout | Termina la sessione e le sue connessioni |
| GET /api/devices | `{sessionDays,sessionDayOptions,devices}`. Ogni dispositivo ha `id` pubblico, `name`, `agent`, `ip`, `created`, `lastSeen`, `connections`, `current` e `password` (falso se entrato con la chiave del server). |
| PUT /api/devices/settings | `{sessionDays}` fra 1, 3, 7, 14 e 30. Le sessioni scadono dopo quei giorni senza uso e mai mentre il dispositivo è collegato. |
| PUT /api/devices/:id | `{name}` fino a 48 caratteri. |
| DELETE /api/devices/:id | Annulla la sessione e chiude le sue connessioni. |
| POST /api/devices/disconnect-others | Annulla tutte le sessioni tranne quella della richiesta. |
| POST /api/shows | `{action, revision, name?, id?}`. Le azioni `new`, `copy`, `save` e `load` creano, salvano o caricano uno show per revisione. |
| POST /api/shows, guided | `{action:"guided", revision, name, items:[{profile,mode,count,universe}], preview?, positions?:[{id,x,y}], pads?:[presetId]}`. Con `preview:true` restituisce patch, gruppi e preset proposti. Il salvataggio valida di nuovo l’assegnazione DMX, applica le coordinate e assegna i preset scelti a partire dal primo slot. Restituisce lo snapshot con `showId`. In simulazione attiva il nuovo show in blackout. Con Art-Net acceso lo salva come show inattivo. |
| POST /api/shows/test | `{action:"start" | "update" | "renew" | "stop", client, revision, items?, calibrations?, point?:{id,x,y}}`. Il patch viene calcolato sul server. La prova temporanea richiede lo show corrente in simulazione, usa il suo nodo Art-Net e si spegne alla disconnessione o se il client smette di aggiornarla. La creazione guidata accetta `calibrations`, indicizzate dagli ID del patch proposto. |
| GET /api/config | `{config, revision, desk, auth, hostControls, liveShows}`. `liveShows` elenca gli show caricabili con Art-Net acceso (stesso patch e stessa destinazione dello show attivo). |
| PUT /api/config | Sostituzione atomica con `{config, revision}`; rifiuta una revisione obsoleta. Con Art-Net acceso rifiuta solo i cambi di patch, profili usati, limiti assoluti e destinazione Art-Net (`server/live-lock.mjs`); durante il ripristino rifiuta anche cambio e ricarica dello show. |
| POST /api/patch-batch | `{revision, universe, items:[{profile, mode, count}], commit}`. Con `commit:false` restituisce l’anteprima. Con `commit:true` ricalcola e salva l’intero batch sulla stessa revisione. |
| POST /api/auto-address | `{fixture}`, restituisce `{address}` |
| POST /api/fixture-import | `{format, value, manufacturer?}`, restituisce profilo e avvisi |
| GET /api/status | Ultimo frame di telemetria. `djLink` espone interfacce USB Ethernet, stato del ricevitore, link, contatori UDP per porta e sorgenti osservate. Le sorgenti espongono `playing`, `sync`, `onAir`, origine e validità del BPM, contatori per deck e intervalli corretti per il pitch. `mixerOnAir` elenca i canali segnalati dal mixer o vale `null` quando il dato è assente. `clock.source` è `djlink` mentre il motore usa il BPM esterno. `net.warning` contiene l'avviso di uscita in Live (porta non aperta o nodo che non risponde), vuoto se tutto è regolare. `fault` vale `null` o riporta l'ultimo errore del motore con `active:true` mentre il blackout di sicurezza è agganciato. |
| POST /api/host/terminal | Solo dalla sessione dello schermo locale (kiosk, da 127.0.0.1): crea `/run/smart-dmx-power/terminal`, che `smart-dmx-terminal.path` trasforma in `chvt 2`. L’hello del WebSocket ha `local:true` per quella sessione. |
| GET /api/updates | Versione installata (`prerelease` se è una beta), `channel` (`stable` o `beta`), rete di aggiornamento, release rilevata per il canale e stato dell’installazione. |
| PUT /api/updates/channel | `{channel:"stable" \| "beta"}`. Salva il canale sul Pi (`ota-channel.json` nella cartella dati) e ripete la verifica su GitHub. Stabile considera solo release normali con tag `vX.Y.Z`; Beta anche le *pre-release* `vX.Y.Z-beta.N`, con precedenza semver. Rifiutato durante un’installazione. |
| POST /api/updates | Accoda l’installazione con il corpo JSON `{"tag":"v0.2.1"}`, oppure `{"sha256":"…"}` per il pacchetto caricato. Un tag preso da `releases` (elenco del canale, dalla più recente, senza la versione installata) si installa anche se non è l’ultima; se è precedente serve `older:true`. L’installatore rilegge quella release da GitHub (`pick` nella richiesta) e ne verifica lo SHA-256. Richiede Art-Net spento e wizard senza prova attiva. Risponde con HTTP 202. |
| PUT /api/updates/package | Carica `Installa-Smart-DMX-Raspberry.sh` come `application/octet-stream` (massimo 16 MB, `Content-Length` obbligatorio). L’intestazione facoltativa `X-Installer-Sha256` deve coincidere con il file. Il server controlla formato, archivio, `package.json` e versione non precedente (semver, beta comprese), poi restituisce lo stato con `upload`. Rifiutato con Art-Net acceso. |
| DELETE /api/updates/package | Scarta il pacchetto caricato e non ancora installato. |
| GET /api/host | Ultimo campione di CPU, temperatura, RAM, disco dati, uptime e rete. Il campione arriva anche nei messaggi WebSocket `hello.host` e `host`, separatamente dai frame DMX. Le interfacce espongono `role` e `eligible` per il selettore Pro DJ Link. |
| POST /api/host/power | `{action:"poweroff" \| "reboot", confirm:true}`. Su Raspberry Pi accoda un comando systemd e risponde con HTTP 202. |
| PUT /api/host/recovery | `{enabled, confirm?}`. Richiede `confirm:true` per consentire il ripristino automatico sul Pi e restituisce `hostControls`. |
| POST /api/host/recovery/cancel | Annulla l’attesa del nodo. `status.recoveryPending` indica quando il ripristino sta aspettando la conferma degli universi. |
| PUT /api/live-desk | `{client, view, revision}` trasferisce il controllo a `live` o `live2`. Restituisce la vista e la revisione correnti. Una revisione obsoleta durante il trasferimento restituisce 409. |
| GET /api/dev/diagnostics | Diagnostica per Impostazioni → Sviluppatore: `version`, `node`, `uptime` del processo (s), `memory` (`rss`, `heapUsed`, `heapTotal`), `eventLoop` (`mean`, `p99`, `max` in ms dall’ultima lettura), `clients`, `sessions`, `desk` e `logs` (ultimi 100 eventi del journal, compresi `live_test` ed `engine` del worker). |
| POST /api/command | `{client?, view?, deskRevision?, command:{type,...}}`. La vista e la revisione devono corrispondere al controllo attivo. La UI chiama **Manuale** la vista `live` e **Live** la vista `live2`. Le richieste dei client precedenti senza questi campi sono interpretate come Manuale. |
| GET /ws | Upgrade autenticato. Riceve `hello` con ID, configurazione e stato, poi `status`, `config` e `desk`. |

Il WebSocket invia lo stato OTA in `hello.updates` e nelle successive notifiche `updates`. Il server pubblica una richiesta atomica nella cartella dati. L’unità systemd verifica di nuovo la release pubblica, scarica tramite `sdmx-update` e passa lo SHA-256 all’aggiornatore Raspberry. Con `source:"file"` l’unità legge `ota-upload.sh` dalla cartella dati senza seguire link, ne ricalcola lo SHA-256, ricontrolla archivio e versione e installa una copia privata con lo stesso aggiornatore, che mantiene backup e ripristino.

Il WebSocket invia l’ingresso e i valori MIDI in `hello.pioneerMidi` e nelle notifiche `pioneerMidi`. Il campo facoltativo `projects[id].djLink.midiInput` conserva la porta selezionata tramite il nome ALSA. `projects[id].djLink.follow` vale `true` quando in Impostazioni → Clock la sorgente è Pioneer; `music.source` resta la sorgente interna di riserva. Con `djLink.player` pari a 0 (Automatico) i fader MIDI scelgono il deck quando l’ingresso è attivo. `djLink.midiClock` è ancora accettato e salvato per compatibilità, ma non cambia più il comportamento. `djLink.selectedByMidi` indica quando il MIDI ha scelto la sorgente corrente. Se i beat Pioneer cessano con la sorgente Pioneer attiva, `clock.source` diventa `held`: il clock tiene l’ultimo BPM finché arriva un TAP, un BPM manuale o il segnale torna.

`projects[id].djLink.interfaceMac` identifica l’adattatore Pioneer dopo un cambio del nome Linux. Salvare la scheda Pioneer registra il MAC per le configurazioni precedenti. Sul WebSocket il Monitor DMX invia `dmx:1` per ricevere le notifiche `dmxFrames` e `dmx:0` quando cambia pagina. Se `hello` contiene `ping:true`, il client invia `ping:<n>` ogni 2 s e il server risponde subito con `{type:'pong',value:'<n>'}` per misurare la latenza. Dopo `POST /api/host/power` il server invia `hostPower` con `{action}` a tutti i client, che mostrano la schermata di riavvio o spegnimento invece di quella di connessione persa. Il comando `{type:'liveTest',action:'start'|'renew'|'stop',reason?}` richiede un client WebSocket: `start` salva lo stato Live con `captureRecovery()` e risponde `{live,rate}`; il client rinnova ogni secondo e il lease scade dopo 4 s. `stop` restituisce `report` (`frames` con `target`, `average`, `jitter`, `p95`, `p99`, `maxGap`, `late`, `missed`, `rate`; `artnet` con pacchetti ed errori del periodo; `commands`, `faults`, `restored`). Lo stato si ripristina anche a lease scaduto, disconnessione, cambio di controllo o spegnimento; `status.liveTest` vale `{client}` durante il test. `/api/status` conserva i frame. Con `?frames=0` restituisce la sola telemetria.

Il logo Pioneer DJ identifica la console nel pannello Impostazioni. [Fonte del logo](https://commons.wikimedia.org/wiki/File:Pioneer_DJ_logo.svg)

Esempi dei campi di `command` con cookie e origine appropriati.

```json
{"type":"blackout","value":true}
{"type":"master","value":0.65}
{"type":"bpm","value":124}
{"type":"tap"}
{"type":"discoverArtNet","broadcast":"10.20.30.255"}
{"type":"calibration","action":"start","fixture":"fixture-id","x":0.5,"y":0.5,"identify":false}
{"type":"groupColor","value":{"enabled":true,"groupA":"beam","groupB":"wash","mode":"alternate","beats":4,"colorA":"#56e8b3","colorB":"#8c68ff","dimMode":"beat","dimBeats":1,"depth":0.8}}
{"type":"groupColor","value":null}
{"type":"preset","id":"preset-id","groups":["beam","spot"]}
{"type":"livePad","slot":0,"project":"show-id"}
{"type":"cancelLivePad"}
{"type":"releaseLayer","key":"color","groups":["beam"]}
```

Il parametro facoltativo `part` del comando `groupColor` vale `color` o `dim`. Con `part`, `value` contiene i campi della sola scheda, inclusi `groupA` e `groupB`, oppure vale `null` per fermarla. Il motore conserva la fase dell’altra scheda. Nello stato aggregato i gruppi dimmer sono `dimGroupA` e `dimGroupB`. Se assenti usano la coppia originale. Senza `part` il comando sostituisce entrambe le schede. L’effetto singolo `Accent` usa i primi due colori selezionati e avanza di un faro per passo.

Nel comando `groupColor`, `mode` accetta `split`, `alternate`, `crossfade`, `wave`, `accent`, `rainbow` e `keep`. Il campo facoltativo `dimMode` accetta `keep` (predefinito), `pulse`, `beat`, `alternate` e `crossfade`. Almeno un effetto deve essere diverso da `keep`. Gli intervalli `beats` e `dimBeats` (predefinito 1) sono indipendenti e valgono 1, 2, 4, 8 o 16 beat. La profondità `depth` varia da 0 a 1 (predefinito 1) e determina l’attenuazione massima del dimmer Live. Le luci condivise seguono A. Il valore nullo ferma entrambi gli effetti.

Per i nuovi show, `djLink.interface` può valere `auto-xdj` per scegliere l’unica Ethernet USB Pioneer idonea. Una porta salvata per MAC ha precedenza. La telemetria Linux espone `ifindex` per distinguere una riconnessione USB a nome invariato. La perdita del tempo Pioneer ripristina la sorgente interna fino a quando torna un tempo valido.

I tre comandi Live V2 richiedono un client WebSocket e la vista `live2` attiva. Ogni show può avere `livePads` con fino a 32 elementi `{slot,name,timing,entries:[{preset,group,keys?}]}`. Il wizard assegna i pad nell’ordine visivo dei banchi, senza spostare gli slot degli show esistenti. Gli slot da 0 a 7 e da 16 a 23 compongono il banco 1, quelli da 8 a 15 e da 24 a 31 il banco 2. Il valore di `timing` è 0 per il richiamo immediato, 1 per il beat successivo e 4 per la misura successiva. `keys` seleziona un sottoinsieme dei layer del preset fra `color`, `dim`, `move` e `optics`. I pad salvati senza `keys` richiamano tutti i layer del preset. La dissolvenza si applica ai layer richiamati nei gruppi assegnati. Le due assegnazioni di uno stesso pad vengono eseguite nello stesso tick, nell’ordine salvato. La telemetria indica `queuedPad` e `livePad`. Cambiare vista rilascia i momentanei e cancella un pad in attesa.

Il comando `discoverArtNet` avvia una ricerca locale di tre secondi e risponde con `{ok:true}` quando la accetta. `net.discovery` nella telemetria espone `running`, `error`, `broadcasts` e `nodes`. I nodi riportano nome, indirizzo IPv4, universi, indice di binding e broadcast da configurare. In simulazione il socket si chiude al termine della ricerca.

Il campo facoltativo `mode` sul pad vale `toggle` o `flash`. Un pad senza campo usa `toggle`. Un secondo `livePad` sullo stesso slot disattiva il pad o annulla il richiamo in attesa. I pad Flash usano `livePad` con `phase` pari a `press`, `renew` o `release` e lo stesso `pressId` per tutta la pressione. Partono subito e si rilasciano al termine del lease di 700 ms se il client smette di rinnovarlo. La telemetria `activePads` elenca i pad attivi. Il richiamo mantiene i layer precedenti disponibili per il ripristino al rilascio. `Salva show attivo` acquisisce il contributo dei pad toggle, lasciando fuori le pressioni Flash.

Il campo facoltativo `shortcut` è una lettera maiuscola da A a Z o una cifra da 0 a 9. È unico nello show. La barra spaziatrice è riservata al fumo e il server elimina le precedenti assegnazioni `Space` dei pad. La PWA usa gli stessi comandi `smoke` e `renew` per tastiera e touch. `Delete` è riservato al Reset master. `Escape` e il pulsante Blackout usano `{type:"blackout", action:"toggle"}` per invertire lo stato nel motore. I client possono anche impostarlo direttamente con `value` booleano.

Ogni assegnazione del pad può avere un campo facoltativo `layer` con i controlli locali. Questi valori hanno precedenza sui layer del preset associato e possono aggiungere un layer alla selezione `keys`. La modifica ha effetto dal prossimo richiamo. Il preset di libreria resta disponibile come sorgente per gli altri pad.

Il comando `calibration` richiede un client WebSocket e l'ID del faro. `start` prende il controllo esclusivo di una testa. `move` aggiorna posizione e Identify, `renew` rinnova il controllo per 2,6 secondi e `release` fa rientrare il faro nello show. Il motore mantiene il blackout e i limiti di movimento anche durante la calibrazione.

Le zone di calibrazione accettano il campo facoltativo `manualCenter`. L'editor usa il centro geometrico durante il ridimensionamento e il salvataggio. Con `manualCenter: true` mantiene l'ancora `x,y` entro il rettangolo. Il motore continua a usare le coordinate `x,y` salvate anche negli show precedenti.

Il layer colore supporta `solidIndex`, indice facoltativo a base zero del campione da usare con `fx: "Solid"`. Il valore predefinito è il primo campione. Il campo facoltativo `effectColors` associa ciascun effetto compatibile a una lista ordinata e senza duplicati di indici a base zero nella palette. Le liste contengono almeno un indice. `Two Color` ne accetta al massimo due. Se manca una lista, l’effetto usa i campioni nell’ordine della palette. `Two Color` usa i primi due.

Il campo facoltativo `color.distribution` usa gli stessi valori di `dim.distribution`, compresi `Front to Back` e `Back to Front`. Gli effetti spaziali seguono le coordinate Stage dei fari nel gruppo a cui è assegnato il layer. I nuovi show iniziano con `Left to Right` per colore e dimmer. Un layer colore salvato senza distribuzione mantiene `Progressive`, pari all’ordine nel patch.

Il layer colore supporta anche `emitter` facoltativo con i valori `white`, `amber` e `uv`. Il motore usa il solo canale dedicato sulle fixture compatibili, insieme al dimmer corrente. Le fixture prive di quel canale continuano a usare la palette e l'effetto. I giochi A/B mantengono la precedenza.

Il server rigenera i gruppi con `automatic: "moving" | "fixed"` dalle modalità attive nel patch di ogni show. Le fixture con soli canali `smoke` o `special` restano fuori dai gruppi automatici. Un gruppo può avere `icon` tra `head`, `par`, `ledbar`, `beam`, `strobe`, `laser`, `smoke`, `sparkle`, `stage`, `live`; senza `icon` l'interfaccia la deduce da tipo automatico, fari contenuti e nome. Per ogni gruppo non vuoto rigenera tre preset con `automatic: true`, `group` e `keys: ["dim"]`. Un preset può avere `group` come destinazione predefinita. Il salvataggio di un pad può aggiungere una copia personalizzata senza il campo `automatic`.

Ogni show può salvare `djLink: {interface, player, follow}`. Il nome interfaccia vuoto chiude la ricezione. Il valore `player: 0` seleziona un deck stabile e privilegia l’eventuale tempo master confermato. Con `follow: false` il ricevitore raccoglie soltanto la diagnosi. Sul Pi, systemd attiva il lettore Python quando il worker apre il socket Unix privato. Il processo di cattura riceve i frame dell’adattatore USB con `AF_PACKET` e inoltra solo datagrammi IPv4 ricevuti sulle porte 50000–50002 al worker. Il motore aggiorna il BPM mantenendo continua la fase e ripristina il clock interno quando i beat smettono di arrivare.

Il layer dimmer accetta `fx: "Off"`. La normale intensità dei fari interessati va subito a zero, conservando minimo e massimo per gli altri effetti.

`resetLive` agisce sull'intero impianto. Eventuali `groups` dei client precedenti vengono ignorati. Ripristina la base dello show, rimuove override, livelli di gruppo e raw, più comandi momentanei e pad in attesa. Imposta Dimmer Off e Movimento Static con offset X/Y a zero, raggiungendo il centro calibrato della zona dello show entro i limiti e la velocità di ogni faro. Il comando conserva master, blackout e stato Art-Net.

I documenti JSON sono versionati. Il database SQLite è l’autorità per la configurazione. Il worker possiede lo stato live e il rendering. **Salva show attivo** acquisisce uno snapshot dei controlli live dal worker e lo associa al progetto con la stessa transazione della configurazione. Il caricamento ripristina lo snapshot in blackout. Con Art-Net acceso il caricamento di uno show compatibile sfuma in 2 s (`SHOW_FADE_MS`) senza blackout. I comandi momentanei e l'armamento Live restano effimeri. La password è salvata come hash scrypt con sale casuale in una tabella SQLite dedicata. L’export degli show contiene la configurazione e lascia fuori le credenziali.
