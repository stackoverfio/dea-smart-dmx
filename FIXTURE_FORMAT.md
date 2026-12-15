# Formato fixture v1

Ogni profilo contiene `version`, `id`, `manufacturer`, `model`, `category`, `demo` e `modes`. Una modalità ha `id`, `name`, `footprint` e `channels`. Gli indici DMX partono da 1 e non si sovrappongono all’interno della modalità. Gli slot senza definizione escono a 0. I canali `special` escono al valore iniziale verificato dall’operatore.

```json
{
  "version": 1,
  "id": "demo-wash",
  "manufacturer": "Demo",
  "model": "Wash dimmer dimostrativo",
  "category": "Wash",
  "demo": true,
  "modes": [{
    "id": "standard",
    "name": "Demo a un canale",
    "footprint": 1,
    "channels": [{
      "index": 1, "name": "Dimmer", "kind": "dimmer",
      "min": 0, "max": 255, "initial": 0, "ranges": []
    }]
  }]
}
```

- Tipi disponibili in `server/model.mjs`, inclusi RGBWUA, dimmer, shutter, strobe, Pan, Tilt, fine, movimento, ruote, ottiche, fumo e speciali.
- `initial` è il valore di riposo esplicito. Per fumo e strobe dedicato deve trovarsi fuori dal range attivo `min..max`. Per lo shutter deve trovarsi in un range di ruolo `closed`.
- I range hanno `min`, `max`, `name` e possono avere `color` in esadecimale o ruolo `closed`, `open`, `strobe`. Una ruota colore sceglie un range etichettato con il colore RGB più vicino.
- Il ruolo `dimmer` in un range di `shutter` gestisce un canale combinato dimmer/strobo. Il blackout usa `initial` nel range `closed`. Per intensità positive il controller rimappa nel range `dimmer` e passa al range `strobe` solo con il comando momentaneo abilitato.
- Un `colorWheel` con `initial` nel range `closed` può spegnere una modalità priva di dimmer e shutter. `Off` e blackout usano la macro chiusa. La luminosità in quella modalità è binaria.
- Il campo facoltativo `icon` può contenere un percorso locale `/fixture-icons/nome.png` oppure un PNG incorporato come `data:image/png;base64,...`. L'editor accetta PNG fino a 250 KB.
- Le coppie `pan`/`panFine` e `tilt`/`tiltFine` possono occupare slot non contigui. Il fine usa sempre un intervallo 0–255. I canali Pan/Tilt sono vincolati dall’editor.
- Per gobo, prisma, zoom, focus e frost i controlli live usano il range attivo verificato. Il JSON può conservare descrizioni dei range e metadati aggiuntivi.
- OFL supporta un sottoinsieme di modalità lineari, alcuni tipi di ruota e gli alias coarse/fine Pan/Tilt. La modalità matrice viene rifiutata. Tutti i profili importati via OFL entrano con `demo:true`. Riconciliare la mappatura con il manuale del produttore prima di marcare il profilo come reale.
- Gli importatori sono registrati in `server/fixture.mjs`. Sunlite SSL/SSL2 richiede campioni e validazione del formato prima di aggiungere un importatore.
