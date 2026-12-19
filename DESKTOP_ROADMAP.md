# DEA Smart DMX Desktop Edition 0.7.0-beta.3

## Aggiornamenti Windows

Per abilitare l’OTA installa manualmente questa beta. Dal Desktop Manager apri la console Live e vai in **Impostazioni → Aggiornamenti**. Seleziona Beta per ricevere anche le pre-release. Le verifiche automatiche lasciano il motore acceso. Conferma l’installazione con Art-Net spento e wizard inattivo. Il controller crea `prima-aggiornamento.sqlite` nella cartella dati, verifica il pacchetto, si chiude e apre il setup. Completa l’installazione e riapri l’app. Se annulli il setup riapri la versione precedente.

La firma OTA è separata dalla firma digitale Windows. L’installer beta può mostrare un avviso SmartScreen. Il collaudo isolato ha verificato firma, download simulato, backup e chiusura del controller. Restano da provare il setup lanciato dalla finestra nativa e il riavvio dopo l’installazione.

## Prova Windows

Installer di sviluppo **DEA-Smart-DMX-Windows-x64.exe**, in dist nel worktree Desktop. Confronta il file .sha256 con Get-FileHash prima dell’installazione. La build non è firmata e Windows può avvisare o bloccarla. Il pacchetto contiene WebView2 offline, Node 24.24.0 e la console. L’installazione è per utente.

Apri DEA Smart DMX dal menu Start. Il Desktop Manager parte con il motore in simulazione e blackout. Scegli **Apri console Live** e usa **Desktop Manager** nella barra laterale per tornare alla rete. Con **X** nascondi la finestra e lasci il controller in esecuzione. Riaprila dal menu Start o dall’icona nell’area di notifica. Per terminare usa il pulsante destro sull’icona, **Arresta e chiudi**, poi **Arresta**. Prima di reinstallare arresta sempre il controller.

Il primo show è vuoto. Per trasferire uno show usa un backup JSON e **Impostazioni → Ripristino JSON**. Prima di ogni aggiornamento esporta un backup. Il profilo Desktop usa %LOCALAPPDATA%\it.deasmartdmx.desktop\controller. Conservalo privato, contiene anche access-key. Il controller usa le migrazioni transazionali esistenti. Non copiare database aperti.

## Fase 2 · Desktop Manager

Per impostazione predefinita **Art-Net** sceglie la scheda sia per l’uscita sia per **Cerca nodi**. Per separarle, apri **Impostazioni avanzate**, seleziona **Usa una scheda diversa per la ricerca Art-Net**, scegli la seconda scheda e premi **Salva rete**. Togliendo la spunta e salvando, la ricerca torna a seguire l’uscita. I profili precedenti con una scheda di ricerca diversa mantengono la scelta separata.

1. Seleziona le schede e premi **Salva rete**. Il file network.json contiene le preferenze del PC e la porta, separati dallo show. Il Manager non modifica IP, firewall o priorità del sistema. Con lo stesso MAC e lo stesso IPv4 riconosce una scheda rinominata. Se cambia IP occorre selezionarla di nuovo. La velocità e il modello dipendono dai dati disponibili in Windows.
2. Per iPad o telefono usa una LAN fidata dedicata, scegli **Controllo remoto** e premi **Abilita controllo remoto**. HTTP non è cifrato. Se il firewall blocca l’accesso, verifica il profilo della rete privata. Il QR contiene il solo URL. Genera un codice e inseriscilo nel campo password. Scade dopo due minuti, otto tentativi o il primo accesso. La sessione ottenuta è persistente. **Disconnetti** la revoca. **Disattiva controllo remoto** chiude HTTP e WebSocket e conserva le sessioni per il prossimo collegamento. Il listener resta spento al riavvio e dopo la perdita della scheda.
3. La ricerca **Cerca nodi** trasmette ArtPoll reale sulla sola scheda di discovery dopo conferma. Un dispositivo che non risponde potrebbe essere comunque presente. In uscita il polling periodico usa unicast sulla scheda DMX. Per autorizzare la scheda, verifica prima in Live l’IP del nodo dello show. Il Manager rifiuta broadcast, sottoreti sovrapposte, destinazioni non locali e schede ambigue. **Autorizza uscita** non avvia la trasmissione. L’armamento richiede una seconda conferma dalla Live locale. Spegnendo l’uscita si perde l’autorizzazione. Il wizard fisico resta disabilitato.
4. Il worker verifica MAC, IPv4 e maschera ogni secondo durante l’autorizzazione. Se perde l’identità interrompe l’invio senza passare a un’altra scheda. Un’interruzione può impedire il blackout finale. Verificare a banco il comportamento del nodo in perdita DMX. Il controllo LAN verifica la scheda ogni due secondi.

