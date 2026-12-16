# Pubblicare una release

I Raspberry installati controllano le release del repository GitHub e installano lo script allegato dopo averne verificato lo SHA-256. Una release sbagliata arriva quindi direttamente sugli impianti: segui tutti i passi.

## Stabile e Beta

| Canale | Tag | Su GitHub | Chi la riceve |
| --- | --- | --- | --- |
| Stabile | `v0.2.9` | Release normale (*latest*) | Tutti i Pi: è il canale predefinito |
| Beta | `v0.3.0-beta.1`, `v0.3.0-beta.2`… | *Pre-release* | Solo i Pi con **Impostazioni → Aggiornamenti → Canale: Beta** |

- La **beta** contiene modifiche unite su `main` ma non ancora collaudate dal vivo.
- Dopo il collaudo sul campo la beta viene **promossa**: si pubblica la stabile con lo stesso codice (`v0.3.0-beta.2` → `v0.3.0`).
- Le versioni seguono la precedenza semver: `0.2.9` < `0.3.0-beta.1` < `0.3.0-beta.2` < `0.3.0`. Il canale Beta propone sempre la versione più recente tra stabili e beta, quindi riceve anche la stabile promossa.
- Un Pi non torna mai indietro da solo: passando da Beta a Stabile resta sulla beta fino alla stabile successiva.
- `main` resta sempre allineato a GitHub: ogni release, beta o stabile, parte da un commit già inviato su `main`.

## 1. Prepara la versione

1. Aggiorna `version` in `package.json` e in `package-lock.json`: `MAJOR.MINOR.PATCH` per una stabile, `MAJOR.MINOR.PATCH-beta.N` per una beta (senza `v`).
2. Aggiungi la sezione della versione in cima a [CHANGELOG.md](CHANGELOG.md), per esempio `## 0.3.0-beta.1`.
3. Aggiorna [ROADMAP.md](ROADMAP.md) e [DEVELOPMENT.md](DEVELOPMENT.md) se sono cambiati funzioni o contratti.
4. Esegui i controlli:

   ```powershell
   npm.cmd run check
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

Una stabile non va mai segnata come *pre-release* o *draft*.

### Beta

Stessi passi 1 e 2 con la versione `X.Y.Z-beta.N`, poi pubblica come **pre-release**:

```powershell
gh release create v0.3.0-beta.1 dist/Installa-Smart-DMX-Raspberry.sh dist/Installa-Smart-DMX-Raspberry.sh.sha256 dist/Smart-DMX-Raspberry.zip dist/Smart-DMX-0.3.0-beta.1.zip --prerelease --title "DEA SMART DMX 0.3.0-beta.1" --notes-file note-release.md
```

Senza `--prerelease` GitHub la tratterebbe come *latest*; il canale Stabile la scarta comunque perché il tag contiene `-beta`. Una correzione durante il collaudo diventa `beta.2`, `beta.3`…

### Promuovere una beta a stabile

Quando la beta ha superato il collaudo dal vivo, senza altre modifiche al codice:

1. Su `main`, dal commit della beta, porta `version` a `X.Y.Z` in `package.json` e `package-lock.json`.
2. In [CHANGELOG.md](CHANGELOG.md) rinomina `## X.Y.Z-beta.N` in `## X.Y.Z` (unendo le sezioni delle beta precedenti) e aggiungi la data del collaudo.
3. `npm.cmd run check`, commit (`Promuovi la 0.3.0-beta.2 a 0.3.0`) e invio su `main`.
4. Genera i pacchetti (passo 2) e pubblica la stabile come al passo 3, **senza** `--prerelease`.

Le pre-release restano su GitHub come storico: i Pi in Beta passano alla stabile perché è più recente.

## 4. Verifica

- Sulla pagina della release controlla che l’allegato `Installa-Smart-DMX-Raspberry.sh` sia presente.
- Su un Raspberry con la versione precedente, collegato a Internet, apri **Impostazioni → Aggiornamenti**: deve comparire la nuova versione con il changelog. Per una beta il canale del Pi deve essere **Beta**; su un Pi in **Stabile** non deve comparire.
- Installa e verifica con `curl --fail http://127.0.0.1:8080/health`.
