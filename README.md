# DEA SMART DMX

[![Controlli](https://github.com/stackoverfio/dea-smart-dmx/actions/workflows/ci.yml/badge.svg)](https://github.com/stackoverfio/dea-smart-dmx/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/stackoverfio/dea-smart-dmx)](https://github.com/stackoverfio/dea-smart-dmx/releases/latest)
[![Licenza MIT](https://img.shields.io/badge/licenza-MIT-green)](LICENSE)

Controller locale Art-Net per DJ set, con dashboard live, simulatore DMX e calibrazione Pan/Tilt indipendente dalla fixture. Il processo sul computer o sul Raspberry Pi continua a generare lo show quando il browser viene chiuso.

## Ultime release

<!-- releases:start -->
| Piattaforma | Versione e note di rilascio | Download |
| --- | --- | --- |
| Raspberry Pi 4 e 5 · 64 bit | [0.6.0 stabile](https://github.com/stackoverfio/dea-smart-dmx/releases/tag/v0.6.0) · [0.6.1-beta.2](https://github.com/stackoverfio/dea-smart-dmx/releases/tag/v0.6.1-beta.2) | [ZIP stabile](https://github.com/stackoverfio/dea-smart-dmx/releases/download/v0.6.0/Smart-DMX-Raspberry.zip) · [ZIP beta](https://github.com/stackoverfio/dea-smart-dmx/releases/download/v0.6.1-beta.2/Smart-DMX-Raspberry.zip) |
| Debian · amd64 | [0.6.1-beta.2 · rev. 5](https://github.com/stackoverfio/dea-smart-dmx/releases/tag/debian-v0.6.1-beta.2-r5) | [ZIP con pacchetto .deb e guida](https://github.com/stackoverfio/dea-smart-dmx/releases/download/debian-v0.6.1-beta.2-r5/DEA-Debian-mini-PC-beta2-r5.zip) |
| Windows 10 e 11 · x64 | [0.7.0-beta.3](https://github.com/stackoverfio/dea-smart-dmx/releases/tag/windows-v0.7.0-beta.3) | [Installer .exe](https://github.com/stackoverfio/dea-smart-dmx/releases/download/windows-v0.7.0-beta.3/DEA-Smart-DMX-Windows-x64.exe) |
| macOS | Coming soon | — |
<!-- releases:end -->

Per abilitare gli aggiornamenti OTA su Windows e Debian, installa manualmente la prima versione con supporto OTA o una successiva. Per ricevere le beta scegli **Impostazioni → Aggiornamenti → Beta**.

Per usare il Wi-Fi USB a 5 GHz sul Raspberry Pi e mantenere la rete interna di riserva, segui la [guida al doppio hotspot](RASPBERRY_INSTALL.md#doppio-hotspot-usb). Dopo la configurazione di rete basta `sudo smart-dmx-wifi` dalla console locale.

Schermate della [beta 0.6.1-beta.1](https://github.com/stackoverfio/dea-smart-dmx/releases/tag/v0.6.1-beta.1) con lo show dimostrativo Neon Club in simulazione.

![Live con pad, Reset override e controlli colore](docs/img/live.png)

| LiveSim | Patch DMX |
| --- | --- |
| ![LiveSim](docs/img/livesim.png) | ![Patch DMX](docs/img/patch-dmx.png) |

**Come funziona?** Scopri [architettura, tecnologie e scelte progettuali](ARCHITECTURE.md), dal tocco sul tablet all’uscita DMX.

**Nuovo utente?** Parti dalla [Guida all’uso](GUIDA_UTENTE.md): primo avvio, creazione dello show, patch, Live, checklist per la serata e risoluzione dei problemi.

Per un **mini PC Intel o AMD a 64 bit** consulta la [guida a Debian amd64](DEBIAN.md) per installazione, schermo intero e hotspot.

Per un **Raspberry Pi 4 o 5**, installa **Raspberry Pi OS Lite (64-bit)** e segui la [guida dalla microSD al primo show](RASPBERRY_INSTALL.md).

Scarica l’installatore dalle [release GitHub](https://github.com/stackoverfio/dea-smart-dmx/releases). Sul Raspberry, **Impostazioni → Aggiornamenti** mostra le versioni disponibili e il changelog quando la LAN dedicata ottiene Internet via DHCP.

Autore **stackoverfio**. Codice distribuito con [licenza MIT](LICENSE).

## Avvio rapido

Richiede **Node.js 24 LTS (24.14+)**. Il progetto usa le API standard di Node e non richiede `npm install`.

```powershell
node server/app.mjs
```

Su Windows puoi anche usare `start-windows.cmd`. Apri [http://127.0.0.1:8080](http://127.0.0.1:8080). Al primo avvio, il server crea `data/access-key`. Copia la chiave nel form di login.

```powershell
Get-Content .\data\access-key
```

Il primo show parte con il patch vuoto. In **Patch**, aggiungi i fari dal catalogo e scegli la modalità DMX. Per una prima prova, seleziona **Manuale**, tocca **Blackout** per rilasciarlo in simulazione e prova **Cerchio**, una palette e un effetto dimmer. Apri **LiveSim** in una nuova scheda mentre controlli lo show. Colore, intensità e movimento del palco virtuale si aggiornano in tempo reale. I PAR e gli altri fari fissi sono visibili frontalmente, con lenti e aloni rivolti verso la telecamera. Il **Monitor DMX** mostra i 512 slot dell’universo e la frequenza misurata. Il trasporto UDP è disattivato in simulazione.

## Password e recupero

In **Impostazioni → Password di accesso**, inserisci la chiave del server o la password attuale e salva una nuova password. Alla schermata di accesso puoi usare entrambe le credenziali come alternative.

Se dimentichi la password, leggi la chiave sul server e usala per accedere. Per azzerare la password dal terminale, esegui il comando dalla cartella del progetto:

```powershell
npm.cmd run password:reset
```

Per una cartella dati personalizzata, passa `-- --data "PERCORSO_DATI"` a npm oppure avvia il comando con la stessa variabile `DMX_DATA` del server. Il reset si applica al controller in esecuzione e termina le sessioni aperte con la vecchia password.

## Da iPad o iPhone

Collega il dispositivo alla stessa LAN, avvia il server con `DMX_HOST=0.0.0.0` e apri l'indirizzo IP del server alla porta 8080. Su Windows imposta `$env:DMX_HOST='0.0.0.0'` prima di avviare Node. Su Linux/macOS usa `DMX_HOST=0.0.0.0 node server/app.mjs`. Usa una LAN dedicata. Una configurazione HTTPS attendibile da iOS abilita il service worker e l’installazione PWA prevista. Le istruzioni complete sono in [RASPBERRY_INSTALL.md](RASPBERRY_INSTALL.md).

## Percorso operativo

- **Show** — apri il menu in fondo alla navigazione per cambiare show. Da **Gestisci show** puoi creare uno show vuoto o salvare una copia dell'impianto attivo. **Salva show attivo** cattura anche gli effetti correnti, il BPM, i livelli e i giochi colore A/B. Patch, calibrazioni, preset e impostazioni rete appartengono allo show. Il caricamento parte in blackout ed è disponibile in simulazione.
- **Nuovo show guidato** — da **Gestisci show**, scegli **Avvia wizard**. Aggiungi fixture, modalità, quantità e universi. Dopo il Patch puoi calibrare le teste mobili, disporre i fari nello Stage e assegnare i preset automatici ai primi pad. Con **Attiva prova Art-Net**, i fari del patch guidato si accendono in bianco al 50% sul nodo dello show corrente. Il wizard aggiorna la prova quando aggiungi fari e spegne l’uscita alla fine. In simulazione, **Crea e apri show** attiva il nuovo show in blackout. Con lo show corrente in trasmissione, **Crea show** salva il nuovo show nella libreria.
- **Gruppi e preset automatici** — le modalità con Pan o Tilt entrano in **Teste mobili** e gli altri fari in **Fari fissi**. I gruppi seguono il Patch e si consultano in sola lettura. Per ciascun gruppo, la sorgente dei pad offre **On** al 100%, **Strobo** con Impulso sincronizzato e **Gioco dimmer** con Onda sincronizzata. I preset agiscono sul dimmer e partono senza dissolvenza. Se cambi i parametri di un preset predefinito dal pad, il pad salva e usa una copia con **(modificato)** nel nome.
- **Live** — due banchi da 16 pad a tutta larghezza con **In onda** sopra, look salvati per show e partenza immediata o a tempo. Premi **Usa Live** per trasferire il controllo da Manuale. Il passaggio mantiene il look già in corso, rilascia i comandi momentanei e cancella i richiami in attesa. Dopo il riavvio del server, il controllo torna a Manuale.
- **Sotto i pad** — **Controlli** apre i pannelli completi. **Colori rapidi** applica subito un colore fisso a un gruppo e lascia correre dimmer e movimento. **Combo A/B** raccoglie i giochi di colore fra due gruppi. Quando una combo è attiva, puoi fermarla anche da **Colori rapidi**.
- **Look di Live** — apri un pad libero o usa **Modifica pad**. Scegli un gruppo e lascia **Controlli correnti** per catturare le impostazioni del gruppo, oppure usa un preset esistente. Seleziona i parametri da includere. Un pad con solo **Dimmer** lascia scorrere gli effetti di colore e movimento anche durante la dissolvenza.
- **Modalità del pad** — **Attiva / Disattiva** alterna lo stato a ogni tap e può partire a tempo. **Flash** parte subito e torna al look sottostante al rilascio, anche uscendo dalla vista o perdendo la connessione. Su un pad Flash selezionato puoi tenere premuto **Invio**. Sui comandi touch iOS la selezione del testo e il menu della pressione lunga sono soppressi.
- **Tastiera in Live** — in **Modifica pad** premi **Assegna tasto**, premi una lettera da A a Z o un numero, poi salva. Il tasto appare sul pad, vale per entrambi i banchi dello show e segue la modalità Attiva / Disattiva o Flash. **Spazio** attiva il fumo a pressione, soggetto a blackout e limiti del fumo. I campi di testo accettano lo spazio normalmente.
- **Tasti master** — **Canc** esegue il Reset master. **Esc** alterna Blackout acceso e spento. Durante l’assegnazione di un tasto, Esc annulla l’assegnazione.
- **Modifica rapida di un pad** — i gruppi e i parametri inclusi sono evidenziati. In **Controlli del pad** trovi i valori della scena. Se il pad usa due gruppi, seleziona l’assegnazione da modificare. **Salva modifiche** aggiorna quel pad e il nuovo look vale dal prossimo richiamo.
- **Controlli di Live** — i nuovi show partono con ampiezze X e Y al 100%, dimmer 0–100% e una palette di primari RGB e colori intermedi saturi. **Distribuzione e forma** del dimmer è sempre visibile. I tasti **Bianco LED**, **Ambra LED** e **UV** compaiono se il gruppo include fari con quei canali. Scegli la battuta dai tasti in riga e attiva **Music Sync** per seguirla.
- **Colori dell’effetto** — seleziona un effetto come **Sequenza**, poi tocca i campioni della palette per includerli o toglierli. Per spostare un colore in coda, toglilo e aggiungilo di nuovo. Ogni effetto ricorda la propria selezione. Tieni premuto un campione per modificarlo.
- **Reset master** — dalla barra in alto spegne tutti i dimmer, porta le teste alla posizione fissa della zona salvata nello show, interrompe i comandi momentanei e annulla i pad in attesa. Agisce sull'intero impianto a prescindere dal gruppo selezionato.
- **Fixture** — crea o importa profili per capacità. Il JSON nativo consente di specificare i range. OFL semplice viene importato in stato di verifica.
- **Patch** — usa **Aggiungi fari** per cercare un modello per foto o nome, scegliere modalità e quantità e assegnare più apparecchi nello stesso universo. L’anteprima mostra i blocchi DMX liberi prima di confermare. I profili BeamZ comprendono MHL74 (8CH/13CH) e BT410 PAR (10CH/22CH). In **Lista** rimuovi i fari dalla riga. In **DMX** seleziona un universo per vedere tutti i canali da 1 a 512. Trascina un blocco su canali liberi o selezionalo per impostarne l’indirizzo o rimuoverlo.
- **Calibrazione** — tocca i blocchi di fari e gruppi per comporre la selezione. Trascina bordi e maniglie della zona creativa o dei limiti massimi. Il centro segue la zona. Attiva **Centro indipendente** in **Orientamento, movimento e zone** per spostare il punto di mira all'interno della zona. Isola il faro guida e usa il bianco al 50% e il loop **Cerchio** o **Quadrato** per la prova. I limiti massimi si modificano in simulazione.
- **Calibrazione di gruppo** — con un faro selezionato usa **Salva singolo**. Con più fari, il salvataggio trasferisce posizione e dimensione della zona creativa in proporzione alla corsa disponibile su ciascuna testa. Limiti, orientamento e altre zone delle altre teste restano individuali.
- **Manuale** — seleziona uno o più gruppi e accedi direttamente a Colore, Dimmer e Movimento. La barra raccoglie Fumo e Tutto On a pressione, Reset e Blackout. Puoi chiudere la navigazione per allargare la vista.
- **Giochi colore A/B** — crea due gruppi nel Patch, per esempio quattro teste mobili e quattro PAR. In Live, seleziona **Tutte le luci** per configurare il gioco, assegna un colore a ciascun gruppo e avvia due colori fissi, uno scambio a tempo o una dissolvenza incrociata. Il gioco prevale sul colore delle sole luci coinvolte. **Ferma** ripristina i layer colore sottostanti. Un apparecchio condiviso segue il gruppo A. I pad salvano i layer dei gruppi e il gioco A/B si comanda dal suo pannello.
- **Smart Show** — imposta energia, profilo, intervallo in battute, palette e vincoli. Rilascia gli override del gruppo quando vuoi riassegnare la regia allo Smart Show.
- **Pro DJ Link** — usa un adattatore Ethernet USB per acquisire i BPM in sola ricezione e, facoltativamente, usarli come tempo per Music Sync. [Guida per il collaudo con XDJ-XZ](DJLINK_SETUP.md)
- **Stage** — trascina gli apparecchi e salva le posizioni. In **Ordine dei fari** scegli una direzione per gli effetti spaziali di colore e dimmer. Il motore segue le posizioni salvate dei fari nel gruppo. **Ordine nel patch** usa la sequenza del patch.
- **Impostazioni** — schede per rete DMX e Pro DJ Link, clock, show e backup, sicurezza. Il selettore Pro DJ Link mostra le interfacce del Pi e contrassegna quelle riservate. Accensione e spegnimento Art-Net si confermano in fondo alla barra laterale.
- **Raspberry Pi** — CPU, temperatura, RAM, spazio disponibile, tempo di attività e dettagli delle interfacce. Tocca CPU o temperatura nella barra superiore per aprire la diagnostica.

## Guide

| Per chi usa il controller | Per chi lo sviluppa |
| --- | --- |
| [Guida all’uso](GUIDA_UTENTE.md) | [Architettura e precedenze](ARCHITECTURE.md) |
| [Installazione Raspberry](RASPBERRY_INSTALL.md) | [Sviluppo e API](DEVELOPMENT.md) |
| [Configurazione Art-Net](ARTNET_SETUP.md) | [Formato fixture](FIXTURE_FORMAT.md) |
| [Pioneer XDJ-XZ e Pro DJ Link](DJLINK_SETUP.md) | [Contribuire](CONTRIBUTING.md) |
| [Sicurezza operativa](SAFETY.md) | [Pubblicare una release](RELEASE.md) |
| [Roadmap e limiti](ROADMAP.md) · [Changelog](CHANGELOG.md) | [Segnalare una vulnerabilità](SECURITY.md) |
