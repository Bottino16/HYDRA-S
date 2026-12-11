# Auditoria final de prontidão — HYDRA-S

Data: 11/12/2026. Arduino desconectado; nenhuma COM foi aberta, nenhum upload ou comando físico foi executado. DEMO não modificada. Sem commits.

## Parecer

**Operação física das bombas NÃO está pronta: B01, B02 e B03 estão desabilitadas no HEX final.** A comunicação e o monitoramento podem ser validados com as cargas isoladas. Não utilizar o perfil de ensaio isolado para bombas conectadas.

| Área | Parecer |
|---|---|
| Software | Correções direcionadas aprovadas em testes; aquisição/comandos compatíveis a 115200. |
| Firmware | Operacional integrado, não testOnly, compilado; saídas intencionalmente bloqueadas. |
| Comunicação Arduino | Caminho virtual validado; conexão USB atual e baud do firmware instalado não verificados fisicamente. |
| Sensores | Aquisição/DTO/DOM verificados virtualmente; leitura física, montagem, desconexão de ECHO e calibração pendentes. |
| Bombas individuais | ON/OFF comprovados com perfil fictício em AVR e serial virtual. Zero saídas habilitadas no artefato para a montagem real. |
| Apresentação simulada | Alternativa existente preservada; inicializador localizado. DEMO não iniciada nem retestada nesta auditoria. |
| Apresentação física | Não liberada para cargas; depende das condições listadas abaixo. |

## Achados, evidências e correções

| Funcionalidade | Resultado / evidência | Problema identificado | Correção nesta revisão | Pendência física |
|---|---|---|---|---|
| Mapeamento/LOW | Config.h + cabeçalho gerado: B01 D10, B02 D12, B03 D11; D13 não usado | Nenhuma divergência atual | Preservado | Conferir níveis durante energização/reset com cargas isoladas; setup não protege o período do bootloader |
| AUTO | integrated-operation.test.js verifica AUTO e retorno MANUAL em 9600/115200 | Parâmetro local `options` ocultava o monitor externo em rawCommand; AUTO integrado era recusado | Renomeado para sendOptions | Calibrações das saídas habilitadas continuam obrigatórias |
| Recepção a 115200 | Gerador define SERIAL_RX_BUFFER_SIZE=128 no sketch e no core; Config.h recusa 115200 sem essa flag | RX padrão 64 bytes pode transbordar durante espera de eco de 30 ms | Buffer 128; backend mantém uma transação em voo, comando menor que RX112 do parser | Ensaiar UART real; não enviar comandos por outro aplicativo |
| Ultrassônicos/comandos | Emulação completa inicialmente recusou B01 código 4 durante tráfego UART; após correção observou B01/B02/B03 | pulseIn mede ciclos e pode subestimar eco durante ISR serial, invalidando a mediana | pulseInLong no perfil integrado, timeout 30 ms; mantém canais alternados, mediana, faixa e invalidação | Ruído elétrico/ECHO flutuante ainda podem produzir pulsos plausíveis; teste de desconexão obrigatório |
| DHT independente | 37 checks do núcleo AVR incluem DHT inválido e outras leituras irrelevantes ausentes | Dependência global indevida já corrigida na preparação anterior | Preservada independência; falha ambiental continua como alerta | Validar DHT11 real, alimentação e GND |
| OFF | Control.h permite desligar mesmo uma saída desabilitada; modo MANUAL permanece exigido | Máscara impedia até pedido OFF de saída já bloqueada | Máscara agora restringe apenas ON | ACK confirma saída lógica, não vazão nem contato elétrico do relé |
| Seis comandos | integrated-operation.test.js: seis ON/OFF, duas velocidades; physical-integration.test.js e water-experience.test.js: HTTP/telemetria/DOM | Nenhuma falha restante nesses cenários | ACK de ON e OFF deve coincidir com estado solicitado | Perfil real continua [false,false,false] |
| Fila/parada | manual-operation.test.js: OFF cancela partida aguardando ACK; emergencyStop usa setMode MANUAL | Nenhuma fila presa reproduzida nos cenários atuais | Mantidas serialização, cancelamento e recusa explícita | Não promete parada instantânea: frame em voo, timeout ACK 2,5 s e janela DHT até 250 ms podem adiar envio |
| Hot-plug/reconexão | Teste usa SerialTransport com porta falsa: ausente → boot/hash → telemetria → MANUAL → desconexão → reconexão OFF | COM explícita não acompanha renumeração do Windows | Comportamento conservador mantido | Se COM mudar, identificar e alterar SERIAL_PORT antes de reiniciar; sem seleção ambígua ou fallback simulado |
| Sensores/%/L | Distâncias em mm, solo bruto, DHT e duas boias máximas; conversões e Digital Twin cobertos pelos testes | Nenhuma calibração real disponível | Não importados os defaults do ZIP | %/L e solo relativo indisponíveis até calibração suficiente; 25 L/6 L são referências geométricas |
| Segurança/permissões | auth.test.js: MASTER/CLIENTE, CSRF, sessão, sockets; nenhum comando anônimo/CLIENTE autorizado | Nenhuma regressão nesses testes | Preservado | Ngrok do projeto original continua limitado à simulação por configuração; não publicar controle físico |
| Agendamentos | manual-operation.test.js: MANUAL bloqueia agenda; ciclo normal retorna ao AUTO previamente autorizado; parada impede retomada | AUTO físico sofria do defeito de monitor citado acima | Corrigido acesso ao monitor; regras mantidas | Validar ciclo físico apenas após liberar condições da B03 |
| Execução | Node 20.20.2 (requisito >=20.19), 11 dependências instaladas, Arduino CLI 1.6.0 | ADMIN_PASSWORD não está configurada no ambiente permanente; DB_MODE atual é memory | Comando abaixo pede senha ocultamente sem alterar .env | Histórico/contas em memória não sobrevivem ao reinício; não equivale a persistência MySQL |

