# DEA Smart DMX — Linee guida UI/UX

Versione di riferimento: 0.4.0-beta.4 · dicembre 2026

Questo documento raccoglie la valutazione visiva (UI) e quella d'uso (UX) di tutte le view, confrontate tra loro, e le traduce in un design system e in una lista di interventi ordinata per priorità. Le decisioni già prese restano ferme: iPad prima, poi schermi medi e grandi, telefono con Live ridotta; il programmer sta fuori dalla Live; nella Live il manuale vince; solidità prima di tutto.

**Decisione del 17/12/2026:** Blackout e Reset restano come sono, sempre in vista e con il comportamento attuale; il rischio di attivazione accidentale è accettato per ora. I punti che li riguardano (§3.1 resa del blackout, §4.1 punti 1-3, §3.4 Riprendi) restano come proposta futura e non fanno parte di questa beta.

Scala di priorità usata ovunque:

- **P0** rischio sul live: luce sbagliata, fermo, panico.
- **P1** attrito forte durante la serata.
- **P2** preparazione e qualità percepita.

---

## 1. Diagnosi in breve

Oggi l'app è pulita ma sembra un pannello di amministrazione scuro qualunque: titoli H1 grandi, card arrotondate, un pulsante rosa pieno per pagina, pulsanti tutti uguali. Mancano i segni che fanno riconoscere uno strumento da palco: numeri tipo display, LED, colori con un significato unico, una barra di comando che non si sposta mai.

I problemi principali, in ordine di gravità:

1. **"Le luci escono o no?" non si legge a colpo d'occhio.** Blackout attivo e spento differiscono per due tinte di rosso scuro (`css/shell.css:86-87`). Il LED verde accanto a SIMULAZIONE dice "in onda" anche quando non esce nulla. Lo stato Art-Net sta in fondo alla sidebar e su telefono finisce sotto la tab bar.
2. **I comandi di emergenza sono ambigui.** BLACKOUT è un interruttore e anche Esc lo commuta (`app.mjs:609-611`, `:1394-1400`): un tocco di panico può riaccendere le luci. LiveSim invita a premere Blackout per accenderle. Su iPad il Reset è un'icona senza testo identica al reset di fase battuta (`app.mjs:255`, `:262`), sta accanto a Blackout e non chiede conferma (`app.mjs:623-630`).
3. **Un solo colore per troppi significati.** Il rosa `#ff5366` vale per marchio, CTA, voce di menu attiva, selezione, Music Sync ON, fader Master, focus e quasi anche Blackout. Al buio "selezionato", "in uscita" e "pericolo" si confondono.
4. **La barra superiore cambia da una view all'altra** (Fumo/Tutto On/Reset in Live, "Smart OFF" altrove, `app.mjs:258-261`). Uno strumento usato a memoria muscolare non può spostare i comandi.
5. **Preparazione e show sono mescolati.** 12 voci allo stesso livello in sidebar (`app.mjs:26-31`); "Show" e il wizard si raggiungono solo da un menu in fondo; `#live` è Manuale e `#live2` è Live, e all'avvio si apre Manuale (`app.mjs:38`, `:229`).
6. **Il passaggio di controllo è un muro.** Se il controllo è sull'altra vista la Live mostra solo il riquadro "Controllo attivo su Manuale" su una pagina vuota. "Usa Live" toglie il controllo agli altri dispositivi con un tocco, senza conferma e senza dire a chi (`app.mjs:531`).
7. **Il sistema visivo non esiste ancora come sistema.** 15 variabili CSS contro 170 colori scritti a mano (146 diversi), tre temperature di grigio (calda, fredda e il navy di LiveSim/Stage), 13 raggi diversi, 22 dimensioni di testo con valori da 7-9 px, 15 pesi. Il font Inter è dichiarato ma non caricato.
8. **Controlli non pensati per il touch.** `<select multiple>` nativi in Smart Show e Preset; hover che resta acceso dopo il tocco (`base.css:17`); disabilitato reso solo con opacità (`base.css:18`), che sembra un guasto; 12 pulsanti "Rimuovi" rossi in Patch; slider di velocità stretti.
9. **Linguaggio incoerente.** Effetti in italiano in Manuale e in inglese in Smart Show; faro, apparecchio e fixture usati come sinonimi; due gruppi "Teste mobili"; universo 0 in Patch e 1 nel wizard; testi tecnici esposti ("Broadcast legacy").
10. **Cancellazioni non uniformi.** Preset, palette e gruppi si cancellano senza conferma né annulla; dove c'è conferma è il `confirm()` nativo, un dialogo bianco che acceca al buio.

