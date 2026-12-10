# Finalização do modo MANUAL — HYDRA-S

09/12/2026. Escopo autorizado: funcionamento integrado do MANUAL, segurança, interface existente e validação em computador. **Nenhuma COM física, gravação, carga, mudança elétrica, .env real, operação destrutiva de banco ou commit.**

## Problemas confirmados e correções

| Achado no código anterior | Alteração implementada |
| --- | --- |
| Control.h/PumpControl iniciavam AUTO e retornavam AUTO por heartbeat perdido. | Inicialização MANUAL/OFF; perda de heartbeat leva/conserva MANUAL/OFF e cancela pedidos. Heartbeat recuperado não autoriza AUTO. |
| Agendamento podia chamar prepareManual e enviar irrigação durante MANUAL. | Ocorrência durante MANUAL é bloqueada/registrada, sem replay após retomada; serviço revalida autorização AUTO antes da execução. |
| Fila FIFO/Promise de controles não distinguia prioridade da parada. | Fila de controle com prioridade e geração; parada cancela pedidos ainda não transmitidos, invalida etapas de comandos anteriores e é priorizada na fila de frames. Frames já em voo aguardam ACK/timeout. |
| Uma intenção manual podia permanecer após falha de sensor/interrupção, ou partir depois de uma parada de outra bomba. | Falha de segurança cancela intenção afetada; OFF limpa partidas ainda pendentes no controlador. Novas partidas precisam de ação explícita. Saídas já ligadas em MANUAL continuam independentes salvo troca global de modo/emergência. |
| Timeout de ACK podia conservar visualmente o último estado como confirmado. | Timeout invalida estado; ACK atrasado de pedido encerrado é ignorado. ACK incompatível com modo/OFF solicitado não gera sucesso. |
| Resposta HTTP antiga de ON podia sobrescrever feedback posterior de OFF. | Revisão local por cartão; feedback de resposta anterior é descartado. Estados continuam vindo de ACK/telemetria, sem ON otimista. |
| Não existia parada de emergência global dedicada na implementação operacional atual, apesar de constar como requisito. | Ação única MASTER na barra existente e rota protegida; bloqueio de partidas, cancelamento e pedido global MANUAL/OFF, com confirmação honesta. Reativação explícita em AUTO. |
| Código técnico da base de conhecimento ainda explicava retorno automático por heartbeat. | Atualizado somente o documento técnico de modos/proteções para refletir esta revisão; algoritmo RAG, modelo, limites e documentos agronômicos intactos. |

Também corrigida uma falha de composição anterior em server.js: configurações de teste com settingsFile ausente causavam path.dirname(undefined) ao criar monitor de reservatórios. Usa-se o diretório padrão existente como fallback. O teste de recusa de demonstração em hardware agora pode concluir sem abrir porta ou escrever bytes.

## Funcionamento final

MASTER seleciona MANUAL e solicita B01/B02/B03 pelos controles existentes. Duração, origem com água, boias, sensores, SOIL_WET, máximo por ciclo, cooldown, gap e simultaneidade continuam impostos pelo mesmo núcleo. ON aceito com saída ainda false é espera, não bomba ligada. OFF pode ser solicitado enquanto ON está pendente, sem esperar a duração total; a interface aguarda confirmação real.

O backend reconcilia MANUAL após início/perda/reconexão, sem restaurar pedidos. Boot do controlador informa manualSafe:true, que permite distinguir esta revisão de um operacional antigo. Isso é declaração de compatibilidade, não autenticação ou certificado físico. Em hardware, comandos ficam bloqueados sem essa identificação. A forma do envelope/checksum e os comandos operacionais permanecem v1.

AUTO só é habilitado por uma ação explícita autorizada do MASTER e ainda decide conforme sensores e proteções. Perder comunicação/iniciar novamente suspende em MANUAL, inclusive se a execução anterior estava em AUTO. Não foi criada persistência de comandos ON nem AUTO em EEPROM: o padrão MANUAL é a recuperação conservadora.

