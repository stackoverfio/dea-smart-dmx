"""Stage only tracked app assets and the verified private Node runtime."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import zipfile

here = Path(__file__).resolve().parent
repo = here.parent
target = sys.argv[1]
digests = {
    'win-x64': '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc',
    'darwin-arm64': 'a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14',
    'darwin-x64': '584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272'
}
win = target == 'win-x64'
base = 'node-v24.24.0-' + target
archive = repo / 'dist' / (base + ('.zip' if win else '.tar.gz'))
if hashlib.sha256(archive.read_bytes()).hexdigest() != digests[target]:
    sys.exit('SHA-256 Node.js non valido')
if json.loads((repo/'package.json').read_text())['version'] != json.loads((here/'tauri.conf.json').read_text())['version']:
    sys.exit('Versioni Desktop e controller diverse')
out = here / 'runtime'
if out.exists():
    shutil.rmtree(out)
out.mkdir()
with zipfile.ZipFile(archive) if win else tarfile.open(archive) as source:
    for name, dest in [('node.exe' if win else 'bin/node', 'node.exe' if win else 'node'), ('LICENSE', 'LICENSE-Node.txt')]:
        path = base + '/' + name
        data = source.read(path) if win else source.extractfile(path).read()
        (out/dest).write_bytes(data)
(out/('node.exe' if win else 'node')).chmod(0o755)
files = subprocess.check_output(['git','ls-files','-z','server','public','package.json','LICENSE'],cwd=repo)
for name in files.decode().strip('\0').split('\0'):
    (out/name).parent.mkdir(exist_ok=True,parents=True)
    shutil.copyfile(repo/name, out/name)
(out/'desktop').mkdir()
for name in ['controller.mjs','manager.mjs','manager.html','manager.css','ui.mjs',
             'node_modules/qrcode-generator/dist/qrcode.mjs']:
    dest=out/'desktop'/name
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(here/name,dest)