**Da preservare:** fumo e flash a pressione con rilascio sicuro e multi-touch, Art-Net che parte in blackout con conferma, dissolvenza di 2 s al cambio show, overlay di disconnessione non chiudibile, pannello "In onda" per gruppo, "Rilascia manuale", quantizzazione dei pad con Annulla sul lancio in coda.

---

## 2. Principi per l'uso dal vivo

1. **Lo stato dell'uscita è la prima informazione, sempre.** Una sola zona fissa dice SIMULAZIONE, IN ONDA o BLACKOUT, per forma, colore e parola. Il verde pieno compare solo quando la luce esce davvero.
2. **I comandi di emergenza fanno una sola cosa.** Blackout spegne e basta. Per riaccendere serve un'azione distinta e più lenta. Esc può solo spegnere.
3. **Un posto fisso per ogni cosa.** La barra superiore è identica in tutte le view. Le azioni contestuali stanno nel corpo della pagina.
4. **Prepara e Suona sono due modalità.** In Suona si vedono solo gli strumenti per suonare; quelli distruttivi non sono raggiungibili.
5. **Target generosi e separati.** Comandi Live da 56 px in su, pad da 96 px su iPad. Tra comandi opposti almeno 24 px vuoti. Nessuna icona senza etichetta nella barra Live.
6. **Colore = significato, mai decorazione.** Rosso solo per pericolo e blackout, verde solo per uscita reale, rosa solo per il marchio e la CTA.
7. **Ogni distruzione è confermata dentro l'app o annullabile.** Mai `confirm()` nativo.
8. **Una lingua, un vocabolario** (vedi §5).
9. **Il controllo non si toglie in silenzio.** Si vede chi ce l'ha, si conferma la presa, resta visibile cosa è in onda.
10. **Movimento con regole.** Pulsazione a tempo di battuta solo per ciò che è in coda; lampeggio irregolare solo per i guasti. Nient'altro si muove.

---

## 3. Design system proposto

### 3.1 Colore

Un'unica temperatura (grafite neutra) e ruoli separati. Tutti i colori passano da variabili: nessun hex scritto a mano fuori da `base.css`.

| Token | Hex | Uso |
|---|---|---|
| `--bg-0` | `#0A0A0C` | fondo app, display numerici |
| `--bg-1` | `#111114` | sidebar, barra superiore |
| `--bg-2` | `#17171B` | pannelli |
| `--bg-3` | `#1F1F24` | controlli a riposo |
| `--bg-4` | `#29292F` | controllo premuto o selezionato |
| `--line-1` | `#26262C` | divisori, griglia Stage |
| `--line-2` | `#3A3A42` | bordo dei controlli |
| `--tx-1` | `#E4E4E8` | testo primario (niente bianco puro) |
| `--tx-2` | `#9C9CA6` | testo secondario; minimo in Live |
| `--tx-3` | `#7C7C86` | etichette in preparazione, da 11 px in su |
| `--brand` | `#FF4D63` | logo, una sola CTA primaria per view |
| `--run` | `#2FD69B` | luce che esce davvero |
| `--armed` | `#F5A524` | in coda, attende la battuta |
| `--edit` | `#46C2E6` | modifica e programmer, modalità Prepara |
| `--info` | `#8B9CFF` | sync esterno (Pioneer DJ Link, Clock) |
| `--danger` | `#E5233A` pieno / `#FF6B6B` testo | blackout, elimina, errore |

Regole:

