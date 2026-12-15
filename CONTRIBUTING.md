# Contribuire a DEA SMART DMX

Grazie per l’interesse. Segnalazioni, profili di fari e correzioni sono benvenuti.

## Segnalare un problema

Apri una [issue](https://github.com/stackoverfio/dea-smart-dmx/issues/new/choose) e indica:

- versione (in **Impostazioni → Aggiornamenti** o in `package.json`);
- dove gira il server (Windows, Raspberry Pi 4/5) e da quale dispositivo lo usi;
- nodo Art-Net e fari coinvolti, con la modalità DMX;
- passi per riprodurre, risultato atteso e risultato ottenuto.

Non allegare mai il file `access-key`, password o backup che contengono dati personali.

## Proporre un profilo di faro

Crea il profilo con l’editor **Fixture** o a mano seguendo [FIXTURE_FORMAT.md](FIXTURE_FORMAT.md). Allega il JSON e il riferimento al manuale del produttore. Indica se il profilo è stato provato su un apparecchio reale. Un profilo non provato resta marcato `demo: true`.

## Ambiente di sviluppo

Serve [Node.js 24 LTS](https://nodejs.org/) (24.14 o successiva). Il server non ha dipendenze a runtime. TypeScript serve solo per il controllo dei tipi.

```powershell
git clone https://github.com/stackoverfio/dea-smart-dmx.git
cd dea-smart-dmx
npm.cmd ci
npm.cmd run dev
```

Su macOS e Linux usa `npm` al posto di `npm.cmd`.

## Regole del progetto

- Tieni separati interfaccia, accesso SQLite, composizione nel worker e trasporto di rete.
- Non indebolire le protezioni: avvio in simulazione, blackout esplicito, limiti assoluti di movimento, lease dei comandi momentanei, limiti del fumo.
- Documenta formato e compatibilità di ogni importatore.
- Quando cambia un contratto HTTP o WebSocket aggiorna [DEVELOPMENT.md](DEVELOPMENT.md). Quando cambia lo stato di una funzione aggiorna [ROADMAP.md](ROADMAP.md).
- Annota a parte i collaudi fisici: un test con pacchetti simulati non sostituisce la prova con l’hardware.
- Interfaccia e documentazione sono in italiano.

## Prima di una pull request

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
```

Gli stessi controlli girano in automatico su ogni pull request. Aggiungi o aggiorna i test in `test/` per ogni comportamento nuovo. Aggiungi una riga al [CHANGELOG.md](CHANGELOG.md) nella sezione della prossima versione.

## Licenza

Contribuendo accetti che il tuo codice sia distribuito con la [licenza MIT](LICENSE) del progetto.