**Limitação importante de agendamento:** o comando v1 individual exige MANUAL. Uma ocorrência elegível em AUTO explicitamente autorizado executa pelo caminho manual existente e permanece em MANUAL ao terminar; não reativa AUTO silenciosamente. Agendamentos seguintes exigem retomada explícita. Integração completa da política/agendamento AUT-2 continua posterior. Isto preserva a regra principal de não retomar AUTO automaticamente sem introduzir protocolo novo.

**Limitação da emergência:** marca do backend em memória, sem journal durável do motivo. Enquanto a instância vive, ON é recusado até AUTO explícito; após reinício, ocorre MANUAL/OFF conservador, sem restauração de demanda. Não se declara emergência persistida/antirollback AUT-2 implementada.

Telemetria, Socket.io, sensores, boias, histórico/eventos/CSV, Digital Twin, preferências, monitor observador e Assistente continuam integrados. Não há página, cartão ou modo de apresentação paralelo. Foi preservado o sequenciador DEMO-1 já existente e suas regressões; ele não foi usado para validar o novo MANUAL.

## B03 e pendência L-2

Não existe no checkout atual um relatório L-1 específico com a reprodução histórica completa. As notas antigas mencionam L-2; não foi atribuída uma causa única não demonstrada. Confirmado por inspeção e testes:

- Cenário normal inicia solo 42%, acima do wet inicial de 40%; SOIL_WET/código 9 é uma recusa correta.
- B03 pode ligar abaixo de wet, inclusive entre dry e wet, desde que haja água e sensores válidos; a histerese de AUTO não impede a solicitação MANUAL nessa faixa.
- Caixa sem mínima, sensores inválidos, cooldown e concorrência explicam outras recusas reais e continuam ativos.
- Foi corrigida a retenção de intenção manual após falha e a falta de prioridade/cancelamento da parada.
- API, simulador, sketch emulado e navegador demonstraram B03 confirmada ON/OFF. Não foi necessário enfraquecer SOIL_WET ou inventar leituras.

O limite conhecido após ACK é mostrado na barra atual; o motivo do controlador continua em português no cartão. A demonstração deve usar solo abaixo do wet ou mostrar a recusa legitimamente. Não elevar limiares só para contornar uma trava.

## Arquivos

Produção modificada:

- firmware/sda/Control.h — padrão MANUAL, heartbeat conservador, limpeza de demandas/pedidos.
- firmware/sda/sda.ino — identificação opcional de compatibilidade no anúncio de boot; pinos/parser/driver preservados.
- src/pump-control.js — espelho das mesmas decisões C++.
- src/simulated-board.js — mesma identificação de boot do firmware atualizado.
- src/device-link.js — prioridade/cancelamento, sequência atribuída no envio, timeout sem estado presumido.
- src/services/device-service.js — coordenação, reconciliação, cancelamento por geração, autorização de AUTO, emergência e limiares conhecidos.
- src/services/scheduler.js — bloqueio de ocorrência MANUAL/emergência.
- src/controllers/monitoring-controller.js e src/routes/monitoring-routes.js — autoria e rota MASTER de emergência com CSRF existente.
- public/maquete.js — feedback correlacionado, ajuda MANUAL/SOIL_WET, estado desconhecido correto e botão global na composição atual.
- server.js — fallback de diretório para composição com settingsFile ausente.
- knowledge/hydra-modos-protecoes.md — atualização factual mínima do comportamento técnico.

Testes/runner modificados:

- firmware/tests/control_tests.cpp e concurrency_tests.cpp.
- scripts/check-sketch.js.
- test/protocol.test.js, phase2.test.js, dashboard.test.js, knowledge-system.test.js, aut2-controller.test.js e observer-runtime.test.js.

Novos:

- test/manual-operation.test.js.
- docs/MODO-MANUAL-TCC.md.
- Este relatório.

### Por que testes anteriores mudaram

