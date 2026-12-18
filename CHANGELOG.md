# Changelog

## 0.7.0-beta.2

Aggiornamenti OTA firmati per Windows x64 dalla console locale. Canali Stabile e Beta, controllo manuale, verifica dell’integrità e backup SQLite prima dell’installazione. La prima versione con OTA va installata manualmente.

## 0.7.0-beta.1

LiveSim si apre nella stessa finestra della console Desktop. Nei browser continua ad aprirsi in una nuova scheda.

Desktop usa una sola scheda Art-Net per uscita e ricerca, con selezione separata nelle impostazioni avanzate. Le preferenze Desktop mostrano Hardware al posto di Raspberry Pi.

Desktop Windows con WebView2, controller Node privato, SQLite per utente, istanza unica e gestione dall’area di notifica. Conserva le correzioni 0.6.1-beta.1. Nessuna release pubblicata.

Il Manager separa le interfacce di controllo, uscita Art-Net e ricerca, genera QR e codici monouso offline, mostra latenza e sessioni e consente la disconnessione. Solo la console locale può autorizzare e armare l’uscita unicast. La prova fisica del wizard resta disabilitata. Da verificare con nodo e tablet reali.

## 0.6.1-beta.1

- In Live trovi **Reset override** a tutta larghezza sopra i controlli di destra. Rimuove i parametri manuali e lascia invariati i pad attivi e in coda, il master e i livelli di gruppo.
- Tutto On invia subito pressione e rilascio. Il controller ignora i comandi superati della stessa connessione.
- Riconnessione WebSocket più prudente, meno aggiornamenti grafici in Live e barra compatta su tablet. Menu laterale organizzato in Live, Prepara e Preferenze.
- Il report conta gli impulsi osservati dal motore e mostra gli errori Art-Net del solo test.

**Attenzione** — il Test Live aggiunge otto lampi bianchi a 130 BPM. Con Art-Net attivo coinvolge i fari reali. Eseguire la prova in simulazione a banco fermo.

In simulazione con due Live aperte, il motore ha registrato 650 impulsi su 650 in cinque minuti. Resta da verificare la risposta dei fari con Pi e iPad.

## 0.6.0

Versione stabile con lo stesso codice applicativo della 0.6.0-beta.3.

Rispetto alla 0.3.0 la Live riunisce pad e controlli, include Test Live e diagnostica delle prestazioni. Sono disponibili lo schermo locale con Chromium sul Raspberry e la selezione delle versioni precedenti negli aggiornamenti.

- Il controller invia all’iPad le variazioni di stato e riparte dallo stato completo dopo una riconnessione. Il clock resta sul Raspberry.
- Doppio hotspot opzionale con TP-Link USB a 5 GHz e radio interna a 2,4 GHz. Profili AES-CCMP con WPS disabilitato, riconoscimento della chiavetta per MAC e controllo della rete interna dopo 45 secondi.
- Con la configurazione predefinita apri http://192.168.51.1:8080 su **DEA Smart DMX** e http://192.168.50.1:8080 su **low_DEA Smart DMX**.