O ZIP usa 115200, JSON simples, P/1:1/1:0/X, Adafruit e pulseIn. Não possui ACK correlacionado nem aplica boias máximas no firmware. O integrado conserva JSON por linha com envelope v1/checksum/seq/ACK, identidade e proteções no controlador. O sketch do ZIP não é substituto intercambiável do integrado: somente igualar baud não torna os protocolos compatíveis.

## Rastreamento dos seis comandos

| Comando | HTTP do botão | Saída e confirmação |
|---|---|---|
| Ligar B01 | POST /api/bombas/1, on=true, ms opcional | Control.request(1), D10 LOW apenas se autorizado; ACK pumps[0]=true |
| Desligar B01 | POST /api/bombas/1, on=false | D10 HIGH, cancelamento prioritário; ACK pumps[0]=false |
| Ligar B02 | POST /api/bombas/2, on=true, ms opcional | Control.request(2), D12 LOW apenas se autorizado; ACK pumps[1]=true |
| Desligar B02 | POST /api/bombas/2, on=false | D12 HIGH, cancelamento prioritário; ACK pumps[1]=false |
| Ligar B03 | POST /api/bombas/3, on=true, ms opcional | Control.request(3), D11 LOW apenas se autorizado; ACK pumps[2]=true |
| Desligar B03 | POST /api/bombas/3, on=false | D11 HIGH, cancelamento prioritário; ACK pumps[2]=false |

Percurso comum inspecionado: public/maquete.js → sdaRequest com sessão/CSRF → monitoring-routes.js (MASTER) → monitoring-controller.pump → device-service.pumpId/startPump/rawCommand → DeviceLink (seq/checksum, uma transação) → SerialTransport (porta exclusiva, 115200) → sda.ino readSerial/commandLine → Control → applyRelays → ACK → DeviceLink/state → Socket.io estado_sistema → maquete/Digital Twin. Nenhum clique altera o estado confirmado antecipadamente.

Recusas possíveis: 401 sem sessão; 403 CLIENTE/CSRF/origem; 400 ID/duração inválidos; 409 saída desabilitada, emergência, substituição por parada/modo, agenda em MANUAL ou NACK (boot, origem seca, destino cheio, sensor pertinente, cooldown, tempo máximo, simultaneidade, intervalo, SOIL_WET, sequência/formato/parâmetros); 503 sem identidade/hash/baud/perfil/dado recente/calibração pertinente; 504 ACK ausente. Um POST aceito não prova circulação de água. O firmware recusa ON não executado em vez de deixá-lo pendente para partida posterior. Repetição de frame/seq é recusada; nova solicitação do usuário recebe nova sequência. A duração vazia utiliza o máximo seguro, não duração ilimitada.

