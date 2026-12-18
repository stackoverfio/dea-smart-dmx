param([Parameter(Mandatory)][string]$Tag,[Parameter(Mandatory)][string]$File)
$ErrorActionPreference='Stop'
$path=Join-Path $env:LOCALAPPDATA 'DEA-Smart-DMX-signing/ota-ed25519.dpapi'
$bytes=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
try {
    [Convert]::ToBase64String($bytes) | node "$PSScriptRoot/sign-pc.mjs" $Tag $File
    if($LASTEXITCODE){throw 'Firma non riuscita'}
} finally {
    [Array]::Clear($bytes,0,$bytes.Length)
}