- **Selezionato è neutro:** riempimento `--bg-4` e bordo `--tx-1`. Mai rosa, mai rosso.
- **Uscita reale contro pad attivo:** con Art-Net acceso un pad in esecuzione è verde pieno; in simulazione lo stesso pad ha solo il contorno verde. La simulazione non usa mai il verde pieno.
- **SIMULAZIONE** è grigia: LED vuoto e bordo tratteggiato. Sembra spenta perché lo è.
- **Blackout attivo:** pulsante `--danger` pieno con righe diagonali, cornice rossa di 3 px attorno a tutta l'app, scritta "BLACKOUT ATTIVO" nella barra. Lampeggia solo nei primi 2 s, poi resta fisso: è uno stato voluto, non un allarme. Da spento è un pulsante neutro con l'icona rossa.
- **Fader Master** neutro (`--tx-1`). Diventa ambra solo a 0 % o quasi ("perché non si vede niente?"), non a ogni valore sotto il 100 %.
- **Contrasto:** minimo 4.5:1 per ogni testo funzionale misurato su `--bg-2`, verificato anche con l'iPad al 30 % di luminosità.
- **Luminosità interfaccia** (`--ui-dim`, da 0.6 a 1): regolazione in Impostazioni, non nella barra di performance dove si tocca per errore.
- LiveSim e Stage abbandonano il navy e usano la stessa scala grafite.

### 3.2 Tipografia