## Artefato final e evidência

- Firmware: `.data/zip-integration-build/sda.ino.hex`.
- Perfil correspondente: `.data/operational-115200.json`.
- Identidade: UNO_3P_2F_INTEGRATED; testOnly=false; isolatedOutputTest=false; 115200 baud.
- Pinagem: D10/D12/D11, máximas LOW D2/D3, TRIG/ECHO D4/D5 e D6/D7, DHT9, solo A0.
- Saídas compiladas: **B01=false, B02=false, B03=false**.
- Flash: 19.952 / 32.256 bytes; RAM estática 1.147 / 2.048 bytes; sobram 901 para pilha/temporários, não uma garantia de pico.
- HEX SHA256: `ef22f4417cd89af34fe6c1c59cd0f190a9072302ac8e1012c9c28656ae63860e`.
- ConfigHash compilado: `b8ca481923d0cc34541d36063a2e033112e7f9db2d8165a50a64b12a01fb53b8`.
- `.data/zip-integration-build/manifest.json` registra hashes dos 11 arquivos fonte do firmware/gerador, perfil, flags e HEX. Verificado que identidade e configHash estão no conteúdo binário do HEX. Qualquer edição posterior invalida esta evidência.
- Emulação completa com perfil fictício testOnly (NÃO GRAVAR esse build): 17 s virtuais, 16 telemetrias, 13 ACKs, três saídas observadas, paradas testadas com ACK máximo observado de 20 ms, margem mínima observada da pilha de 347 bytes. Não é limite temporal universal nem validação física.
- Suíte direcionada: 70 testes aprovados (auth, integrado, manual, integração física virtual e Water Experience); teste serial de detecção/COM renumerada: 1 aprovado. Subconjunto integrado reexecutado após ajustes: 10 aprovados, incluindo 37 checks AVR do núcleo. Não somar reexecuções como novos testes.

## Liberação por bomba

| Bomba | Habilitada no HEX? | Condições ainda faltantes |
|---|---|---|
| B01 D10 | Não | Sensor físico de água na origem, com falha aberta bloqueando; distâncias/faixa do Poço e revisão elétrica/sensores/boot. Máxima do Poço continua desligando/bloqueando B01. |
| B02 D12 | Não | Distâncias vazio/cheio, faixa e mínimo seguro do Poço e Caixa; revisão elétrica/sensores/boot. Máxima da Caixa continua desligando/bloqueando B02. Não depende do DHT, solo ou proteção da origem B01. |
| B03 D11 | Não | Calibração/faixa/mínimo seguro da Caixa e bruto seco/molhado do solo; revisão elétrica/sensores/boot. Não depende de calibração do Poço nem DHT. SOIL_WET permanece. |

Também permanecem limites físicos atuais: uma bomba simultânea, intervalo de partida de 2 s, intervalo entre ciclos de 30 s e máximos de 120/120/60 s. Não houve evidência elétrica autorizando eliminá-los. Não converter esses impedimentos em boias/leituras simuladas. Após fornecer e revisar os dados, perfil e HEX precisam ser regenerados juntos; trocar somente false por true no JSON causa divergência de hash e NÃO libera as saídas.

## Comandos para a apresentação

Somente executar gravação e testes reais após autorização e isolamento das cargas sob supervisão técnica. Fechar Monitor Serial, painel Web Serial do ZIP e servidor antes da gravação. Apenas um processo pode possuir a COM.

### 1. Identificar a COM sem abrir comunicação

```powershell
Get-CimInstance Win32_PnPEntity | Where-Object { $_.Name -match '\(COM\d+\)' } | Select-Object Name,Status
```

Os exemplos abaixo assumem COM11; substituir pela porta efetivamente identificada.

### 2. Gravar o operacional preparado, com saídas bloqueadas

