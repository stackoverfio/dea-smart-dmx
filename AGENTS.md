# Istruzioni per lavorare su Smart DMX

## Dove iniziare

| Area | File da leggere per primi |
| --- | --- |
| Connessione PWA, overlay e riconnessione | `public/controller-connection.mjs`, `public/index.html`, `public/sw.js` |
| Live, pad e comandi di regia | `public/live-v2.mjs`, `public/live.mjs`, `server/engine.mjs` |
| Patch, fixture e calibrazione | `public/patch-dmx.mjs`, `public/calibration.mjs`, `server/patch.mjs`, `server/fixture.mjs` |
| Art-Net e ciclo DMX | `server/artnet.mjs`, `server/worker.mjs`, `test/live-safety.test.mjs` |
| Pioneer e scelta del clock | `public/pioneer-settings.mjs`, `server/djlink.mjs`, `server/pioneer-clock.mjs`, `DJLINK_SETUP.md` |
| API, dati e installatore | `DEVELOPMENT.md`, `server/app.mjs`, `server/storage.mjs`, `deploy/` |

## Consegna

- Per riprendere, leggi lo stato Git e la voce pertinente in [ROADMAP.md](ROADMAP.md). Apri i moduli dell’area prima del punto d’ingresso generale. Quando cambia l’obiettivo, segnala cosa chiudere e cosa parcheggiare. Per lasciare un lavoro in corso, annota obiettivo, commit o file, ultima verifica e prossimo passo.
- Durante la modifica usa `node --test test/<area>.test.mjs`. Prima della consegna esegui `npm run check` (su Windows `npm.cmd run check`). Registra separatamente il collaudo fisico. Documenta i cambi di API in [DEVELOPMENT.md](DEVELOPMENT.md).
- Per un aggiornamento richiesto del Pi da PowerShell usa `.\tools\deploy-pi.ps1`. Usa `-Target utente@host` per cambiare destinazione e `-PackOnly` per il solo pacchetto. Il comando usa SSH e l’installatore esistente. [Guida Raspberry](RASPBERRY_INSTALL.md)
- Organizza il lavoro in commit per risultato quando richiesto. Indica se il risultato è verificato in locale, installato sul Pi o collaudato con l’hardware.
- Mantieni indipendenti UI, SQLite, composizione e trasporto. Conserva simulazione all’avvio, conferme di Art-Net, limiti e lease. L’eccezione al ripristino in simulazione è il recupero su Raspberry esplicitamente attivato. Documenta gli importatori e marca i profili dimostrativi.
