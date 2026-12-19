# Pubblicare una release

## OTA Debian amd64

Usa una release separata per piattaforma. Il tag di questa build è `debian-v0.6.1-beta.2-r5`. Per le versioni successive incrementa la versione o la revisione Debian in build.sh e aggiorna il controllo della revisione in test.sh. Contrassegna le beta come *Pre-release*. Mantieni invariati i tag del Raspberry Pi.

Nella cartella di distribuzione prepara il file finale con il nome esatto `dea-smart-dmx_0.6.1-beta.2-5_amd64.deb`. Per GitHub sostituisci la tilde del nome con un trattino. Conserva la versione Debian interna e rigenera il checksum del nome pubblico. Esempio dal repository sul PC di firma con PowerShell 7

```powershell
./tools/sign-pc.ps1 -Tag 'debian-v0.6.1-beta.2-r5' -File 'dist/ota-r5/dea-smart-dmx_0.6.1-beta.2-5_amd64.deb'
```

Allega il pacchetto, il file con suffisso `.sig` e il relativo `.sha256`. Pubblica solo dopo aver confrontato il digest SHA-256 di GitHub con quello firmato. Il controller ignora le release prive del pacchetto o della firma. La firma Ed25519 copre tag e SHA-256. Il file privato è protetto con DPAPI CurrentUser in `%LOCALAPPDATA%\DEA-Smart-DMX-signing\ota-ed25519.dpapi`. Mantieni disponibile il profilo Windows di firma. La perdita della chiave richiede una nuova distribuzione manuale. Evita di includere la chiave nel repository o nei pacchetti.

## Procedura Raspberry Pi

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

## Pacchetto Debian amd64

Per Intel e AMD x86-64 allega il file `_amd64.deb` e il suo `.sha256` alla release **dello stesso tag**. Il lettore OTA del Pi continua a cercare solo i due file con il nome dell’installer Raspberry. Non sostituire i file di una versione pubblicata. Per correggere solo il pacchetto Debian incrementa la revisione Debian e ricrea la coppia di file.

Su Linux amd64 con Bash, git, curl, dpkg-deb, systemd-analyze, Python 3 e xz esegui dalla radice del repository. L’esempio usa il tag della beta. Lo script controlla l’hash di Node.js prima di estrarlo.

```bash
set -e
tag=v0.6.1-beta.1
mkdir -p dist/debian
runtime=node-v24.24.0-linux-x64.tar.xz
curl -fLSs "https://nodejs.org/dist/v24.24.0/$runtime" -o "dist/$runtime"
git archive --format=tar -o dist/source.tar "$tag" package.json server public deploy LICENSE
bash tools/debian/build.sh dist/source.tar "dist/$runtime" dist/debian
version=${tag#v}
file="dist/debian/dea-smart-dmx_${version/-beta./~beta.}-4_amd64.deb"
bash tools/debian/test.sh "$file"
dpkg-deb -I "$file"
```

Per la prima revisione il nome dell’allegato contiene la versione dell’app. All’interno del pacchetto la versione APT usa la forma `0.6.1~beta.1-1`. Lo script di collaudo estrae il pacchetto senza installarlo, controlla le unità e avvia due volte il server in simulazione. Prima della promozione verifica anche l’installazione con APT, il riavvio e l’aggiornamento su Debian. Per aggiungere gli allegati verificati a una release già pubblicata usa `gh release upload "$tag" "$file" "$file.sha256"`. Vedi [Guida Debian](DEBIAN.md).
