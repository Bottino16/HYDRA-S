# Integração operacional do Uno — preparação de software

Firmware único: `firmware/sda/sda.ino`, perfil `UNO_3P_2F_INTEGRATED`.
Não é o sketch observador nem o diagnóstico V3. Nenhuma gravação ou COM real foi utilizada nesta entrega.

## Comportamento implementado

- Mesmo protocolo v1 de sequência, checksum, ACK, telemetria e comandos individuais B01/B02/B03; **9600 baud** no firmware integrado e backend. Diagnóstico V3 separado continua a 115200.
- Inicialização/reconexão em MANUAL; nunca retoma AUTO ou pedidos antigos sem autorização. Desligamento prioritário preservado.
- Adafruit DHT11 em D9, ADC de solo A0, dois ultrassônicos alternados D4/D5 e D6/D7 e máximas em D2/D3. Sem pino de buzzer inventado.
- Mínimas derivadas de distância válida e calibração individual revisada; máximas físicas preservadas. Limite percentual de máximo continua como proteção redundante. Distâncias inválidas ou vencidas não viram zero.
- Origem B01 exige contato físico adicional revisado, LOW com água e aberto bloqueando, com pino explicitamente informado. Rio ilustrativo nunca comprova água na origem.
- Solo aceita calibração crescente ou decrescente. Não foram atribuídos valores reais à sonda do usuário.
- Reservatórios continuam usando o monitoramento existente, com preferência individual %/L; litros exigem capacidade útil calibrada. 25 L/6 L geométricos não substituem calibração.
- Backend confere identidade, baud e SHA-256 do perfil compilado; também confere os parâmetros/hash do monitoramento. Perfil virtual é recusado em operação física. Alteração de calibração bloqueia novas partidas; parada continua possível quando a identidade e a comunicação são conhecidas.
- Agendamento só com AUTO autorizado; após ciclo encerrado e confirmado, retorna ao AUTO anterior somente sem intervenção, emergência ou falha. MANUAL continua prioritário.

## Temporização e memória

`pulseIn` tem timeout de 30 ms, com filtros e intervalo entre canais. A Adafruit DHT suspende interrupções durante a captura; o backend reserva **250 ms após o ACK de heartbeat** para aquisição. Não envia outro comando nessa janela, incluindo OFF: ele fica prioritário para o fim da janela, sem promessa de parada instantânea. O firmware expira a permissão de começar a leitura e não enfileira telemetria durante a reserva.

Timer1, prescaler 64, mantém a contagem operacional mesmo durante a captura DHT. O driver o consulta antes/depois de aquisições: cada intervalo deve ser inferior a 262 ms. Timer1 fica reservado, sem Servo/PWM adicional. Watchdog, perda de heartbeat, limite de ciclo e SOIL_WET permanecem.

Telemetria integrada usa escrita limitada sem heap e sem grandes listas de argumentos; RX 112/TX 320 bytes. Overflow de composição força MANUAL/OFF. A pilha e a latência são verificadas na emulação; os resultados não comprovam estabilidade elétrica.

## Configurar depois da revisão física

1. Usar `docs/operational-hardware.example.json` como **modelo**, em `.data/operational-hardware.json`. O exemplo permanece não aprovado, com saídas desativadas e calibrações ausentes. Não copiar a fixture dos testes.
2. Confirmar relé B03: D13 atual ou D10 proposto, com revisão de boot/reset e circuito inativo seguro. D13 pode pulsar antes de `setup`; software não elimina esse risco. Informar origem B01 ou manter sua saída desabilitada. Validar ECHO desconectado, alimentação/GND e polaridades: eco plausível não prova sensor conectado.
3. Medir vazio/cheio, faixa válida, mínimos seguros e solo seco/molhado. Registrar calibração no monitoramento existente e copiar os mesmos milímetros para o perfil; seu `reservoirConfigSha256` é SHA-256 do JSON retornado por `ReservoirMonitoring.get()`. Não usar a capacidade geométrica como volume útil medido.
4. Após aprovação técnica, preencher as revisões e a máscara de saídas autorizadas. Gerar o header sem tocar no Arduino:

```powershell
node scripts/prepare-operational-firmware.js .data/operational-hardware.json
```

