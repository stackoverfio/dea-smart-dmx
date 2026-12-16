[CmdletBinding()]
param(
    [string] $Target = $(if ($env:SMART_DMX_PI) { $env:SMART_DMX_PI } else { 'dea@smartdmx.local' }),

    [switch] $PackOnly
)

$ErrorActionPreference = 'Stop'
if (!$PackOnly -and $Target -notmatch '^(?:[A-Za-z0-9_][A-Za-z0-9_.-]*@)?[A-Za-z0-9][A-Za-z0-9_.-]*$') {
    throw 'Usa un nome host, un IPv4 o un alias SSH, con utente facoltativo.'
}

$projectPath = Split-Path -Parent $PSScriptRoot
$packager = Join-Path $PSScriptRoot 'package-raspberry.py'
$installer = Join-Path $projectPath 'dist/Installa-Smart-DMX-Raspberry.sh'
$python = Get-Command python -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if ($python) {
    & $python.Source $packager
} else {
    $launcher = Get-Command py -CommandType Application | Select-Object -First 1
    & $launcher.Source -3 $packager
}
if ($LASTEXITCODE -ne 0) { throw 'Creazione del pacchetto Raspberry fallita.' }
if ($PackOnly) { return }

$ssh = Get-Command ssh -CommandType Application | Select-Object -First 1
$scp = Get-Command scp -CommandType Application | Select-Object -First 1
$remoteName = '.smart-dmx-update-' + [guid]::NewGuid().ToString('N') + '.sh'
$digest = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant()
Write-Host "Trasferimento a $Target..."
& $scp.Source $installer "${Target}:$remoteName"
if ($LASTEXITCODE -ne 0) { throw 'Trasferimento SCP fallito.' }

$remoteCommand = @(
    'set -e; cd ~;'
    "trap 'rm -f -- $remoteName' EXIT;"
    "printf '%s  %s\n' '$digest' '$remoteName' | sha256sum --check --status ||"
    "{ echo 'Il checksum del pacchetto trasferito non corrisponde.' >&2; exit 1; };"
    "sudo bash $remoteName --solo-app"
) -join ' '
& $ssh.Source -t $Target $remoteCommand
if ($LASTEXITCODE -ne 0) { throw "Aggiornamento Raspberry fallito. Controlla il messaggio dell'installatore." }
Write-Host 'Aggiornamento completato. Il servizio risponde a /health.'
