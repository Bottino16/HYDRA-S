param([ValidateRange(1024,65535)][int]$Port = 3001)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    if (-not $env:ADMIN_USER) { $env:ADMIN_USER = Read-Host 'Usuario MASTER (ex.: master_hydra)' }
    if (-not $env:ADMIN_PASSWORD) {
        $demoPassword = Read-Host 'Senha forte MASTER: 12+ caracteres, maiuscula, minuscula, numero e simbolo' -AsSecureString
        try { $env:ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $demoPassword).Password }
        finally { $demoPassword.Dispose() }
    }
    & node (Join-Path $PSScriptRoot 'start-demo-local.js') $Port
} finally {
    Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
    Pop-Location
}