O comando imprime `flags` para a compilação. Exemplo de compilação sem upload:

```powershell
$build = node scripts/prepare-operational-firmware.js .data/operational-hardware.json | ConvertFrom-Json
& 'C:\Program Files\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe' compile --fqbn arduino:avr:uno --build-path .data/operational-reviewed-build --build-property ('compiler.cpp.extra_flags=' + ($build.flags -join ' ')) firmware/sda
```

Não modificar o header manualmente: ele precisa corresponder ao perfil do backend. Gerador não aceita aprovação/calibração incompletas. Artefatos de `.data/firmware-integrated-build` são **testOnly**, com pinagem/calibração fictícias; não gravar na montagem.

## Conexão futura, somente após autorização

Manter cargas isoladas; gravar o binário revisado e conferir sua identidade. Para iniciar o servidor físico local, as variáveis do processo serão `SIMULATE=false`, `HYDRA_DIAGNOSTIC=false`, `HYDRA_NGROK=false`, `HOST=127.0.0.1`, `SERIAL_PORT=COM11`, `RESERVOIR_MONITOR_MODE=off` e `OPERATIONAL_HARDWARE_PROFILE` apontando para o perfil revisado. `APP_ORIGIN`/cookie devem corresponder ao acesso local. **Iniciar esse servidor com perfil válido abre a COM e pode resetar a placa; requer autorização específica.** Não iniciar junto com outro consumidor da porta.

Validar primeiro telemetria, desconexão, perda de ACK e parada com cargas isoladas; só depois ensaio operacional supervisionado. D13, origem B01 e calibrações continuam pendentes. Ngrok existente permanece restrito à SIMULAÇÃO; não expor comandos físicos pela internet nesta entrega.

## Testes reproduzíveis sem hardware

```powershell
$env:FIRMWARE_INTEGRATED_TEST='true'; node scripts/check-sketch.js
Remove-Item Env:FIRMWARE_INTEGRATED_TEST
node --test test/integrated-operation.test.js test/manual-operation.test.js test/protocol.test.js
```

Os dados em `test/fixtures/integrated-profile.js`, incluindo D10/D8 e distâncias, são exclusivamente fictícios. Não aprovam nem mudam a montagem real. `.env`, perfis privados e modelos instalados não foram alterados; nenhum commit foi realizado.

## Resultados desta entrega

Arquivos desta implementação: `firmware/sda/{Config.h,Sensors.h,sda.ino,DiagnosticSensors.h,TelemetryWriter.h}`, `firmware/tests/control_tests.cpp`, `src/{device-link.js,protocol.js,serial-transport.js}`, `src/services/{device-service.js,operational-hardware.js,integrated-hardware.js}`, `public/maquete.js`, `scripts/{check-sketch.js,prepare-operational-firmware.js}`, `test/integrated-operation.test.js`, `test/fixtures/integrated-profile.js`, o exemplo de perfil e este roteiro. Alterações anteriores em outros arquivos foram preservadas.

- 42 testes direcionados aprovados (integração, MANUAL/agendamento, protocolo, permissões, diagnóstico, login/ngrok e bloqueios de compilação).
- Núcleo AVR: 9.329 verificações, 3.072 vetores equivalentes C++/JS e 25 cenários sem falhas; concorrência: outras 7 verificações aprovadas.
- Firmware integrado emulado por 17 s: três saídas observadas individualmente, parada por máxima, 13 ACK/NACK, 16 telemetrias válidas, falhas de sensores e origem recusadas. Maior tempo observado entre pedido OFF e ACK: 325 ms; não é garantia de latência física.
- Uno integrado: cerca de 20,5 kB de flash e 1.109 bytes de RAM estática; margem observada entre dados estáticos e pilha de 418 bytes, sem prova de pior caso físico.
- Sketch legado e diagnóstico V3 também compilaram e passaram em suas execuções completas de 17 s. Diagnóstico manteve as três saídas sem habilitação.
- Instância existente na porta 3000 preservada em simulação. O backend em execução não foi reiniciado para carregar os novos módulos.
- Nenhuma porta real, gravação, comando físico, alteração de `.env`, commit ou push. Firmware de ensaio permanece `testOnly` e o perfil real continua não aprovado.