**Prove in simulazione** · Test del Manager con due browser, porta occupata, QR, codice monouso, blocco delle API locali dal client remoto, disconnessione e passaggio Live–Manager. UDP simulato per schede separate e destinazioni consentite. Test di perdita e cambio scheda con inventario sintetico. Nessuna prova fisica o uscita verso l’impianto. La latenza locale è il tempo HTTP del Manager. Quella dei dispositivi usa il ping WebSocket. Non equivalgono alla latenza di un comando su un faro.

**Risultati Windows** · Installer Fase 2 da 318,47 MiB. Lint e typecheck superati. Test Node 157 superati, esclusa la prova POSIX di amidi. Playwright 35 superati, escluso il Manager sul profilo iPad perché riservato al desktop. Nel Test Live sul profilo desktop, 193 comandi in simulazione a 40 Hz, media 2,2 ms e p95 3,6 ms. Jitter 1 ms, zero frame persi, zero pacchetti Art-Net. La prova su due browser usa la seconda interfaccia di loopback e non misura il Wi-Fi.

**Prossimo collaudo** · Verificare su PC isolato schede USB, rimozione durante il live, riavvio, firewall, tablet fisico e DMX loss. Confermare i percorsi effettivi con cattura di rete prima di un impiego dal vivo. Pro DJ Link salva solo la preferenza. MIDI e hotspot non sono attivi.

## Fase 0 · Decisioni del 17 dicembre 2026

Worktree dea-smart-dmx-desktop, ramo feature/desktop-edition. Verificati 42 rami, 23 release e 39 PR su GitHub. Base main 24ad364 con packaging Debian, più 85f74c3 della beta 0.6.1-beta.1 ripreso in d5e77d0. Le PR aperte 36 e 37 riguardano sidebar e kiosk. Stabile 0.6.0. Nessuna pubblicazione o modifica agli impianti.

- Tauri 2 usa WebView2 su Windows e WKWebView su Mac. Rust gestisce il ciclo di vita, la finestra, l’istanza unica e l’area di notifica. Electron avrebbe fornito Chromium uniforme, aggiungendo un secondo runtime oltre al Node indipendente. Un launcher nativo avrebbe richiesto integrazioni diverse per finestre e menu. Non sono disponibili misure comparative di consumo. Qt resta sospeso.
- Il processo Node mantiene server, worker, SQLite, clock e telemetria originali. Una porta dinamica sul loopback evita conflitti. La WebView accetta navigazioni della stessa origine, senza capability native. Il ticket di accesso vale una volta per 60 secondi. Il processo locale opera con i diritti dell’utente. I dispositivi remoti non hanno accesso.
- Il controller richiede il lock esclusivo su un file SQLite separato. Se perde il processo padre rileva EOF e richiede lo stop ordinato. Un crash del figlio viene segnalato senza riarmo automatico. Un blocco completo del processo richiederà un watchdog esterno. Nessun cambio globale di timer o priorità.
- In origine Art-Net usava 0.0.0.0. La Fase 2 impone il bind esplicito solo per Desktop. Le impostazioni IP del sistema restano intatte.
- pioneer-midi.mjs e midi-xz.py dipendono da ALSA e amidi. djlink.mjs e djlink-capture.py usano socket Unix e acquisizione Linux. dual-wifi.py dipende da NetworkManager. La selezione del deck in pioneer-clock.mjs resta condivisa. Valutare adattatori Rust midir su CoreMIDI e Windows MIDI che producano gli stessi dati CC, e un ricevitore Pro DJ Link vincolato alla scheda dedicata. Verificare sulla XDJ-XZ prima di dichiarare supporto.

