from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
from hashlib import sha256
import argparse, base64, io, json, tarfile

app=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser(description='Genera gli installer Raspberry Pi.')
parser.add_argument('output', nargs='?', type=Path, default=app/'dist')
out=parser.parse_args().output.resolve()
out.mkdir(parents=True,exist_ok=True)
version=json.loads((app/'package.json').read_text(encoding='utf-8'))['version']
linux_files=('.sh','.service','.path','.socket','.rules','.pam','.plymouth','.script')

def contents(path):
    payload=path.read_bytes()
    return payload.replace(b'\r\n',b'\n') if path.suffix in (*linux_files,'.py') else payload

bootstrap=contents(app/'deploy/bootstrap.sh').rstrip(b'\n')+b'\n'
runtime_paths=[app/'package.json',app/'LICENSE',*sorted(app.glob('*.md'))]
for sub in ('server','public','deploy'):
    runtime_paths+=sorted(p for p in (app/sub).rglob('*') if p.is_file() and not p.name.endswith('.pyc') and '__pycache__' not in p.parts)
files={f'smart-dmx/{p.relative_to(app).as_posix()}': contents(p) for p in runtime_paths}
docs="""DEA SMART DMX PER RASPBERRY PI 4/5

Richiede Raspberry Pi OS a 64 bit. Da una sessione SSH sul Raspberry,
entra nella cartella estratta ed esegui:

  sudo bash install.sh

Apri nel browser l'indirizzo mostrato.
Per leggere la chiave: sudo cat /var/lib/smart-dmx/access-key
Per trasferire le configurazioni Windows: Impostazioni > Ripristino JSON.

Lo script installa Node.js se necessario e avvia DEA SMART DMX al boot.
Il wizard propone hotspot Wi-Fi, Ethernet Art-Net e isolamento.
Usa --rete per avviarlo direttamente o --solo-app per saltarlo.
Per aggiornare usa una versione aggiornata dello stesso pacchetto.
Per aggiungere DHCP a un profilo Art-Net esistente usa --dhcp-update.
Vedi smart-dmx/RASPBERRY_INSTALL.md.
"""
def entry(z,name,payload):
    meta=ZipInfo(name)
    meta.create_system=3
    meta.external_attr=(0o100755 if name.endswith('.sh') else 0o100644)<<16
    z.writestr(meta,payload,compress_type=ZIP_DEFLATED)

with ZipFile(out/'Smart-DMX-Raspberry.zip','w') as z:
    entry(z,'install.sh',bootstrap)
    entry(z,'LEGGIMI.txt',docs.encode('utf-8'))
    for name,payload in files.items():
        entry(z,name,payload)
tar_data=io.BytesIO()
with tarfile.open(fileobj=tar_data,mode='w:gz') as tar:
    for name,payload in files.items():
        info=tarfile.TarInfo(name)
        info.mode=0o755 if name.endswith('.sh') else 0o644
        info.size=len(payload)
        tar.addfile(info,io.BytesIO(payload))
marker=b'\n__SMART_DMX_ARCHIVE__\n'
standalone=out/'Installa-Smart-DMX-Raspberry.sh'
standalone.write_bytes(bootstrap.rstrip(b'\n')+marker+base64.encodebytes(tar_data.getvalue()))
standalone.with_suffix('.sh.sha256').write_bytes(
    f'{sha256(standalone.read_bytes()).hexdigest()}  {standalone.name}\n'.encode('ascii')
)
with ZipFile(out/'Smart-DMX-Raspberry.zip') as z:
    assert z.testzip() is None
    assert z.read('install.sh') == bootstrap
    assert {name:z.read(name) for name in z.namelist() if name.startswith('smart-dmx/')}==files
embedded=base64.b64decode(standalone.read_bytes().split(marker,1)[1])
with tarfile.open(fileobj=io.BytesIO(embedded),mode='r:gz') as tar:
    assert {m.name:tar.extractfile(m).read() for m in tar.getmembers()}==files
assert all(not any(item in name for item in ('access-key','controller.sqlite','node_modules/')) for name in files)
assert all(b'\r' not in payload for name,payload in files.items() if name.endswith(linux_files))
with ZipFile(out/f'Smart-DMX-{version}.zip','w',compression=ZIP_DEFLATED) as z:
    generated=out if out!=app and out.is_relative_to(app) else None
    for p in sorted(app.rglob('*')):
        if generated and p.is_relative_to(generated):
            continue
        if p.is_file() and not p.name.startswith('.env') and not ({'data','dist','node_modules','.git','__pycache__'} & set(p.relative_to(app).parts)):
            entry(z,'smart-dmx/'+p.relative_to(app).as_posix(),contents(p))
with ZipFile(out/f'Smart-DMX-{version}.zip') as z:
    assert z.testzip() is None
    assert files.keys() <= set(z.namelist())
print(f'{len(files)} file identici verificati nello ZIP e nello script autonomo.')
