# Guida all’uso di DEA SMART DMX

Questa guida accompagna l’operatore dal primo avvio alla serata. Per l’installazione sul Raspberry Pi segui [RASPBERRY_INSTALL.md](RASPBERRY_INSTALL.md). Per i dettagli tecnici e le API leggi [DEVELOPMENT.md](DEVELOPMENT.md).

## Indice

1. [Concetti di base](#1-concetti-di-base)
2. [Primo avvio su PC](#2-primo-avvio-su-pc)
3. [L’interfaccia](#3-linterfaccia)
4. [Creare uno show](#4-creare-uno-show)
5. [Patch: aggiungere i fari](#5-patch-aggiungere-i-fari)
6. [Calibrazione delle teste mobili](#6-calibrazione-delle-teste-mobili)
7. [Stage: disporre i fari](#7-stage-disporre-i-fari)
8. [Live: suonare le luci con i pad](#8-live-suonare-le-luci-con-i-pad)
9. [Manuale: controllo diretto](#9-manuale-controllo-diretto)
10. [Preset, palette e Smart Show](#10-preset-palette-e-smart-show)
11. [Clock e musica](#11-clock-e-musica)
12. [Passare dalla simulazione all’impianto reale](#12-passare-dalla-simulazione-allimpianto-reale)
13. [Impostazioni](#13-impostazioni)
14. [Backup e aggiornamenti](#14-backup-e-aggiornamenti)
    - [Monitor collegato al Raspberry (kiosk)](#monitor-collegato-al-raspberry-kiosk)
15. [Scorciatoie da tastiera](#15-scorciatoie-da-tastiera)
16. [Checklist per la serata](#16-checklist-per-la-serata)
17. [Risoluzione dei problemi](#17-risoluzione-dei-problemi)
18. [Glossario](#18-glossario)

## 1. Concetti di base

- **Server e browser.** DEA SMART DMX è un programma che gira sul PC o sul Raspberry Pi. L’interfaccia si apre nel browser di qualunque dispositivo sulla stessa rete. Se chiudi il browser lo show continua, perché le luci sono calcolate dal server.
- **Simulazione e Art-Net.** All’avvio il controller è sempre in **simulazione** e in **blackout**: calcola lo show ma non trasmette nulla ai fari. La trasmissione Art-Net verso il nodo DMX si accende solo con una conferma esplicita.
- **Show.** Uno show raccoglie l’intero impianto di una location: patch, gruppi, calibrazioni, posizioni sullo Stage, preset, pad di Live e impostazioni di rete. Puoi avere più show e passare dall’uno all’altro.
- **Profili fixture.** Descrivono i canali DMX di un modello di faro. Sono comuni a tutti gli show.
- **Layer.** Ogni gruppo di fari ha tre livelli principali indipendenti: **Colore**, **Dimmer** e **Movimento**, più le **Ottiche** dove presenti. Preset e pad possono richiamarli insieme o separatamente.

## 2. Primo avvio su PC

1. Installa [Node.js 24 LTS](https://nodejs.org/) (versione 24.14 o successiva).
2. Scarica `Smart-DMX-<versione>.zip` dalle [release](https://github.com/stackoverfio/dea-smart-dmx/releases) ed estrailo.
3. Fai doppio clic su `start-windows.cmd` nella cartella `smart-dmx`. In alternativa apri PowerShell nella cartella ed esegui `node server/app.mjs`.
4. Il browser si apre su [http://127.0.0.1:8080](http://127.0.0.1:8080). Lascia aperta la finestra del terminale finché usi il controller.
5. Al primo avvio il server crea la **chiave di accesso** nel file `data\access-key`. Aprila con il Blocco note, oppure da PowerShell:

   ```powershell
   Get-Content .\data\access-key
   ```

6. Incolla la chiave nella pagina di accesso. Da **Impostazioni → Sicurezza** puoi poi creare una password personale più comoda (da 12 a 128 caratteri). La chiave resta valida come recupero.

Per controllare il PC da un iPad o da un telefono sulla stessa rete, avvia il server con `$env:DMX_HOST='0.0.0.0'` prima di `node server/app.mjs` e apri l’indirizzo IP del PC alla porta 8080.

## 3. L’interfaccia

**Barra laterale.** Contiene le pagine: Live, Manuale, LiveSim, Patch, Calibrazione, Stage, Smart Show, Preset, Fixture, Impostazioni, Monitor DMX e Raspberry Pi. In fondo trovi il **menu Show** e l’interruttore **Art-Net**. Il pulsante in alto a sinistra chiude la barra per avere più spazio.

**Barra superiore.**

| Elemento | Funzione |
| --- | --- |
| Stato | **SIMULAZIONE** o trasmissione attiva, con il nodo collegato |
| CPU e temperatura | Solo sul Raspberry. Un tocco apre la diagnostica |
| BPM, TAP, reset fase | Tempo musicale. TAP calcola il BPM dai tocchi |
| MASTER | Livello generale di tutte le luci |
| Fumo, Tutto On | In Live e Manuale, comandi a pressione: agiscono solo finché tieni premuto |
| Reset | Spegne tutti i dimmer, porta le teste in posizione di riposo e annulla i comandi in attesa |
| BLACKOUT | Spegne tutte le uscite luminose. Ha sempre la precedenza |

**LiveSim** apre in una nuova scheda il palco virtuale con i fasci in movimento. **Monitor DMX** mostra i 512 canali di ogni universo, la frequenza di invio e la diagnostica di rete.

## 4. Creare uno show

Apri il **menu Show** in fondo alla barra laterale e scegli **Gestisci show**. Hai tre strade:

- **Show vuoto.** Parte senza fari, da completare in Patch.
- **Copia dell’impianto attivo.** Utile per una location simile.
- **Nuovo show guidato.** Scegli **Avvia wizard** e segui i passi:
  1. Aggiungi i modelli di faro, la modalità DMX, la quantità e l’universo.
  2. Controlla il patch proposto.
  3. Calibra le teste mobili, se ci sono.
  4. Disponi i fari sullo Stage.
  5. Scegli i preset automatici. Il wizard riempie i 16 pad del primo banco prima di usare il secondo.

  Con **Attiva prova Art-Net** i fari del wizard si accendono in bianco al 50% sul nodo dello show corrente, così controlli subito indirizzi e cablaggio. La prova si spegne alla fine del wizard.

**Salva show attivo** memorizza anche effetti, BPM, livelli e giochi colore correnti. Il caricamento di uno show parte sempre in blackout ed è possibile solo in simulazione.

## 5. Patch: aggiungere i fari

1. Imposta sul faro la modalità DMX (per esempio 13CH) e annota l’indirizzo di partenza.
2. In **Patch** premi **Aggiungi fari**, cerca il modello per nome o foto, scegli la stessa modalità e la quantità.
3. L’anteprima mostra i blocchi DMX liberi. Conferma, e il controller assegna gli indirizzi contigui disponibili.
4. Nella vista **DMX** puoi trascinare un blocco su canali liberi o selezionarlo per cambiare indirizzo. Nella vista **Lista** rimuovi un faro dalla sua riga.
5. Imposta sui fari reali gli stessi indirizzi del patch.

Il patch genera da solo due gruppi: **Teste mobili** (fari con Pan/Tilt) e **Fari fissi** (PAR, wash e simili), con i relativi preset dimmer **On**, **Strobo** e **Gioco dimmer**.

**Fari non presenti nel catalogo.** In **Fixture** puoi creare un profilo, importarne uno in formato JSON nativo oppure da Open Fixture Library (OFL). I profili importati da OFL entrano come “da verificare”: controllali sul manuale prima dell’uso. Il formato è descritto in [FIXTURE_FORMAT.md](FIXTURE_FORMAT.md).

Catalogo incluso: BeamZ MHL74 (8CH/13CH), BeamZ BT410 PAR (10CH/22CH), Mac Mah Flat PAR 7×12W, una testa mobile generica 9CH e una macchina del fumo 1CH.

## 6. Calibrazione delle teste mobili

La calibrazione dice al controller dove possono puntare le teste, così gli effetti di movimento restano dentro la pista e non finiscono sul pubblico o sul soffitto.

1. In **Calibrazione** tocca uno o più fari o gruppi.
2. Isola il **faro guida**: si accende in bianco al 50% mentre il resto dello show continua.
3. Trascina i bordi della **zona creativa** (dove si muovono gli effetti) e, in simulazione, dei **limiti massimi** (oltre i quali la testa non va mai).
4. Avvia il loop **Cerchio** o **Quadrato** per verificare la zona dal vivo.
5. Con un faro selezionato usa **Salva singolo**. Con più fari il salvataggio adatta la zona alla corsa di ciascuna testa, mantenendo limiti e orientamento individuali.

Il centro segue la zona. Per mirare a un punto diverso attiva **Centro indipendente** in **Orientamento, movimento e zone**.

## 7. Stage: disporre i fari

In **Stage** trascina i fari nella posizione reale e premi **Salva posizioni**. Puoi ruotare un faro, identificarlo (si accende al 14%) e salvare più layout con nome.

Le posizioni servono agli effetti spaziali: in **Ordine dei fari** scegli se colore e dimmer scorrono da sinistra a destra, dal fondo al fronte e così via. **Ordine nel patch** usa invece la sequenza del patch. LiveSim usa le stesse posizioni.

Il palco è una griglia di 12 colonne per 8 righe, e i fari nello stesso quadrato contano come un solo punto. Gli ordini da sinistra a destra, da destra a sinistra, dal centro e dall’esterno lavorano **dentro ogni riga**: il faro più a sinistra di ogni riga parte insieme agli altri primi, e tutte le righe girano in parallelo. Gli ordini davanti/dietro fanno un passo per riga. Se selezioni più gruppi e scegli un effetto, i fari di tutti quei gruppi si distribuiscono insieme, come un unico gruppo.

## 8. Live: suonare le luci con i pad

Live è la pagina per la serata: due banchi da 16 pad, con l’area **In onda** che mostra cosa sta andando.

- **Prendere il controllo.** Live e Manuale non possono comandare insieme. Premi **Usa Live** per trasferire il controllo: il look in corso resta, i comandi momentanei si rilasciano. Dopo un riavvio del server il controllo torna a Manuale.
- **Creare un pad.** Tocca un pad libero o usa **Modifica pad**. Scegli un gruppo, poi **Controlli correnti** per catturare quello che vedi, oppure un preset esistente. Seleziona i layer da includere (Colore, Dimmer, Movimento, Ottiche). Un pad con il solo Dimmer lascia correre colore e movimento.
- **Partenza.** Immediata, al beat successivo o alla misura successiva.
- **Modalità.** **Attiva / Disattiva** si accende e si spegne a ogni tocco. **Flash** è attivo solo finché tieni premuto e poi torna al look sottostante.
- **Tasto rapido.** In **Modifica pad** premi **Assegna tasto** e poi una lettera (A–Z) o una cifra (0–9).
- **Modifica rapida.** I valori locali del pad hanno precedenza sul preset e valgono dal richiamo successivo. Se modifichi un preset predefinito, il pad ne salva una copia con suffisso **(mod)**. Il pad usa il nome della copia se non hai scelto un nome personalizzato.

Sotto i pad:

- **Controlli** apre i pannelli completi di Colore, Dimmer e Movimento.
- **Colori rapidi** applica subito un colore fisso a un gruppo lasciando correre dimmer e movimento.
- **Combo colore** e **Combo dimmer** hanno gruppi, intervalli e comandi di avvio e arresto indipendenti. La linea verde segnala una scheda in esecuzione. Imposta i due gruppi e premi **Avvia combo**. Per modificare un effetto in corso premi **Aggiorna combo**. **Ferma** agisce solo sulla scheda aperta. Il dimmer attenua i valori Live e al 100% di profondità può scendere fino a zero.
- **Accento** usa il colore A come sfondo e sposta il colore B su un solo faro alla volta nell’ordine del patch. Tocca il riquadro del colore per regolare rosso, verde e blu, poi premi **Applica**. Per un solo gruppo apri **Controlli → Colore → Accento**. Scegli due colori diversi nella palette, prima lo sfondo e poi il faro in evidenza. La velocità iniziale è un passo per beat.

**Colori dell’effetto.** Scegli un effetto (per esempio **Sequenza**) e tocca i campioni della palette per includerli o toglierli. Tieni premuto un campione per modificarlo. **Bianco LED**, **Ambra LED** e **UV** compaiono se il gruppo ha quei canali.

**Effetti dimmer.** Fisso, Impulso, Beat Pulse, Sequenza, Strobo, Scintille, Alternato e Casuale. Il cursore della forma cambia nome con l’effetto: Morbidezza, Coda, Larghezza o Durata lampo. Lo Strobo fa lampi secchi a tempo, al massimo 12 al secondo, sincronizzati su tutti i fari.

**Transizione effetti.** Sotto il dimmer di gruppo regola quanto dura la dissolvenza quando cambi effetto, da 0 a 3 secondi. Lo Strobo parte sempre senza dissolvenza.

**Music Sync.** Scegli la battuta dai tasti in riga e attiva **Music Sync** per legare gli effetti al tempo.

## 9. Manuale: controllo diretto

Manuale dà accesso immediato a Colore, Dimmer, Movimento e Ottiche dei gruppi selezionati, senza pad. È utile per programmare, per le prove e come riserva. **Rilascia override** restituisce i gruppi allo Smart Show.

## 10. Preset, palette e Smart Show

- **Preset.** Fotografano i controlli correnti con una transizione in millisecondi. Scegli quali componenti salvare: Movimento, Colore, Dimmer, Ottiche. Si richiamano dalla pagina Preset o dai pad.
- **Palette.** Salva i colori correnti con un nome, da riutilizzare negli effetti e nello Smart Show.
- **Smart Show.** Il controller varia da solo colore, movimento e dimmer a tempo di musica. Imposta profilo (da Ambient a Peak Time), energia, complessità, intervallo in battute (4–32), zone consentite, componenti bloccate ed effetti esclusi. Si accende con **SMART** nella barra superiore. Un comando manuale su un gruppo prevale sullo Smart Show finché non premi **Rilascia override**.

## 11. Clock e musica

Il BPM può venire da:

- **Interno / Tap.** Inserisci il valore o batti **TAP** a tempo. Il pulsante accanto riallinea la fase sul beat.
- **Simulazione musicale.** Per le prove senza musica.
- **Pioneer XDJ-XZ.** Con un adattatore Ethernet USB il controller legge BPM e fase dalla console via Pro DJ Link, in sola ricezione. Con il cavo USB legge anche i fader, per seguire il deck che sta suonando. La sorgente si sceglie in **Impostazioni → Clock → Sorgente**; con Pioneer scegli anche il deck (Automatico dai fader o un deck fisso). I nuovi show usano i fader MIDI in automatico. Se mancano BPM Pioneer validi torna il clock interno, manuale per impostazione predefinita. Il segnale valido riprende il controllo automaticamente. Configurazione e collaudo in [DJLINK_SETUP.md](DJLINK_SETUP.md).

Il controller non analizza l’audio: senza console il tempo è quello impostato a mano.

## 12. Passare dalla simulazione all’impianto reale

1. Configura il nodo Art-Net e la rete come in [ARTNET_SETUP.md](ARTNET_SETUP.md).
2. In **Impostazioni → Rete DMX** premi **Cerca nodi Art-Net**, scegli **Usa indirizzo** sul nodo trovato e salva.
3. Prova tutto in simulazione con **LiveSim** e **Monitor DMX**.
4. Accendi i fari in modalità DMX con gli indirizzi del patch.
5. Tocca l’interruttore **Art-Net** in fondo alla barra laterale e conferma. La trasmissione parte in **blackout**.
6. Rilascia il blackout e alza il master gradualmente, controllando ogni gruppo.

Mentre trasmetti restano bloccati per sicurezza solo patch, profili usati dal patch, limiti assoluti e destinazione Art-Net: per modificarli torna in simulazione con lo stesso interruttore. Tutto il resto (durata e pausa del fumo, libreria fixture, gruppi, pad) si modifica anche dal vivo. Puoi anche passare a un altro show con dissolvenza di 2 secondi, se usa lo stesso patch e la stessa destinazione Art-Net.

## 13. Impostazioni

| Scheda | Contenuto |
| --- | --- |
| Rete DMX | IP del nodo, broadcast di discovery, frequenza di refresh (default 40 Hz), opzioni per nodi datati |
| Pioneer | Interfaccia Pro DJ Link, ingresso USB MIDI dei fader e diagnosi della console |
| Clock | Sorgente del tempo (Interna / Tap, Simulazione, Pioneer), deck da seguire, BPM iniziale e fase |
| Show e backup | Show attivo, nome della location, duplicazione, esporta e ripristina backup |
| Sicurezza | Limiti del fumo (durata e pausa), strobo manuale e relativo limite, password di accesso |
| Dispositivi | Chi è collegato (tipo di dispositivo, IP, ultimo uso), nome di ogni dispositivo, pulsanti **Disconnetti** e **Disconnetti tutti gli altri**, durata delle sessioni senza uso (1, 3, 7, 14 o 30 giorni, predefinito 7). Un dispositivo collegato non viene mai disconnesso per inattività. |
| Aggiornamenti | Solo sul Raspberry: nuove versioni da GitHub con changelog |
| Sviluppatore | Interruttore della **modalità sviluppatore** (vale solo per il dispositivo in uso), ultimo report del Test live e diagnostica: versione, uptime, RAM e event loop del controller, stato di Art-Net e nodi, refresh misurato, latenza WebSocket, CPU, temperatura, interfacce di rete con IP e log recenti |

**Test live.** Con la modalità sviluppatore attiva compare **Test live** nella barra in alto. Dopo una conferma apre la Live e la usa come faresti tu: master, BPM e TAP, effetti dimmer, colore e movimento, velocità, colori rapidi, gruppi, pad (Flash compresi), Tutto On, una raffica di tocchi veloci, Ripristina dimmer / colore / movimento e blackout. Il fumo non viene mai usato. Con Art-Net acceso i fari reali si muovono. **FERMA**, Esc o un tocco su qualsiasi comando fermano subito il test (Blackout ferma e oscura). Alla fine, allo stop, se il dispositivo si scollega o se un altro dispositivo prende il controllo, il controller ripristina lo stato di prima. Il report mostra latenza dei comandi e del WebSocket, frame del motore, jitter, frame persi ed errori Art-Net; **Copia report** lo copia in JSON.

## 14. Backup e aggiornamenti

**Backup.** In **Impostazioni → Show e backup** premi **Esporta backup** per scaricare un file JSON con tutti gli show. Il file non contiene chiave né password. Per ripristinarlo, o per portare gli show dal PC al Raspberry, usa **Ripristino JSON**. Fai un backup prima di ogni serata e dopo ogni modifica importante.

**Aggiornare sul Raspberry.** A show fermo collega la porta Ethernet del Pi a un router con Internet. In **Impostazioni → Aggiornamenti** compare la nuova versione con il changelog. Spegni Art-Net e premi **Installa aggiornamento**: il controller verifica l’installer e riavvia l’app. **Senza Internet sul Pi** scarica dalla release `Installa-Smart-DMX-Raspberry.sh` e il suo `.sha256` sul PC o sull’iPad. In **Aggiorna da file** selezionali insieme: l’app carica il pacchetto, ne verifica impronta e contenuto, mostra la versione e chiede conferma prima di installarlo. Se l’installazione fallisce il Pi torna da solo alla versione precedente. **Canale Stabile o Beta.** Nella stessa pagina il canale **Stabile** (predefinito) propone solo versioni già collaudate dal vivo. **Beta** propone anche le versioni di prova, da usare per collaudare le novità e non prima di uno spettacolo importante. Tornando a Stabile il Pi resta sulla beta installata fino alla prossima versione stabile. Altre alternative da terminale sono in [RASPBERRY_INSTALL.md](RASPBERRY_INSTALL.md#6-prova-il-cambio-cavo-e-aggiorna).

**Aggiornare sul PC.** Chiudi il server, estrai la nuova versione in una cartella nuova e copia la cartella `data` dalla vecchia installazione.

### Monitor collegato al Raspberry (kiosk)

Con un monitor HDMI (o un display touch) collegato al Pi puoi usare DEA SMART DMX senza iPad, senza PC e senza Wi-Fi: l’interfaccia si apre direttamente sul monitor. Al boot non compaiono scritte né terminale, solo il logo e una barra di caricamento finché il controller è pronto. Lo schermo locale accede da solo, senza password, e compare in **Impostazioni → Dispositivi** come **Schermo locale**.

**Attivazione, una sola volta.** Con il Pi collegato a Internet, da SSH esegui `sudo smart-dmx-kiosk installa`, poi `sudo reboot`. Da quel momento il kiosk parte da solo al boot se trova un monitor; senza monitor il Pi si comporta come prima.

**Sicurezza dello show.** Il browser è un servizio separato dal controller luci, con priorità più bassa per processore e memoria: se il browser si blocca, si chiude o viene fermato, le luci continuano senza interruzioni e il kiosk si riapre da solo dopo qualche secondo.

| Comando | Cosa fa |
| --- | --- |
| `smart-dmx-kiosk avvia` | Apre l’interfaccia sul monitor, anche se lo hai collegato a Pi già acceso. Con `--forza` parte anche se il monitor non viene rilevato |
| `smart-dmx-kiosk ferma` | Chiude l’interfaccia e mostra il login del terminale. Resta chiusa finché non la riavvii o riaccendi il Pi |
| `smart-dmx-kiosk riavvia` | Riapre il browser |
| `smart-dmx-kiosk terminale` | Passa al terminale lasciando l’interfaccia aperta in secondo piano |
| `smart-dmx-kiosk schermo` | Torna all’interfaccia (la avvia se serve) |
| `smart-dmx-kiosk stato` | Mostra kiosk, monitor rilevati, memoria del browser e boot silenzioso |
| `smart-dmx-kiosk auto on` / `off` | Avvio automatico al boot e quando colleghi un monitor a Pi acceso (attivo dopo l’installazione) |
| `smart-dmx-kiosk boot-silenzioso on` / `off` | Logo al boot oppure le normali scritte di avvio |
| `smart-dmx-kiosk rimuovi` | Disattiva il kiosk e ripristina il boot normale. Il controller non viene toccato |

I comandi chiedono la password di `sudo` quando serve. **Monitor collegato a Pi acceso:** con l’avvio automatico attivo l’interfaccia si apre da sola dopo un paio di secondi; altrimenti usa `smart-dmx-kiosk avvia` da SSH o da terminale.

**Raggiungere il terminale senza rete.** Collega una tastiera USB al Pi e premi **Ctrl+Alt+F2**: compare il login del terminale (utente e password del Pi). Da lì puoi usare tutti i comandi qui sopra. Per tornare all’interfaccia premi **Ctrl+Alt+F7** oppure esegui `smart-dmx-kiosk schermo`. Le eventuali scritte di errore del boot sono su **Ctrl+Alt+F3**.

**Personalizzare lo schermo.** Nel file facoltativo `/etc/smart-dmx/kiosk.env` puoi indicare `KIOSK_SCALA=1.25` per ingrandire l’interfaccia su schermi piccoli e `KIOSK_OPZIONI="--disable-gpu"` se il monitor resta nero; poi esegui `smart-dmx-kiosk riavvia`. Per la diagnosi: `journalctl -u smart-dmx-kiosk -n 50`.

## 15. Scorciatoie da tastiera

Sul kiosk apri **Hardware → Schermo locale → Tastiera virtuale**. In modalità **Automatica** tocca un campo per scrivere. **Sempre attiva** la apre anche con il mouse. **Disattivata** la nasconde. La scelta resta sullo schermo locale. I browser remoti mantengono la tastiera del dispositivo. Per numeri e indirizzi Art-Net compare il tastierino. Premi **Invio** o tocca fuori per chiudere. Se la pagina prevede **Salva**, premilo per applicare le modifiche.

| Tasto | Azione |
| --- | --- |
| Esc | Blackout acceso / spento (annulla l’assegnazione di un tasto in corso) |
| Canc | Reset master |
| Spazio (tenuto) | Fumo, con i limiti di sicurezza attivi |
| A–Z, 0–9 | Pad a cui il tasto è assegnato, in Live |
| Invio (tenuto) | Pad Flash selezionato |

## 16. Checklist per la serata

**Prima**

- [ ] Backup aggiornato degli show.
- [ ] Show corretto caricato, in simulazione.
- [ ] Nodo Art-Net acceso e trovato da **Cerca nodi Art-Net**.
- [ ] Fari in modalità DMX con gli indirizzi del patch.
- [ ] Prova in LiveSim e Monitor DMX.
- [ ] Art-Net acceso, blackout rilasciato, ogni gruppo controllato a basso livello.
- [ ] Teste mobili verificate con il loop Cerchio entro la zona.
- [ ] Fumo e strobo provati con i limiti attivi.
- [ ] Clock collegato (Tap o XDJ-XZ) e Music Sync verificato.

**Durante**

- Live per i pad, Blackout ed Esc sempre a portata.
- Se perdi la connessione dal tablet, lo show continua: riapri la pagina.

**Dopo**

- Spegni Art-Net, poi i fari.
- **Salva show attivo** se hai creato nuovi look da tenere.

## 17. Risoluzione dei problemi

| Problema | Cosa controllare |
| --- | --- |
| La pagina non si apre | Il server è in esecuzione? Sul Raspberry: `sudo systemctl status smart-dmx`. Indirizzo e porta corretti? |
| Non ricordo la password | Accedi con la chiave del server (`data\access-key` sul PC, `/var/lib/smart-dmx/access-key` sul Pi) oppure esegui `npm.cmd run password:reset` |
| Il nodo non viene trovato | Cavo, alimentazione e IP del nodo nella stessa sottorete del Pi. Prova **Unicast manuale senza discovery** |
| Il nodo è trovato ma i fari non reagiscono | Art-Net acceso? Blackout rilasciato? Master alzato? Universo, indirizzo e modalità DMX del faro uguali al patch? |
| I canali sono sfasati | La modalità impostata sul faro è diversa da quella del patch |
| Una testa punta nel posto sbagliato | Rifai la calibrazione e controlla i limiti massimi |
| Il fumo si ferma da solo | È il limite di durata. Si regola in **Impostazioni → Sicurezza** |
| Errore porta 6454 | Un altro programma DMX usa la stessa porta: chiudilo |
| Il BPM della console non arriva | Segui [DJLINK_SETUP.md](DJLINK_SETUP.md) e la diagnosi in **Impostazioni → Pioneer** |
| Comandi in grigio | Il controllo è sull’altra vista: premi **Usa Live** o passa a Manuale |

Per altri problemi apri una [segnalazione](https://github.com/stackoverfio/dea-smart-dmx/issues) indicando versione, dispositivo e passi per riprodurre.

## 18. Glossario

| Termine | Significato |
| --- | --- |
| DMX | Protocollo che comanda i fari. Un universo ha 512 canali |
| Art-Net | DMX trasportato sulla rete Ethernet |
| Nodo | Apparecchio che converte Art-Net in DMX per i fari |
| Universo | Gruppo di 512 canali DMX. Port-Address in Art-Net |
| Modalità / footprint | Configurazione di canali del faro e numero di canali occupati |
| Patch | Assegnazione dei fari agli indirizzi DMX |
| Pan / Tilt | Rotazione orizzontale e verticale delle teste mobili |
| Layer | Componente indipendente di un look: colore, dimmer, movimento, ottiche |
| Preset | Look salvato e richiamabile, con transizione |
| Pad | Pulsante di Live che richiama uno o più preset |
| Override | Comando manuale che prevale sullo Smart Show |
| Pro DJ Link | Rete delle console Pioneer DJ che trasmette tempo e stato dei deck |