## Fase 1 · Prototipo Windows verificato in parte

- Windows 11 build 26300, installer NSIS da 318,44 MiB, WebView2 già presente. Verificati installazione per utente, avvio senza Node nel PATH, Live nella WebView, chiusura e riapertura con stessa finestra e stesso processo. Il processo Node usa runtime/node.exe installato. Firma del redistributore WebView2 valida, Microsoft Corporation. Campioni di memoria residente in momenti diversi, circa 29 MiB per il processo Rust e 85 MiB per Node, esclusi i processi WebView2. Non sono misure di picco.
- npm run check ha superato lint e typecheck, 154 test superati e uno escluso su Windows (SIGTERM di amidi su POSIX). Test Desktop superato anche con il runtime installato e PATH vuoto, dati temporanei, ticket monouso, rifiuto della seconda istanza, stop EOF e riavvio.
- Chrome con Playwright, 34/34 dopo aver isolato gli show per test. Due Live e risposta OFF ritardata di 550 ms, 650/650 pressioni da 80 ms a 130 BPM per cinque minuti sia su viewport iPad sia desktop. Test Live desktop separato, 193 comandi in 80 s, media 2,1 ms, p95 3,1 ms, WebSocket medio 0,4 ms, 40 Hz, jitter 1,1 ms, zero frame persi e zero pacchetti Art-Net. Un’ora di tempo simulato sul solo motore a 44 Hz, 158400 frame e 7800 impulsi. Non è un’ora di funzionamento reale.
- Resta da provare Windows 10, installazione su macchina pulita senza rete e senza WebView2, scaling e touch, menu di arresto, guasti e carico prolungato. Ripetere il confronto Pi 4 e Archer T3U Plus con iPad fisico nelle stesse condizioni a 44 Hz. I tempi locali non sono confrontabili con la prova radio.

## Prossimi passi

2. Completare il collaudo fisico del Manager. Avvio al login e blocco sospensione configurabili restano da realizzare.
3. Remote senza motore locale, finestra separata senza privilegi nativi, indirizzi manuali, ricerca, preferiti, versione, latenza e riconnessione.
4. DMG Apple Silicon e Intel, verifica permessi del runtime, menu bar, Retina e WKWebView sui due Mac. Valutare Universal dopo aver misurato l’impatto del doppio runtime. MSI opzionale per installazioni gestite.
5. MIDI, Pro DJ Link e hotspot. Backup automatico prima delle migrazioni, verifica andata e ritorno degli show su Pi. Firma Windows, Developer ID e notarizzazione Apple in job separati con segreti protetti. Aggiornamenti firmati stabile/beta solo a spettacolo fermo.

## Build per sviluppatori

Prerequisiti di compilazione Windows con Rust MSVC, strumenti C++ e SDK Windows, Python 3.12, Git e Node 24. Esegui nella radice del worktree Desktop.

```powershell
npm.cmd ci
npm.cmd ci --prefix desktop
npm.cmd run check
New-Item -ItemType Directory -Force dist
curl.exe -fLsS https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip -o dist/node-v24.24.0-win-x64.zip
python desktop/prepare.py win-x64
$env:DESKTOP_RUNTIME='desktop/runtime'
node --test test/desktop.test.mjs
Set-Location desktop
npx.cmd tauri icon ../public/icon-512.png
npm.cmd run build -- --ci --bundles nsis -- --locked
```

Il risultato è in desktop/target/release/bundle/nsis. La [pipeline](.github/workflows/desktop.yml) prepara gli artefatti di sviluppo e i checksum senza creare release. Non è stata eseguita su GitHub. Per la distribuzione verificare il riepilogo delle licenze di tutte le crate e includere gli avvisi richiesti. Sono presenti le licenze del progetto, dei font e del runtime Node. I digest Node provengono dal [manifest ufficiale](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt). Un checksum non sostituisce la firma dell’installer. Vedi [distribuzione Windows Tauri](https://v2.tauri.app/distribute/windows-installer/) e [capability](https://v2.tauri.app/security/capabilities/). Dopo i collaudi e l’autorizzazione, allegare i pacchetti della stessa versione alla release unica insieme a Debian e Pi, conservando i nomi OTA.
