param([string]$Domain, [ValidateRange(1,65535)][int]$Port = 3000, [switch]$Local, [switch]$IsolatedOutputs)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    if ($IsolatedOutputs) {
        if ($Domain -or $Local) { throw 'Ensaio isolado não pode ser combinado com ngrok ou simulador.' }
        if (-not $PSBoundParameters.ContainsKey('Port')) { $Port = 3003 }
        $confirmation = Read-Host 'Somente GPIO, bombas e módulos de relé desconectados, supervisão técnica. Digite CARGAS ISOLADAS'
        if ($confirmation -cne 'CARGAS ISOLADAS') { throw 'Ensaio não iniciado.' }
        $securePassword = Read-Host 'Defina a senha MASTER forte (12+, maiúscula, minúscula, número e símbolo)' -AsSecureString
        $previousPassword = $env:ADMIN_PASSWORD
        try {
            $env:ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $securePassword).Password
            & node -e "require('dotenv').config({quiet:true});const fs=require('fs'),file='.data/zip-isolated.pending.json';const p=require('./src/services/integrated-hardware').validateIntegrated(JSON.parse(fs.readFileSync(file,'utf8')));if(!p.isolatedOutputTest||p.testOnly||p.baudRate!==115200||!p.pumpOutputs.every(Boolean))throw Error('Perfil de ensaio incompatível');Object.assign(process.env,{SIMULATE:'false',HYDRA_DIAGNOSTIC:'false',HYDRA_NGROK:'false',RESERVOIR_MONITOR_MODE:'off',HOST:'127.0.0.1',PORT:'$Port',APP_ORIGIN:'http://localhost:$Port',COOKIE_SECURE:'false',SERIAL_PORT:'COM11',OPERATIONAL_HARDWARE_PROFILE:file,ADMIN_USER:'master_hydra'});require('./server').start().then(app=>{console.log('ENSAIO ISOLADO: http://localhost:$Port/login.html | master_hydra | máximo 15 s, uma saída por vez. NÃO CONECTAR CARGAS.');process.once('SIGINT',()=>app.close().then(()=>process.exit(0)));}).catch(e=>{console.error(e.message);process.exitCode=1;});"
        } finally {
            $securePassword.Dispose()
            if ($null -eq $previousPassword) { Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue } else { $env:ADMIN_PASSWORD = $previousPassword }
        }
    } elseif ($Local) {
        & node scripts/start-ngrok.js --local --port $Port
    } else {
        if (-not $Domain) { throw 'Informe -Domain https://SEU-DOMINIO.ngrok-free.app ou utilize -Local.' }
        & node scripts/start-ngrok.js --domain $Domain --port $Port
    }
    if ($LASTEXITCODE -ne 0) { throw 'Inicialização encerrada com erro.' }
} finally { Pop-Location }