**Aggiornamento** — Esporta lo show e aggiorna a banco fermo, con Art-Net spento. L’aggiornamento lascia invariati i profili di rete. Per configurare il doppio hotspot da console locale, con la scheda USB collegata e l’hotspot interno attivo, esegui `sudo smart-dmx-wifi --check` e poi `sudo smart-dmx-wifi`. Se hai già configurato il doppio hotspot con una versione precedente del comando, puoi aggiungere il controllo all’avvio con `sudo smart-dmx-wifi --enable-low`. Consulta la [guida al doppio hotspot](https://github.com/stackoverfio/dea-smart-dmx/blob/v0.6.0/RASPBERRY_INSTALL.md#doppio-hotspot-usb).

**Limite noto** — Toccando rapidamente «Tutto On» si può perdere un impulso se la risposta al rilascio precedente arriva in ritardo. Il Test Live attuale prova una pressione lunga. Prima di uno spettacolo verifica anche i tocchi rapidi e la riconnessione con il tuo impianto.

## 0.6.0-beta.3

Beta per il collaudo del doppio hotspot. Mantiene la Live della 0.6.0-beta.2.

- Il controller invia all’iPad le variazioni di stato e riparte dallo stato completo dopo una riconnessione. Il clock resta sul Raspberry.
- Doppio hotspot opzionale con TP-Link USB a 5 GHz e radio interna a 2,4 GHz. Profili AES-CCMP con WPS disabilitato, riconoscimento della chiavetta per MAC e controllo della rete interna dopo 45 secondi.
- Con la configurazione predefinita apri http://192.168.51.1:8080 su **DEA Smart DMX** e http://192.168.50.1:8080 su **low_DEA Smart DMX**.

**Aggiornamento** — Esporta lo show e aggiorna a banco fermo, con Art-Net spento. L’aggiornamento lascia invariati i profili di rete. Per configurare il doppio hotspot da console locale, con la scheda USB collegata e l’hotspot interno attivo, esegui `sudo smart-dmx-wifi --check` e poi `sudo smart-dmx-wifi`. Se hai già configurato il doppio hotspot con una versione precedente del comando, puoi aggiungere il controllo all’avvio con `sudo smart-dmx-wifi --enable-low`. Consulta la [guida al doppio hotspot](https://github.com/stackoverfio/dea-smart-dmx/blob/v0.6.0-beta.3/RASPBERRY_INSTALL.md#doppio-hotspot-usb).

**Limite noto** — Toccando rapidamente «Tutto On» si può perdere un impulso se la risposta al rilascio precedente arriva in ritardo. Il Test Live attuale prova una pressione lunga. Prima di uno spettacolo verifica anche i tocchi rapidi e la riconnessione con il tuo impianto.

## 0.6.0-beta.2

- Live invia le variazioni di stato e dei singoli fari. Attende la conferma del dispositivo prima di inviare la variazione successiva. Dopo una disconnessione riparte dallo stato completo del Pi.
- Il Raspberry continua a gestire clock e lanci. L’iPad anima l’indicatore del beat e si riallinea periodicamente.
- Ridotto il traffico all’avvio. Il master accorpa i movimenti in attesa e i rinnovi Flash non si sovrappongono.
- La scheda Sviluppatore mostra anche i dati Wi-Fi e TCP disponibili. Verificare su hardware reale la latenza con lo stesso show della beta.1.

## 0.6.0-beta.1

In Impostazioni → Sviluppatore, attiva la modalità sviluppatore e passa alla Live. Tornando alla scheda trovi il report Prestazioni Live con fluidità, traffico ricevuto, tempi JS, ping, comandi e coda del server. La misura non invia comandi. Il report resta in memoria fino alla sessione successiva o al ricaricamento.

## 0.5.0-beta.4

Beta: versione di collaudo, pubblicata come pre-release.

- La sidebar si apre e si chiude toccando il logo; il tasto apposito nella barra in alto non c'è più.
- Tolta la vista Manuale: la Live è l'unica vista di controllo e l'app si apre sempre lì, senza banner da sbloccare. Il vecchio indirizzo #live porta alla Live.
- Sidebar: il tasto DMX (uscita Art-Net) sta in alto, separato da show e comandi del Pi, più grande, verde quando è acceso e rosso quando è spento.
- Live senza riquadri attorno a In onda, pad e Gruppi: le sezioni sono separate da una linea. I gruppi vanno a capo invece di uscire dal bordo; In onda è più basso e con molti gruppi scorre di lato.
- Pad: icone dei gruppi più grandi e più leggibili; il pad attivo in simulazione ha più contrasto.
- Modifica pad: il tasto Salva, con il nome del pad, è una barra fissa in fondo a tutta larghezza, sempre visibile.
- Aggiornamenti: oltre all'ultima versione (consigliata, in cima) si può installare un'altra release del canale, anche precedente. Il ritorno indietro chiede conferma; la release viene riletta da GitHub con il suo SHA-256, il database viene salvato prima e se la versione non si avvia l'installazione torna da sola a quella attuale.
- Schermo collegato al Pi: se il controller non risponde l'overlay dice che il motore si sta riavviando (o che è in corso un aggiornamento) invece di chiedere di controllare la rete. Nella sidebar compare Terminale, che porta il monitor sul terminale (come Ctrl+Alt+F2); per tornare si usa Ctrl+Alt+F7. Sui dispositivi esterni non cambia nulla.
- Impostazioni → Sviluppatore: modalità sviluppatore per dispositivo e diagnostica (versione, uptime, RAM ed event loop del controller, Art-Net e nodi, refresh misurato, latenza WebSocket, CPU, temperatura, interfacce di rete con IP, log recenti).
- Test live nella barra in alto (con la modalità sviluppatore): usa la Live con gli stessi comandi dell’interfaccia (pad, effetti, colori, gruppi, master, BPM, Tutto On, blackout; mai il fumo) e misura latenza, jitter e frame persi. Stop immediato con FERMA o Esc; lo stato di prima torna alla fine, allo stop, alla disconnessione o se il lease scade.

## 0.5.0-beta.3

Beta: versione di collaudo, pubblicata come pre-release.

- Live più essenziale: niente titolo, nome dello show e selettore Affiancata/Manuale/LiveSim; pad sempre affiancati ai controlli, quadrati e dimensionati per stare sullo schermo senza scorrere. La colonna dei controlli è più larga, con schede a tutta larghezza nell'ordine Dimmer, Colore, Movimento e meno riquadri annidati.
- In onda a icone: per ogni gruppo nome, numero di fari, livello, un pallino con il colore reale e le icone dell'effetto dimmer e movimento (il movimento solo per i gruppi che si muovono).
- Smart Show nascosto per ora; il pulsante nella barra compare solo se è rimasto acceso, per poterlo spegnere.
- Tolti Flash gruppo, Strobe e Mix LED dagli altri comandi live. Torna allo show diventa Ripristina colore / dimmer / movimento. Bianco LED, Ambra LED e UV sono tasti tondi senza scritte, separati dalla palette.
- Crea show: per le teste mobili il wizard aggiunge i preset e i pad di movimento Centro, Cerchio, Sweep X e Sweep Y. Gli show esistenti non cambiano.
- Dimmer, Colore e Movimento: effetti sopra e parametri sotto; Music Sync è un solo tasto a tutta larghezza sopra le divisioni, senza l'etichetta Battuta.
- Modifica pad: un solo Salva grande in cima con il nome del pad, impostazioni generali sotto i pad, parametri richiamati dal pad evidenziati nelle schede. Il salvataggio non ridisegna più due volte la pagina e il server calcola lo stato una volta sola.
- Pad attivo a colore pieno invece della cornice: verde con Art-Net acceso, grigio chiaro in simulazione.
- Pad con il nome al centro e, in basso, le icone dei gruppi a cui si applicano. Teste mobili, fari fissi e fumo hanno un'icona dedicata; per i gruppi personalizzati l'icona si sceglie nel Patch e compare anche nei pulsanti dei gruppi e in In onda.
- Latenza, CPU e temperatura in un'unica bubble nella barra, visibile anche su iPad.
- Sidebar: il tasto DMX accende e spegne Art-Net come prima; sotto ci sono Riavvia e Spegni del Raspberry Pi, con conferma.
- Raspberry Pi: Alimentazione e ripristino divisi in due blocchi, con lo stato del ripristino dopo un riavvio e il motivo quando i comandi non sono disponibili.

## 0.5.0-beta.2

Beta: versione di collaudo, pubblicata come pre-release.

- Avvio con monitor: sotto il logo compaiono in verde i passi reali (rete, app, motore DMX, apertura interfaccia) e, per ingannare l'attesa, qualche messaggio dalla console.
- Logo di sistema: allo spegnimento e al riavvio la scritta dice “Spegnimento in corso” o “Riavvio in corso” invece di “Avvio in corso”.
- Kiosk: niente più popup di traduzione di Chromium sul monitor. Disattivati anche salvataggio password, notifiche, accesso a Google e altri avvisi del browser. Dopo l'aggiornamento esegui `sudo smart-dmx-kiosk riavvia` oppure riavvia il Pi.

## 0.5.0-beta.1

Beta: versione di collaudo, pubblicata come pre-release. Nuova veste grafica secondo LINEE-GUIDA-UI-UX.md; Blackout e Reset restano come prima.

- Design system: un'unica scala grafite e colori con un solo significato (verde = luce che esce davvero, ambra = in coda, ciano = preparazione, rosso = pericolo, selezione neutra). Testo minimo 11 px, numeri in carattere mono, hover solo con il mouse, pulsanti disabilitati tratteggiati invece che trasparenti.
- Barra superiore identica in tutte le view: Smart, Fumo e Tutto On sempre al loro posto (con lucchetto fuori dalla Live), pill di uscita SIMULAZIONE / ART-NET LIVE che diventa verde solo con Art-Net acceso, fonte del BPM colorata (DJ Link, link perso) e indicatore della battuta. Il reset di fase ha un'icona diversa dal Reset.
- Live: all'avvio si apre la Live; se il controllo è sul Manuale si vedono pad e In onda in sola lettura con un banner compatto, e prendere il controllo chiede conferma. Pad con barra di stato, verde pieno solo con uscita reale, coda che pulsa a tempo.
- Conferme scure dentro l'app al posto dei dialoghi bianchi del sistema; pad, preset, palette e gruppi si rimuovono con un Annulla di 5 secondi. La schermata di disconnessione spiega che lo show continua sul controller.
- Navigazione Suona / Prepara / Sistema, con Show in sidebar e una striscia ciano nelle pagine di preparazione. Su telefono in basso restano Live, Manuale e LiveSim più il menu Prepara.
- Un solo vocabolario: faro invece di apparecchio, effetti e zone in italiano anche in Smart Show.
- Wizard con passi numerati; Patch con Sposta e Rimuovi in un menu di riga; Calibrazione con Gruppi e Fari separati; scelte multiple a chip; Stage con i nomi dei fari; LiveSim in grafite; Impostazioni con sotto-menu verticale e icone dedicate; fader del Manuale più larghi.
- Caratteri compatti installati nell'app e disponibili anche offline: Inter per il testo, Barlow Semi Condensed per barra, etichette, intestazioni e chip (licenza SIL OFL).
- Patch: ogni riga si riordina trascinando la maniglia. L'universo proposto è sempre 1 (Aggiungi fari, vista DMX, wizard); gli show salvati non cambiano.
- Latenza con il controller nella barra, con LED verde, ambra o rosso. La schermata di collegamento indica da quanto manca il controller e i tentativi; riavvio e spegnimento del Raspberry Pi hanno schermate dedicate su tutti i dispositivi collegati.

## 0.4.0-beta.7

Beta: versione di collaudo, pubblicata come pre-release.

- Kiosk: dopo il logo di avvio lo schermo restava sul login perché l'interfaccia partiva su un terminale non in primo piano. Ora il kiosk porta in primo piano il proprio terminale prima di aprirsi.

## 0.4.0-beta.6

Beta: versione di collaudo, pubblicata come pre-release.

- Kiosk: `smart-dmx-kiosk installa` si fermava a metà sui Pi preparati con Raspberry Pi Imager (cmdline.txt senza a capo finale), lasciando arcobaleno, scritte e login. Se l'hai già eseguito, rilancialo dopo l'aggiornamento.
- Il kiosk viene attivato anche se logo o boot silenzioso non si possono configurare.

## 0.4.0-beta.5

Beta: versione di collaudo, pubblicata come pre-release.

- Schermo locale sul Raspberry (kiosk): con un monitor HDMI o touch collegato l'interfaccia si apre a tutto schermo, senza Wi-Fi, iPad o PC. Si attiva una volta con `sudo smart-dmx-kiosk installa` (serve Internet) e un riavvio.
- Boot silenzioso: logo e barra di caricamento al posto delle scritte di avvio.
- Monitor collegato a Pi acceso: l'interfaccia si apre da sola; comandi `smart-dmx-kiosk avvia`, `ferma`, `terminale`, `schermo`, `stato`. Terminale con Ctrl+Alt+F2, ritorno con Ctrl+Alt+F7.
- Il browser ha priorità più bassa del controller luci: un suo crash non tocca l'uscita DMX.

## 0.4.0-beta.4

Beta: versione di collaudo, pubblicata come pre-release.

- Nuova Live affiancata (pulsante “Affiancata” nella Live, scelta per dispositivo): pad 4×4 a sinistra e controlli sempre visibili a destra, da 900 px in su. La Live classica resta disponibile.
- Ogni pad mostra la dissolvenza accanto alla partenza.
- Stili divisi in file per area, senza cambi visibili.

## 0.4.0-beta.3

Beta: versione di collaudo, pubblicata come pre-release.

- Navigazione raggruppata: Live (Live, Manuale, LiveSim), Show (Smart Show, Preset, Stage), Setup (Patch, Calibrazione, Fixture), Sistema (Impostazioni, Monitor DMX, Raspberry Pi).
- Top bar su una riga anche su iPad: stato e dettagli del collegamento al tocco, Reset solo icona, CPU del Pi nascosta finché la barra laterale è aperta.
- Logo solo nella barra laterale; la barra contratta resta come colonna di icone con il simbolo invece di sparire (su telefono il simbolo resta in alto).
- Fumo: il pulsante dice sempre “Fumo”, verde quando è attivo e attenuato durante il raffreddamento (secondi nel suggerimento).
- Nella Live i parametri toccati a mano (colore, dimmer, movimento) vincono sui pad, anche premuti dopo, finché premi “Rilascia manuale” in In onda o “Torna allo show” sul singolo parametro. Nella vista Manuale resta la regola di prima: vince l’ultimo comando.

## 0.4.0-beta.2

Beta: versione di collaudo, pubblicata come pre-release.

- Con Art-Net acceso i campi bloccati (patch, destinazione Art-Net, profili usati) restano visibili ma disattivati, con il motivo e il pulsante Spegni Art-Net accanto: niente più errori dopo aver modificato. Il nome del faro si cambia anche dal vivo.
- Un solo termine in tutta l’app: “Spegni Art-Net” al posto di “Passa in simulazione”.
- Codice dell’interfaccia riorganizzato in moduli e controlli più rigidi, senza cambi visibili: più test automatici su patch, wizard, calibrazione e impostazioni.

## 0.4.0-beta.1

Beta: versione di collaudo, pubblicata come pre-release.

- Con Art-Net acceso restano bloccati solo patch, profili usati dal patch, limiti assoluti e destinazione Art-Net. Fumo, libreria fixture e il resto delle impostazioni si modificano dal vivo.
- Con Art-Net acceso si può passare a uno show con lo stesso patch e la stessa destinazione: conferma e dissolvenza di 2 secondi, senza blackout. Gli show con un impianto diverso restano caricabili solo in simulazione.
- Test dell’interfaccia con Playwright (solo sviluppo, il Pi resta senza dipendenze): `npm run e2e` apre il controller in simulazione su iPad e desktop e controlla tutte le pagine, BPM e patch. Gira anche in CI.
- Uscendo dalla Live mentre il controllo è su Manuale, lo spegnimento dell’anteprima non viene più rifiutato dal controller.
- Wizard Crea show: la calibrazione si fa per gruppo come nella pagina Calibrazione (Tutte le teste, gruppi, singoli fari, faro guida). Zona e centro si riportano sulle teste scelte adattati ai loro limiti, e la prova muove tutto il gruppo.
- Patch: modificando un faro, una barra dell’universo mostra subito dove cade e se si sovrappone ad altri fari o supera il canale 512, con il primo indirizzo libero. Salva resta disattivato finché l’indirizzo non è valido. Nella vista DMX sono elencati i canali liberi.

## 0.3.0

Promossa dalla 0.3.0-beta.2, con lo stesso codice.

- Safari su iPad (iPadOS 26) a volte lascia il collegamento con il controller bloccato: l’app ora ricarica da sola la pagina dopo 8 secondi, al massimo una volta ogni 30 secondi.
- Il journal del Pi registra collegamenti dei dispositivi, errori dell’interfaccia e, in Live, la regolarità del motore (frame, transizioni, beat).
- Dopo un aggiornamento del controller l’app aperta su iPad o PC si ricarica da sola: il server comunica la sua versione al collegamento e una pagina rimasta della versione precedente non resta bloccata su “Connessione al controller”.
- Un errore dell’interfaccia nel gestire i messaggi del controller compare come avviso, invece di lasciare l’app bloccata senza spiegazioni.
- Strobo dimmer più regolare: ogni lampo resta acceso almeno due frame e non viene mai saltato quando i frame Art-Net arrivano irregolari.
- Il pulsante Fumo nella barra in alto resta “Fumo” mentre emette e diventa solo verde: il testo “Fumo attivo” allargava la barra.
- Gli ordini spaziali di movimento, colore e dimmer seguono le righe della griglia del palco (12 × 8). Da sinistra a destra, dal centro e dall’esterno si distribuiscono dentro ogni riga, con le righe in parallelo. Davanti/dietro fa un passo per riga. I fari nella stessa cella contano come un solo punto.
- Un effetto dato a più gruppi insieme si distribuisce su tutti i loro fari come un unico gruppo, anche dopo il ripristino dello show.
- Nuovo effetto dimmer **Strobo**: lampi secchi dal minimo al massimo, senza dissolvenza, con durata del lampo regolabile. La fase viene dal clock del beat, quindi fari di tipo diverso scattano nello stesso frame anche se sono entrati nell’effetto in momenti diversi. Limite di 12 lampi al secondo (sedicesime fino a 180 BPM): oltre, la velocità si dimezza restando a tempo. Ogni lampo dura almeno un frame Art-Net.
- Tolti gli effetti dimmer Wave, Fade e Bounce, varianti di Impulso. Show, preset e backup che li usano si aprono convertiti in Impulso con morbidezza al massimo.
- Il cursore della forma del dimmer compare solo dove serve, con un nome per effetto: Morbidezza (Impulso), Coda (Beat Pulse), Larghezza (Sequenza), Durata lampo (Strobo).
- Nuovo cursore **Transizione effetti** in Live (da 0 a 3 s, salvato sul dispositivo) per la dissolvenza al cambio effetto.
- Tolto l’interruttore “Abilita comando strobe manuale” dalle Impostazioni: il tasto Strobe è disponibile quando i fari hanno un canale strobe. Resta il limite strobe.
- Il preset automatico “Strobo” usa il nuovo effetto (sedicesime a tempo).
- Aggiornamento del Raspberry da file in Impostazioni → Aggiornamenti: si sceglie l’installer (e il suo .sha256) dal PC o dall’iPad, l’app verifica impronta, contenuto e versione, mostra l’avanzamento e installa con backup e ripristino automatico. Non servono SSH né sudo.
- Canale aggiornamenti **Stabile / Beta** in Impostazioni → Aggiornamenti. Stabile (predefinito) propone solo le versioni collaudate; Beta anche le pre-release pubblicate su GitHub. Le versioni beta (`0.3.0-beta.1`) sono riconosciute anche nell’aggiornamento da file.
- Clock: un solo menu **Sorgente** (Interna / Tap, Simulazione, Pioneer XDJ‑XZ) con scelta del deck e riga di stato. Le impostazioni salvate vengono lette come prima.
- Se il segnale Pioneer cade, il clock tiene l’ultimo BPM invece di tornare al valore manuale. TAP o BPM manuale riprendono il comando.
- La porta USB della XDJ‑XZ viene riconosciuta dal MAC e proposta in Impostazioni → Pioneer. Diagnosi con indicazioni su cosa fare.
- Sospesa la prova Pro DJ Link attiva: tolti scheda, comando `smart-dmx-annuncia-djlink` e installazione. Resta la sola ricezione.

## 0.2.9

- Corretto l’aggiornamento OTA avviato da un Raspberry con la 0.2.7. Il servizio può leggere il codice e gli asset estratti con permessi restrittivi.
- L’app recupera l’esito OTA dopo il riavvio del servizio e mostra eventuali errori dopo la riconnessione.

## 0.2.8

- Aggiornamento Raspberry da PowerShell con un comando per generare il pacchetto, trasferirlo e verificare il servizio.
- La pagina **Raspberry Pi** offre spegnimento, riavvio e ripristino dello show attivabile dall’operatore. L’uscita Art-Net riparte dopo la conferma del nodo.
- L’app mostra un overlay quando perde il controller. I comandi si riattivano dopo la riconnessione.

- Aggiornamento Raspberry con verifica di prontezza e ripristino di programma, unità e database in caso di errore.
- Pro DJ Link riconosce l’adattatore Pioneer per MAC. La scheda raccoglie salvataggio, diagnosi e modalità di prova.
- I frame DMX sul WebSocket sono riservati al Monitor DMX. Per il MIDI in coda conta l’ultimo valore.
- Art-Net usa l’ultima mappa durante il silenzio del nodo e rispetta gli universi di una nuova risposta.

- Con l'app in background (altra scheda o app, iPad bloccato) la connessione con il controller si chiude e si riapre da sola al ritorno, senza nuovo accesso: niente più copie dimenticate dell'app che consumano Wi-Fi.
- L'hotspot creato dal wizard di rete disattiva il risparmio energetico del Wi-Fi: sul Pi il chip in modalità access point con power save poteva bloccarsi e riavviare la rete.
- Wi-Fi lento: l'app si riconnette dopo 10 s di silenzio (non più 4) e il controller non accoda più lo stato verso un client che non lo smaltisce, evitando riconnessioni a catena che saturavano la rete.
- Su iPad i pulsanti rispondono anche al tocco di un secondo dito mentre il primo tiene premuto Fumo o Strobe.
- **Tutto On** resta acceso finché il tasto è premuto e porta tutte le luci al dimmer pieno in bianco; non coinvolge il fumo né le ottiche. Lo stesso vale per Flash gruppo.
- Sessioni salvate nel database (solo l'hash del token): restano valide dopo un riavvio del Pi. Scadono dopo 7 giorni senza uso (1, 3, 7, 14 o 30 configurabili) e mai mentre il dispositivo è collegato.
- Nuova scheda **Impostazioni → Dispositivi**: elenco dei dispositivi con stato e ultimo uso, nome personalizzato, disconnessione singola o di tutti gli altri.
- Installazione e aggiornamento preparano la nuova versione in `/opt/smart-dmx.new` e la sostituiscono con una rinomina: i file rimossi non restano più in `/opt` e, se qualcosa fallisce, si torna alla versione precedente con il servizio riavviato.
- Configurazione di rete guidata: il controllo dei profili attivi avviene dentro il checkpoint di NetworkManager, così un errore ripristina la rete precedente invece di lasciare il Pi irraggiungibile.
- La preparazione della porta LINK per Pro DJ Link sopravvive a riavvii e reinserimenti dell'adattatore USB. Messaggio chiaro se manca `tc`.
- Una richiesta WebSocket rifiutata e interrotta dal client non fa più uscire il server.
- Uscendo da Live, allo spegnimento e a fine prova wizard il frame di blackout viene ripetuto per 300 ms prima di chiudere il socket.
- Un errore del motore non termina più il worker: l'uscita passa in blackout di sicurezza, continua a trasmettere e lo segnala. Si riprende togliendo il blackout.
- Se la porta UDP 6454 non si apre in Live il worker ritenta ogni 2 secondi e l'interfaccia mostra l'avviso.
- In unicast un universo già confermato dal nodo continua a uscire anche se l'ArtPoll tace, con avviso "il nodo non risponde".
- Con i limiti fumo disattivati resta un tetto all'erogazione continua: 20 s di default, da 5 a 120 s in Impostazioni.
- Il secondo dito non rilascia più Fumo, Tutto On o Strobe tenuti dal primo.
- Un beat Pro DJ Link perso non sposta più il clock sull'altro deck.
- Corretto l'indice dell'effetto Alternating con fase negativa; `color.reverse` viene validato.
- Lo stato Live del server segue il worker: un timeout sul cambio di modalità non sblocca più patch e limiti assoluti mentre trasmette.
- Un client lento non perde più in silenzio i messaggi di desk e configurazione: viene chiuso e si riconnette con lo stato aggiornato.
- Un avvio di aggiornamento fallito non lascia Live bloccato: il blocco viene rilasciato al controllo successivo e scade comunque dopo 10 minuti.
- L'interfaccia rileva un collegamento morto senza evento di chiusura (cambio Wi-Fi, risveglio dell'iPad) e si riconnette con attese crescenti.
- Se il controller non risponde all'apertura, l'app mostra "Controller non raggiungibile" e riprova invece del login.
- Le chiamate API hanno un timeout (3 s per i comandi): una richiesta bloccata non trattiene i comandi successivi.
- In Safari il master fader non viene più riscritto dal server mentre lo trascini.
- Fermando il lettore USB MIDI anche `amidi` viene chiuso e la porta ALSA torna libera.

## 0.2.7

- Clock Pioneer combinato. I fader MIDI scelgono il deck e i beat Pro DJ Link forniscono BPM e fase.

## 0.2.6

- Scheda Pioneer con diagnosi Pro DJ Link passiva, stato della prova attiva e lettura USB MIDI dei fader in tempo reale.

## 0.2.5

- Diagnosi USB MIDI in ingresso per i fader della XDJ-XZ, il crossfader e le assegnazioni A, THRU e B.

## 0.2.4

- Prova Pro DJ Link attiva da terminale, limitata agli annunci di presenza e alla risoluzione ARP. La ricezione passiva resta quella predefinita.

## 0.2.3

- Diagnosi Pro DJ Link per deck con pitch, segnali mixer, fonte e validità del BPM, contatori e tempi dei beat.

## 0.2.2

- Pro DJ Link usa i canali On Air per scegliere il deck in Automatico e mantiene la sorgente durante il mix quando entrambi sono On Air.

## 0.2.1

- Pro DJ Link aggancia il nuovo Tempo Master dal suo primo stato valido, anche prima del successivo beat. La barra BPM mostra il numero del deck attivo e la diagnosi mostra i segnali Play, Sync e On Air ricevuti.

## 0.2.0

- Aggiornamenti Raspberry dall’app tramite la rete DHCP dedicata, con changelog GitHub e verifica SHA-256.
- Correzione del selettore Pro DJ Link per gli adattatori Ethernet USB rilevati dal Raspberry.
- Documentazione per installazione, configurazione di rete e pubblicazione delle release. Licenza MIT.

## 0.1.0

- Motore DMX autonomo, controller browser, SQLite, websocket autenticato e location demo.
- Calibrazione per testa mobile e zona, effetti live a layer, palette, preset e Smart Show.
- LiveSim mostra i fasci in una scheda separata, con proiezione indicativa da Stage e telemetria del motore.
- Filtri per gruppo e trasferimento proporzionale della zona Pan/Tilt tra le teste, con centri e limiti individuali.
- Giochi colore A/B a BPM per due gruppi, con scambio, dissolvenza incrociata e colore fisso.
- Libreria Show con creazione, copia, salvataggio dei controlli live e richiamo dell'impianto in blackout.
- BeamZ MHL74 8CH/13CH e BT410 PAR 10CH/22CH con icone PNG e range DMX del manuale.
- Patch multiplo con scelta esplicita della modalità, quantità, prima disponibilità contigua e salvataggio atomico.
- Vista Patch DMX da 1 a 512 con blocchi trascinabili, controllo conflitti e rimozione diretta dalla griglia o dalla Lista.
- Interruttore per show dei limiti di durata e pausa del fumo.
- Password di accesso alternativa alla chiave del server, con recupero via chiave e reset da terminale.
- Art-Net unicast/broadcast, monitor DMX, discovery e protezioni dei comandi momentanei.
- PWA locale e configurazione per systemd. Prima consegna destinata al collaudo con l’impianto reale.
