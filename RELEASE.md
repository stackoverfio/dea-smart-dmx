# Pubblicare una release

I Raspberry installati controllano l’ultima release stabile del repository GitHub e installano lo script allegato dopo averne verificato lo SHA-256. Una release sbagliata arriva quindi direttamente sugli impianti: segui tutti i passi.

## 1. Prepara la versione

1. Aggiorna `version` in `package.json` e in `package-lock.json` (formato `MAJOR.MINOR.PATCH`).
2. Aggiungi la sezione della versione in cima a [CHANGELOG.md](CHANGELOG.md).
3. Aggiorna [ROADMAP.md](ROADMAP.md) e [DEVELOPMENT.md](DEVELOPMENT.md) se sono cambiati funzioni o contratti.
4. Esegui i controlli:

   ```powershell
   npm.cmd run lint
   npm.cmd run typecheck
   npm.cmd test
   ```

5. Esegui il commit su `main` e invia le modifiche.

## 2. Genera i pacchetti

Dalla cartella del progetto, con Python 3:

```powershell
python tools/package-raspberry.py
```

Nella cartella `dist` trovi:

| File | Uso |
| --- | --- |
| `Installa-Smart-DMX-Raspberry.sh` | Installer autonomo per il Pi, usato anche dagli aggiornamenti dall’app |
| `Installa-Smart-DMX-Raspberry.sh.sha256` | Checksum dell’installer |
| `Smart-DMX-Raspberry.zip` | Pacchetto Pi da estrarre, con `install.sh` |
| `Smart-DMX-<versione>.zip` | Sorgenti completi, per PC Windows, macOS o Linux |

## 3. Pubblica su GitHub

Il tag deve essere `v` seguito dalla versione di `package.json`, per esempio `v0.2.7`. Il corpo della release è il changelog della versione: l’app lo mostra all’operatore prima dell’installazione.

```powershell
gh release create v0.2.7 dist/Installa-Smart-DMX-Raspberry.sh dist/Installa-Smart-DMX-Raspberry.sh.sha256 dist/Smart-DMX-Raspberry.zip dist/Smart-DMX-0.2.7.zip --title "DEA SMART DMX 0.2.7" --notes-file note-release.md
```

Non segnare come *pre-release* o *draft* una versione da distribuire: l’app considera solo le release stabili. Usa *pre-release* per le versioni di prova, che i Raspberry ignorano.

## 4. Verifica

- Sulla pagina della release controlla che l’allegato `Installa-Smart-DMX-Raspberry.sh` sia presente.
- Su un Raspberry con la versione precedente, collegato a Internet, apri **Impostazioni → Aggiornamenti**: deve comparire la nuova versione con il changelog.
- Installa e verifica con `curl --fail http://127.0.0.1:8080/health`.
