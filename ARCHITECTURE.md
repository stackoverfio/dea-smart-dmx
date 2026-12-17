# Architettura

DEA SMART DMX è una console luci che funziona in rete locale, anche senza Internet. Il computer o Raspberry Pi esegue lo show. Il browser sul monitor della console, sull’iPad o sul telefono permette di controllarlo.

Immagina di avviare un pad che muove le teste mobili a tempo di musica e di uscire dalla copertura Wi-Fi con l’iPad. **Il controller continua a calcolare il movimento e a inviare i frame Art-Net.** Quando l’iPad si ricollega, riceve lo stato corrente. I comandi momentanei, come Tutto On, hanno invece una scadenza per evitare che una pressione resti attiva dopo la perdita della connessione.

Questa pagina descrive la [versione stabile 0.6.0](https://github.com/stackoverfio/dea-smart-dmx/releases/tag/v0.6.0). Le novità della [0.6.1-beta.1](https://github.com/stackoverfio/dea-smart-dmx/releases/tag/v0.6.1-beta.1) sono indicate separatamente.

## Dal tocco sullo schermo al faro

```mermaid
flowchart TD
    UI["Browser su PC, tablet o telefono"]
    API["Server Node.js"]
    DB[("SQLite")]
    MOT["Motore luci in un thread dedicato"]
    DJ["Pro DJ Link"]
    NODE["Nodo Art-Net"]
    LIGHT["Fari"]
    UI -->|Comandi HTTP e JSON| API
    API -->|Stato via WebSocket| UI
    API <-->|Show e configurazione| DB
    API -->|Comandi e configurazione validata| MOT
    MOT -->|Telemetria| API
    DJ -->|Tempo musicale| MOT
    MOT -->|Art-Net su UDP| NODE
    NODE -->|DMX512| LIGHT
```

Quando scegli un colore per il gruppo *Wash*, il browser invia al server il gruppo e il colore richiesto. Il server convalida il comando e lo passa al motore. Al frame successivo alla sua applicazione, il motore combina quel colore con il movimento, l’intensità e gli altri effetti dello show. Il profilo di ogni faro stabilisce su quali canali DMX scrivere il risultato.

In simulazione puoi osservare il risultato in LiveSim e nel Monitor DMX. Con l’uscita Art-Net attiva, il controller invia i dati anche al nodo di rete.

## Linguaggi e tecnologie

| Componente | Tecnologia | Motivo della scelta |
| --- | --- | --- |
| Server e motore | JavaScript moderno, moduli ES e Node.js 24 LTS | Browser e controller usano lo stesso linguaggio. Node.js include gli strumenti per rete, thread e database. |
| Interfaccia | HTML, CSS responsive e JavaScript | La stessa interfaccia si adatta a touch e mouse. I moduli arrivano direttamente al browser senza una fase di compilazione. |
| LiveSim | Canvas 2D | Disegna la posizione dei fari e i fasci a partire dalla telemetria del motore. |
| Dati | SQLite | Conserva show e configurazione sul controller senza richiedere un servizio database separato. |
| Installazione Linux | Bash, Python e systemd | Gli script configurano il sistema e gli adattatori. I servizi gestiscono avvio e manutenzione. |
| Verifica del codice | JSDoc, TypeScript, test Node.js e Playwright | I tipi aiutano a individuare dati incoerenti. I test verificano il motore e le azioni dell’operatore nel browser. |

Il [programma principale](package.json) non richiede pacchetti npm esterni durante l’esecuzione. TypeScript controlla il JavaScript durante lo sviluppo. L’installazione standalone richiede anche componenti di sistema, tra cui Chromium per lo schermo locale.

## Perché il motore ha un thread dedicato

Il [server](server/app.mjs) gestisce sessioni, richieste HTTP, connessioni WebSocket e configurazione. Il [worker](server/worker.mjs) gestisce il tempo musicale, i comandi momentanei, il calcolo degli effetti e l’invio Art-Net. I due si scambiano messaggi.

A **44 Hz** il motore ha circa **22,7 ms** tra due frame. Separare i due cicli riduce l’interferenza di operazioni come il salvataggio di uno show o il caricamento della pagina su un secondo dispositivo. CPU e sistema operativo restano condivisi. La frequenza impostata è quindi un obiettivo e il monitor misura anche gli intervalli effettivi e i ritardi.

### Clock musicale e console Pioneer

Il [motore](server/engine.mjs) tiene il tempo con un orologio monotono, indipendente dall’ora di sistema. L’operatore può impostare i BPM, usare il Tap Tempo o seguire una sorgente [Pro DJ Link](DJLINK_SETUP.md). Nella configurazione automatica con XDJ-XZ, il controller può usare i livelli dei fader MIDI per scegliere il deck da seguire. I dati musicali provengono da Pro DJ Link.

Il browser riceve riferimenti periodici per disegnare la pulsazione sullo schermo. Il motore può così avanzare a tempo anche quando l’indicatore sull’iPad si aggiorna in ritardo.

### Pad, interventi manuali e profili

Un pad può agire su uno o più parametri, tra cui dimmer, colore, movimento e ottiche. Se un pad muove le teste in cerchio e selezioni manualmente il rosso, il movimento prosegue. Rilasciando il colore manuale torna visibile il colore previsto dal pad.

Il [profilo della fixture](FIXTURE_FORMAT.md) descrive i canali disponibili e i loro intervalli. La [conversione in DMX](server/fixture.mjs) applica queste informazioni a ciascun apparecchio. Per esempio, due teste mobili possono eseguire lo stesso movimento anche se una usa un solo canale per il pan e l’altra ne usa due per una regolazione più fine.

## Come si sincronizzano gli schermi

Il browser carica l’interfaccia dal controller e la disegna localmente. Durante lo show viaggiano comandi e dati di stato.

- **HTTP e JSON** trasportano i comandi dell’operatore. La risposta indica l’esito della richiesta al controller.
- **WebSocket** porta lo stato agli schermi. Dopo lo stato iniziale il server invia le variazioni. Il browser conferma ogni aggiornamento applicato. Se resta indietro, il server attende la conferma e calcola le differenze rispetto allo stato più recente, saltando i campioni intermedi.
- **Art-Net su UDP** trasporta i valori DMX verso i nodi. Il motore mantiene la propria frequenza di invio anche se uno schermo riceve meno aggiornamenti.

Se il browser rileva un salto nella sequenza, riapre la connessione e riceve lo stato corrente. I dettagli dei messaggi sono nella [guida alle API](DEVELOPMENT.md) e nel [codice del flusso Live](server/live-stream.mjs).

## Dati, installazione e aggiornamenti

[SQLite](server/storage.mjs) conserva la configurazione come documento JSON con un numero di revisione. Le transazioni raggruppano le scritture e le migrazioni numerate aggiornano i dati quando cambia il formato. Il motore lavora sulla configurazione validata che riceve in memoria.

Sul Raspberry Pi, il servizio del controller e la sessione Chromium a schermo intero sono separati. La postazione HDMI usa la stessa interfaccia web dei dispositivi remoti. Nei browser compatibili l’interfaccia può anche essere installata come app web.

### Esempio di rete sul Raspberry Pi 4

| Collegamento | Ruolo | Indirizzo del controller |
| --- | --- | --- |
| TP-Link Archer T3U Plus USB a 5 GHz | Hotspot principale | `http://192.168.51.1:8080` |
| Wi-Fi interno a 2,4 GHz | Hotspot di riserva | `http://192.168.50.1:8080` |
| Ethernet | Uscita verso il nodo Art-Net | `10.20.30.1` |

Con questa configurazione il traffico verso i fari passa sul cavo. Entrambi gli hotspot raggiungono lo stesso show. Quando cambi rete, usa l’indirizzo corrispondente. La [guida Raspberry](RASPBERRY_INSTALL.md#doppio-hotspot-usb) descrive come configurare gli adattatori.

Il [sistema OTA](server/ota.mjs) consulta le release GitHub in base al canale scelto, stabile o beta. Verifica l’integrità del pacchetto con SHA-256. Per cercare e scaricare gli aggiornamenti da GitHub serve accesso a Internet. Lo show resta eseguibile offline.

## Come leggere le misure di prestazione

La latenza di un comando misura il tempo fra la richiesta e la risposta. Il ping WebSocket misura un altro scambio tra browser e controller. Il jitter descrive quanto varia l’intervallo tra i frame del motore. Per misurare il tempo tra il tocco e la luce emessa serve anche osservare il faro.

In una prova di 93 secondi con Raspberry Pi 4, iPad e hotspot USB a 5 GHz sulla **0.6.0-beta.2** sono stati registrati questi valori.

| Misura | Risultato |
| --- | ---: |
| Comandi | 196 |
| Latenza media dei comandi | 17,7 ms |
| 95° percentile dei comandi | 31 ms |
| Latenza massima dei comandi | 125 ms |
| Ping WebSocket medio | 5,7 ms |
| Frequenza misurata | 44 Hz |
| Jitter | 0,7 ms |
| Frame persi ed errori Art-Net nel test | 0 |

Il 95° percentile indica che circa 95 comandi su 100 hanno ricevuto risposta entro 31 ms. I risultati riguardano quella sessione. Per confrontare due configurazioni conviene ripetere la prova con lo stesso show, gli stessi dispositivi e lo stesso carico.

## Novità della 0.6.1-beta.1

- **Reset override** riunisce in cima alla colonna destra della Live il rilascio dei parametri manuali. Conserva pad attivi e in coda, master e livelli dei gruppi.
- **Tutto On** invia subito pressione e rilascio. Una sequenza per connessione permette al server di ignorare un rilascio vecchio arrivato dopo una nuova pressione.
- **Test Live** confronta gli impulsi richiesti con quelli osservati dal motore. Il report separa gli errori Art-Net del test dagli errori precedenti.

Durante una [prova automatica in simulazione](https://github.com/stackoverfio/dea-smart-dmx/blob/v0.6.1-beta.1/e2e/rapid.spec.mjs) con due Live aperte, il motore ha registrato 650 impulsi su 650 in cinque minuti a 130 BPM. La prima risposta al rilascio è stata ritardata di 550 ms. La prova verifica il comportamento del software fino al motore. La risposta dei fari richiede un collaudo fisico.

> **Attenzione** — il Test Live della beta include otto lampi bianchi aggiuntivi a 130 BPM. Con Art-Net attivo coinvolge i fari reali. Per una verifica solo software usa la simulazione.

## Interfacce

- Configurazione persistente → worker come snapshot già validato. L'ID progetto distingue i cambi di location.
- Comando live → worker come messaggio seriale. Il worker conferma il risultato.
- Motore → array DMX di 512 slot per universo, visualizzazione logica per apparecchio, clock, rete.
- Trasporto → ArtDmx e ArtPoll in modalità Live. La prova di discovery è un ArtPollReply riconosciuto.
- Coordinate fisiche normalizzate [0,1] per asse. Coordinate creative [-1,1]. Le zone risiedono nella patch e i profili sono globali.

## Piano e ordine

1. Fixture, modello, convalida, database e trasporto.
2. Mapping, transizioni, render e calibrazione grafica.
3. Controllo live, clock, Smart Show, preset, layout e diagnostica.
4. Deployment, verifiche e roadmap per i protocolli dipendenti dall'hardware.


## Precedenze di rendering

1. Il progetto fornisce patch, gruppi, zone e layer base. Il clock produce beat e fase. Lo Smart Show propone colore, movimento e dimmer nelle componenti sbloccate.
2. Un override manuale sostituisce un solo layer. Per una fixture in più gruppi prevale il comando più recente per quel layer. Un comando globale sostituisce i precedenti override specifici dello stesso layer. I preset inviano gli stessi comandi dei layer manuali, con durata di transizione. Il gioco A/B usa il clock e prevale sul solo layer colore per le fixture coinvolte. Se una fixture è in entrambi i gruppi, prevale A. L'arresto del gioco riporta ciascuna fixture al layer colore precedente.
3. Il dimmer compone il risultato con il master globale e il livello minimo tra i gruppi di appartenenza. Flash, Identify e strobe hanno controlli momentanei. Un comando raw in simulazione può sostituire i canali consentiti entro il range del profilo.
4. Blackout ha priorità sulle uscite luminose e cancella le richieste momentanee. Il motion mapping applica limiti e slew dopo la composizione e arrotonda verso un valore DMX rappresentabile entro i limiti assoluti.