```powershell
cd "C:\Users\felip\OneDrive\Desktop\HYDRA-S"
Get-FileHash ".data\zip-integration-build\sda.ino.hex" -Algorithm SHA256
& "C:\Program Files\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe" upload --fqbn arduino:avr:uno --port COM11 --input-file ".data\zip-integration-build\sda.ino.hex"
```

Conferir o SHA256 acima antes de gravar. Não usar `.data/firmware-integrated-build` (fixture testOnly), `.data/zip-isolated-build` ou o sketch do ZIP para operar bombas.

### 3. Iniciar em PowerShell novo

```powershell
cd "C:\Users\felip\OneDrive\Desktop\HYDRA-S"
$env:SIMULATE='false'
$env:HYDRA_DIAGNOSTIC='false'
$env:HYDRA_NGROK='false'
$env:RESERVOIR_MONITOR_MODE='off'
$env:SERIAL_PORT='COM11'
$env:OPERATIONAL_HARDWARE_PROFILE='.data/operational-115200.json'
$env:HOST='127.0.0.1'
$env:PORT='3003'
$env:APP_ORIGIN='http://localhost:3003'
$env:COOKIE_SECURE='false'
$env:ADMIN_USER='master_hydra'
$senha=Read-Host 'Defina a senha forte MASTER (12+, maiuscula, minuscula, numero e simbolo)' -AsSecureString
$env:ADMIN_PASSWORD=[System.Net.NetworkCredential]::new('', $senha).Password
$senha.Dispose()
try { node server.js } finally { Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue }
```

O .env existente fornece SESSION_SECRET e DB_MODE=memory. A senha é definida para esta execução em memória, não gravada em arquivo. Se porta 3003 ocupada, não encerrar processos indiscriminadamente: identificar a instância. Servidor iniciado sem USB tenta reconectar a cada 3 s; nunca substitui Arduino ausente pelo simulador. Acesso local: http://localhost:3003/login.html. Ctrl+C encerra o servidor.

### 4–6. Painel, sensores e saídas

Entrar como master_hydra usando a senha definida. Confirmar HARDWARE, MANUAL e telemetria recente. Verificar os dois canais separadamente aproximando alvo de apenas um sensor; confirmar DHT, bruto do solo e as máximas acionadas individualmente. Desconectar sensor sob supervisão e conferir indisponibilidade, não apenas número plausível. Configurações mantêm unidades %/L por reservatório, sem porcentagem ou litros físicos antes da calibração. Perda USB deve mostrar Sem dados e estados desconhecidos; reconexão deve reconciliar MANUAL/OFF sem repetir ON.

**O HEX atual não permite testar ON de bombas.** Somente após satisfazer as condições individuais, regenerar perfil/HEX e autorizar gravação/ensaio, verificar ON e OFF de cada saída com cargas inicialmente isoladas, parada de emergência e perda de comunicação; conectar cargas apenas na validação técnica subsequente. Nenhum ensaio isolado autoriza por si operação hidráulica.

### 7. Alternativa DEMO — executar apenas se porta 3002 estiver livre

```powershell
cd "C:\Users\felip\OneDrive\Desktop\HYDRA-S-DEMO"
powershell -NoProfile -ExecutionPolicy Bypass -File .\INICIAR-DEMO.ps1
```

Acesso: http://localhost:3002/login.html, usuário master_demo, senha definida no inicializador. Para ngrok da DEMO, usar o mesmo comando com `-Ngrok -Domain "https://uncomplimenting-cathi-commanding.ngrok-free.dev"`; conta/domínio/authtoken precisam continuar válidos. Não modificar o original para contornar o bloqueio de publicação física. Disponibilidade externa não foi ensaiada nesta revisão.

## Arquivos alterados nesta auditoria

`firmware/sda/Config.h`, `firmware/sda/Control.h`, `firmware/sda/DiagnosticSensors.h`, `scripts/prepare-operational-firmware.js`, `scripts/check-sketch.js`, `src/services/device-service.js`, `test/integrated-operation.test.js` e este relatório. Artefatos privados recompilados em `.data/zip-integration-build`. Alterações preexistentes preservadas; sem commits. Nenhuma alteração em layout, DEMO, .env, firmware instalado ou serviços externos.