Tre famiglie installate nel progetto (woff2 in `public/fonts/`, in cache nel service worker per l'uso offline):

- **Inter** variabile per l'interfaccia, pesi 400 / 500 / 600 / 700 e basta.
- **Barlow Semi Condensed 600** maiuscolo, tracking +0.06em, per le intestazioni dei pannelli in modalità Prepara. Dà il carattere "hardware".
- **JetBrains Mono** con cifre tabellari per BPM, Master, indirizzi DMX, IP, percentuali, canali.

Scala: `11` etichette · `12` secondario · `14` corpo e pulsanti · `16` titoli pannello · `20` titolo view · `28` display numerici (BPM, Master).

- Minimo assoluto 11 px; spariscono i 7, 8 e 9 px.
- **In Live il minimo è 13 px con `--tx-2`**, e il maiuscolo condensato non si usa dove si legge sotto pressione. Il nome dei pad è a 18 px.

### 3.3 Spaziature, raggi, dimensioni

- Spaziature: `4 · 8 · 12 · 16 · 24 · 32` e nessun altro valore.
- Raggi: `3` kbd e chip · `6` controlli · `10` pannelli · `999` LED e pill.
- Altezze: `36` compatto (solo desktop) · `44` standard in Prepara · `56` tutti i comandi in Live (gruppi, effetti, tab, Rilascia, Blackout, Tap) · `96` pad su iPad · `72` pad su telefono.
- Nessuna ombra: la profondità nasce da gradini di luminosità e bordi.

### 3.4 Componenti e stati

Un solo componente per tipo, uguale in tutte le view.

**Pulsante** — varianti `primary` (marchio, una per view), `secondary` (`bg-3` + `line-2`), `ghost`, `danger`, `toggle`.

| Stato | Resa |
|---|---|
| Hover | solo dentro `@media (hover:hover)` |
| Premuto | `bg-4`, spostamento di 1 px, bordo interno |
| Selezionato (`aria-pressed`) | `bg-4` + bordo `--tx-1` |
| Bloccato (es. "prendi il controllo per usarlo") | testo `--tx-3`, bordo tratteggiato, lucchetto, micro-etichetta sotto il motivo |
| Disabilitato | come bloccato ma senza lucchetto; mai solo opacità |
| In corso | spinner al posto dell'icona |

**Pad Live** — barra di stato di 4 px in alto ed etichetta di stato in maiuscolo.

- Vuoto: tratteggio `line-1`.
- Pronto: `bg-3`.
- In coda: bordo ambra che pulsa a tempo di battuta.
- In onda: barra e bordo `--run` con alone interno del 10 % (solo contorno in simulazione).
- Flash: riempimento `--run` pieno finché si tiene premuto. Mai bianco: al buio acceca chi suona.
- Lettera della scorciatoia in un riquadro mono.
- Pallino con il colore reale che sta uscendo per quel gruppo.

**Barra di performance** (sostituisce la topbar attuale, identica ovunque, da sinistra a destra):
logo e nome show · pill di uscita (SIMULAZIONE / IN ONDA · 2 nodi / NODO PERSO, che fa anche da interruttore Art-Net con conferma) · BPM in display mono con fonte (TAP / DJ LINK / LINK PERSO in ambra) · 4 quadrati della battuta · Master · Fumo · Tutto On · Reset con etichetta e icona propria · 24 px vuoti · Blackout sempre all'estrema destra · Riprendi (compare solo durante il blackout).

**Altri componenti da creare:**

- **Pulsante a pressione prolungata** (Riprendi, Reset): anello che si riempie in 0,5 s, vibrazione dove disponibile. Senza anello sembra rotto.
- **Finestra di conferma scura:** bordo `--danger`, verbo specifico ("Elimina preset «Strobo»"), pulsante distruttivo a destra, effetto sulle luci scritto quando c'è.
- **Avviso con Annulla** di 5 s per le cancellazioni di contenuti.
- **Banner di controllo / sola lettura:** "Controllo su Manuale · iPad di sala · [Prendi controllo]".
- **Pannello:** intestazione alta 36 px con titolo, azioni a destra e divisore. Sostituisce le card con H2 grandi.
- **Display numerico:** box mono su `bg-0` con bordo interno, per BPM, Master, IP.
- **LED:** pallino di 8 px, stati `run`, `armed`, `danger`, `off` (vuoto).
- **Fader:** largo almeno 56 px per Velocità, Dimmer gruppo, Transizione; cursore da 24 px, valore mono accanto. In alternativa step ½× 1× 2×.
- **Griglia di chip** al posto di ogni `<select multiple>`.
- **Stepper numerato** per il wizard: numero cerchiato, stato (fatto / in corso / da fare), linea di collegamento.
- **Menu di riga ⋯** (Modifica, Duplica, Rimuovi).
- **Schermata di disconnessione:** dice cosa succede alle luci, mostra i tentativi e "Riprova ora"; al rientro avviso "Riconnesso · nulla è cambiato" oppure l'elenco delle differenze.
- **Indicatore "modifiche non salvate"** nelle pagine con salvataggio esplicito.
- **Focus da tastiera** con anello `--tx-1` di 2 px: mai rosso, che sembra un errore.

### 3.5 Icone

Set a linea, 24 px, tratto 1.75, un'icona per concetto e nessuna icona con due significati. Icone dedicate per Blackout (cerchio barrato), Art-Net, Reset, Reset fase, Sicurezza, Aggiornamenti, Rete DMX, Pioneer, Dispositivi. Un'icona per tipo di faro (beam, spot, wash, PAR, strobo, fumo, barra LED) da usare in Patch, Stage, LiveSim e Fixture.

### 3.6 Modalità Prepara e Suona

- **Suona:** Live, Manuale, LiveSim. Sidebar ridotta a 3 icone, contenuto a tutto schermo, niente titoli di pagina, niente azioni distruttive.
- **Prepara:** Show (in cima, è il punto d'ingresso), Patch, Calibrazione, Stage, Smart Show, Preset, Fixture, poi "Sistema" (Impostazioni, Monitor DMX, Raspberry Pi). Striscia ciano di 2 px sotto la barra e intestazioni dei pannelli in ciano: la modalità si riconosce con la coda dell'occhio.
- La barra di performance è la stessa in entrambe.
- Le view operative perdono l'H1: al suo posto un'intestazione da 40 px con percorso mono, per esempio `SHOW / Primo show`.

---

## 4. Interventi per view, in ordine di priorità

### 4.1 Barra superiore e comandi globali — P0

1. Blackout diventa "solo spegni"; compare **Riprendi** a pressione prolungata con anello. Esc solo spegne. Testo di LiveSim corretto di conseguenza.
2. Resa del blackout attivo come in §3.1 (righe, cornice di 3 px, scritta fissa).
3. Reset con etichetta, icona diversa dal reset di fase, 24 px di distanza da Blackout, pressione prolungata. Lo stesso vale per il tasto Canc.
4. Barra identica in tutte le view; "Smart" diventa un toggle fisso o va nel corpo di Smart Show.
5. Pill di uscita unica al posto di LED verde + switch Art-Net in sidebar. Verde pieno solo con uscita reale.
6. BPM con fonte leggibile e quadrati della battuta.
7. Fumo e Tutto On bloccati con lucchetto e motivo visibile, non solo trasparenti.

### 4.2 Live — P0/P1

1. Al posto del muro "Controllo attivo su Manuale": vista in sola lettura completa (In onda + pad visibili ma attenuati) con banner di controllo in alto. La presa di controllo chiede conferma e nomina il dispositivo che lo perde.
2. Live è la rotta di avvio, non Manuale. Gli hash seguono i nomi (`#live` = Live, `#manuale` = Manuale), con redirect dai vecchi.
3. Stati dei pad come in §3.4; nome a 18 px; riga tecnica (gruppi, parametri) ridotta o nascosta in Suona.
4. "Modifica pad" esce dalla riga dei banchi (menu ⋯), coerente con "il programmer sta fuori dalla Live". Se si entra in modifica, la pagina prende la tinta `--edit` per non confonderla con l'esecuzione.
5. "Rilascia manuale" e "Torna allo show" diventano un solo comando con una sola etichetta e una posizione fissa.
6. Da verificare: gli screenshot non mostrano una Live attiva con i pad; serve uno scatto dedicato prima di chiudere il punto 3.

### 4.3 Live affiancata — P1

1. Stesse regole di stato e di controllo della Live; il banner di controllo non occupa più di una riga.
2. Pad e controlli manuali entrambi a 56 px minimo; il lato manuale mostra in alto "Stai controllando: Beam + Spot".
3. Nessuno spazio vuoto: oggi oltre l'80 % dello schermo resta inutilizzato quando il controllo è altrove.

### 4.4 Disconnessione e recupero — P0

1. La schermata di disconnessione dice cosa fanno le luci ("Lo show continua sul controller · ultimo stato: In onda"), mostra i tentativi e "Riprova ora".
2. Al rientro avviso di riconnessione con eventuali differenze.
3. NODO PERSO ed errore del motore occupano tutta la larghezza della barra, non il sottotitolo piccolo (`app.mjs:338-341`).

### 4.5 Manuale — P1

1. Effetto attivo distinto dalla CTA (selezione neutra, LED verde/ambra per lo stato); via la scritta "ON" rosa.
2. Intestazione fissa "Stai controllando: …".
3. Velocità, Dimmer gruppo e Transizione come fader larghi o step.
4. Hover che non resta dopo il tocco ("Impulso").
5. Palette non tagliate in basso; "×" della palette con target di 44 px e Annulla.

### 4.6 Telefono (Live ridotta) — P1

1. Solo barra compatta (Blackout, Master, pill di uscita), pad in griglia 2×N da 72 px, In onda richiudibile.
2. Niente tab bar a 7 voci scorrevoli né switch Art-Net in basso vicino ai pollici; la preparazione su telefono resta accessibile da un menu, non in primo piano.
3. Barra superiore su una riga (oggi circa 280 px su tre righe).

### 4.7 Show / Crea show (wizard) — P1

1. "Show" in cima alla sezione Prepara della sidebar.
2. Stepper numerato (1 Patch ✓ · 2 Calibrazione · 3 Stage · 4 Pad) al posto dei chip che sembrano filtri.
3. Blocchi azionabili: "Profilo da verificare: Beam A 1" diventa "Verifica profilo →" che porta al punto esatto.
4. "Attiva prova Art-Net" in secondo piano rispetto alla CTA vera; "Ricarica" disabilitato dice perché.
5. Focus neutro al posto dell'anello rosso.

### 4.8 Patch — P2 (con rischio di cancellazione)

1. Menu ⋯ per riga al posto dei 12 "Rimuovi" rossi; Rimuovi con finestra di conferma scura e Annulla.
2. Riordino con maniglia di trascinamento al posto delle frecce ↑↓ attaccate.
3. Indirizzi in mono allineati a destra, icona per tipo di faro.
4. Una sola convenzione per l'universo (proposta: 1 come nel wizard e sui nodi più diffusi, con 0 indicato solo in Monitor DMX).
5. Nomi di gruppo unici: l'app impedisce il secondo "Teste mobili".

### 4.9 Calibrazione — P2

1. "Fari coinvolti" diviso in due righe con titolo: Gruppi e Fari; legenda per il bordo tratteggiato.
2. "Salva singolo" diventa "Salva questo faro", con accanto "Applica al gruppo".
3. Controlli di posizione a 56 px e valori in mono.

### 4.10 Stage — P2

1. Fari con nome, numero e icona del tipo sulla mappa; selezione evidente.
2. Griglia attenuata a `line-1`; palette grafite al posto del navy.
3. Indicatore di modifiche non salvate su "Salva posizioni".

### 4.11 LiveSim — P2

1. Palette grafite; riquadro "Blackout attivo" che oggi esce dal bordo destro.
2. Testo corretto: Blackout spegne, Riprendi riaccende.
3. Colore reale dei fari, coerente con il pallino dei pad.

### 4.12 Smart Show — P2

1. Chip al posto dei `<select multiple>` (Zone, Componenti, Effetti esclusi).
2. Nomi di effetti e zone in italiano, dallo stesso dizionario di Manuale.
3. "Smart Show attivo" coerente con il toggle in barra, non un checkbox in fondo.
4. Slider differenziati per ruolo, valore in mono.

### 4.13 Preset — P2

1. Chip per i componenti; conferma o Annulla sulla rimozione.
2. Colore e anteprima del preset visibili nella lista.

### 4.14 Fixture — P2

1. Icona per tipo di faro, canali e modalità in mono.
2. Lista a pannelli con intestazione compatta al posto delle card con H2.

### 4.15 Impostazioni, Monitor DMX, Raspberry Pi — P2

1. Raggruppate sotto "Sistema" in Prepara.
2. Sotto-menu verticale a sinistra al posto dei 7 tab che vanno a capo; salvataggio vicino ai campi con indicatore di modifiche.
3. Opzioni tecniche sotto "Avanzate" con testi comprensibili ("Invia a tutta la rete (vecchi nodi)" al posto di "Broadcast legacy").
4. Riavvio e spegnimento del Pi con conferma scura che dice l'effetto sulle luci.
5. Qui vive la regolazione "Luminosità interfaccia".

---

## 5. Vocabolario

Italiano ovunque nell'interfaccia, con un glossario fisso:

| Usare | Non usare |
|---|---|
| faro | apparecchio, fixture (nella UI; "Fixture" resta solo come nome della libreria profili se serve) |
| gruppo | — |
| pad | look, scena (nella Live) |
| preset | — |
| show | progetto |
| In onda | Live attivo, on air |
| Controllo | Controllo live, controllo attivo |
| Blackout / Riprendi | — |
| Simulazione | — |

Gli effetti hanno un solo nome italiano (Cerchio, Figura a otto, Lissajous resta tale) in Manuale, Smart Show e Preset.

---

## 6. Ordine di lavoro proposto

Nel rispetto della regola di due attività alla volta:

1. **Ondata 1 (barra e fondamenta):**
   a. Pill di uscita, barra identica in tutte le view, BPM con fonte, Fumo/Tutto On bloccati con motivo (Blackout e Reset invariati).
   b. Token di colore, tipografia e font installati, componenti pulsante e stati, hover solo con mouse.
2. **Ondata 2:**
   a. Live: sola lettura al posto del muro, conferma presa di controllo, avvio su Live, stati dei pad.
   b. Finestra di conferma scura, avviso con Annulla, schermata di disconnessione; sostituzione di tutti i `confirm()`.
3. **Ondata 3:**
   a. Modalità Prepara/Suona e nuova sidebar; Live affiancata e telefono.
   b. Manuale (fader, stato del gruppo) e vocabolario unico.
4. **Ondata 4:**
   a. Wizard con stepper, Patch con menu di riga e trascinamento, Calibrazione.
   b. Smart Show e Preset con chip, Stage e LiveSim in grafite, Impostazioni con sotto-menu, icone per tipo di faro.

Ogni ondata va verificata con screenshot iPad, desktop e telefono (incluso uno della Live con pad attivi, che oggi manca) e con il controllo del contrasto a luminosità ridotta.