1. Testes de heartbeat deixam de esperar AUTO e passam a exigir MANUAL/OFF, conforme nova autorização.
2. Testes de fila/concorrência passam a exigir novo pedido para a partida cancelada pelo OFF; simultaneidade/gap/cooldown não foram reduzidos.
3. Testes C++ de AUTO agora autorizam AUTO explicitamente. Harness de temporizadores mantém heartbeat durante ensaios de máximo/cooldown; o caso específico de perda de heartbeat não o renova. Sem isso, a nova proteção impediria o ensaio do temporizador que se pretendia medir.
4. Teste integrado de agendamento autoriza AUTO antes da ocorrência, em vez de admitir execução durante MANUAL.
5. Teste de UI desconectada mantém partidas e seletor desabilitados, mas exige emergência acessível ao MASTER, para registrar inibição mesmo sem confirmação física. Não se promete que a porta desconectada execute OFF.
6. Teste do conhecimento exige a explicação atual de MANUAL, sem conservar uma instrução falsa de retorno AUTO.
7. Teste de arquivo preservado continua conferindo todos os hashes do arquivo de 07/12. Config.h/Protocol.h/Sensors.h atuais continuam iguais; Control.h/sda.ino agora podem divergir da cópia por esta revisão explicitamente autorizada. O arquivo anterior não foi sobrescrito.

Nenhum teste de autorização CLIENTE, CSRF, sensor, SOIL_WET, limites, ACK ou segurança foi removido para aprovar a mudança.

## Verificações

Testes direcionados de MANUAL incluem inicialização/heartbeat/reinício, três bombas individualmente, duração/interrupção, faixa dry–wet/SOIL_WET, falha sem religamento, espera cancelada, ACK atrasado, prioridade real no serviço, DOM/Digital Twin, scheduler, emergência, autenticação/CSRF/CLIENTE e monitor observador.

Os resultados finais da regressão ampla estão registrados no fechamento abaixo. Testes de banco MySQL foram excluídos expressamente: database.test.js, phase2-db.test.js e assistant-db.test.js. Os demais testes usam mocks, memória e diretórios temporários; o fallback legado usa porta 1 indisponível. Ollama real não foi carregado nem alterado.

Comando reproduzível da regressão segura:

```powershell
$manualTests = Get-ChildItem -LiteralPath test -Filter '*.test.js' |
  Where-Object { $_.Name -notin @('database.test.js','phase2-db.test.js','assistant-db.test.js') }
node --test --test-reporter=spec --test-concurrency=1 $manualTests.FullName
```

### Compilação e emulação

```powershell
node scripts/check-firmware.js
node scripts/check-sketch.js
```

- Matriz de boias: 3.072 vetores C++/JS equivalentes; 9.326 verificações C++ sem falhas, 25 cenários.
- Perfil de teste com duas saídas simultâneas: sete verificações sem falhas, sem alterar MAX_SIMULTANEOUS=1 do projeto.
- Sketch completo: 14.274 bytes flash (44%), 1.142 bytes RAM estática (55%), 906 bytes restantes para locais/pilha/heap.
- 17 segundos de CPU/ADC/GPIO/UART virtuais: 16 frames de telemetria, quatro ACKs e 17 verificações aprovadas; boot/ausência de AUTO espontâneo após prazo de heartbeat incluídos.
- Sem medição/prova do pior caso de pilha no hardware. Não somar os vetores como se fossem testes Node independentes.

O sketch observador continua compilado/emulado pelas suas regressões próprias, sem alteração nesta etapa. O arquivo operacional mudou, mas o binário da placa real não foi consultado nem gravado.

### Navegador

Inspeção em prévia isolada no IAB, DB memory, loopback e conta aleatória temporária, encerrada ao terminar. Desktop 1440px, tablet 768px e celular 360px, temas claro/escuro e foco de teclado. Verificado no painel: B01/B03 ON confirmado e OFF pelo botão; B03 interrompida antes dos 15 s; modo MANUAL e telemetria permaneceram ativos. Sem rolagem horizontal nas medições mobile/tablet. B02 foi validada por API/simulador/emulação e layout, sem clique de acionamento na sessão visual.

Prévia não carregou Ollama real: o serviço de IA da instância temporária usou demonstração explícita, sem alterar ambiente/configuração do projeto. Isso não valida IA-3D. Capturas mostradas na sessão; não foi produzido pacote de imagens persistido.

O teste inicial da prévia recusou login por APP_ORIGIN diferente da porta efêmera; foi corrigida apenas a configuração do processo temporário. CSRF/origens não foram relaxados.

## Limites físicos e de integração

O MANUAL atualizado está validado somente por testes e simulação. O firmware operacional físico permanece NÃO VALIDADO. Um Arduino só executa um sketch; gravar o observador substituiria o operacional e suas rotinas de boias/travas. Nenhuma dessas gravações está autorizada por esta entrega.

Não há aprovação de pinagem/montagem, da adaptação para duas bombas físicas, calibração/variantes dos HC-SR04, relés/fonte/hidráulica, boot/USB ou isolamento de cargas. B01/Rio continuam representação lógica simulada. Leituras observadoras não liberam bombas e não disputam a porta do controle.

O marcador manualSafe não equivale ao contrato completo AUT-2/INT-AUT de identidade, versões, épocas e persistência. Rejeição de bytes antigos em todos os buffers após reboot físico, journal/âncora reais, prioridade sob falhas físicas e política durável de emergência permanecem pendentes. INT-AUT-3 e ativação física não foram iniciadas.

Para apresentar amanhã em SIMULAÇÃO, siga `docs/MODO-MANUAL-TCC.md`. Ele contém os comandos PowerShell locais, login, critérios para B03, parada, retomada e encerramento. Não depende de criar um modo paralelo ou de modificar o .env real.

## Fechamento

**Rodada final: 502 testes aprovados, zero falhas/cancelados/ignorados, 225,17 s**, incluindo subtestes. Inclui os 15 testes/subtestes direcionados de MANUAL e regressões do Assistente com mocks, autenticação/sockets, monitor observador, UI, histórico/CSV, agendamento, protocolos, AUT/INT e emulação observadora. Não é a suíte MySQL; os três arquivos excluídos acima não foram executados.

A primeira rodada ampla encontrou cinco falhas (495/500): expectativa de todos os botões desabilitados na desconexão, settingsFile indefinido na composição antiga, conhecimento/teste ainda esperando AUTO por heartbeat, seletor incorreto no novo teste DOM e classificação 409 em uma fila cancelada pela perda de conexão. Foram corrigidos o fallback de composição, a classificação 503 de desconexão, a explicação técnica e os testes justificados. A segunda rodada completa, com dois cenários novos adicionais de concorrência/reinício, encerrou 502/502. Não somar rodadas como testes distintos. As alterações posteriores ao início dessa rodada limitaram-se a comentários explicativos e documentação, sem novas decisões operacionais.

JavaScript de produção tocado passou em `node --check`; `git diff --check` sem erros, apenas avisos preexistentes de normalização CRLF/LF.

Manifesto inicial: **365 arquivos** rastreados/não rastreados. Comparação SHA-256 final: **344 preexistentes idênticos, 21 modificados exclusivamente no escopo listado, três novos, nenhum removido**. Total: 368. Os demais arquivos anteriores, incluindo o arquivo de preservação v1, contratos/componentes observadores e relatórios não rastreados, ficaram intactos. Não atribuir todas as entradas do status Git a esta entrega.

Branch `master`, HEAD preservado `387c2bf67289b7049785bfd02d9d1c16cf2e381a`. Índice sem alterações; sem commits, staging, push, reset ou reescrita. `.env` real não foi editado. Log de execução em `.data/manual-regression-final.log`, ignorado pelo Git. Prévia temporária encerrada; nenhum serviço do usuário foi encerrado/reiniciado. Nenhuma tentativa de acessar/remover a pasta temporária bloqueada de etapas antigas.

Entrega concluída em software/simulação. Aguardar avaliação do usuário; não ampliar escopo nem ativar hardware.
