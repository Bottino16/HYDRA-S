# MON-HW-4 — Comunicação observadora e integração isolada

04/12/2026. Somente fixtures em memória. Sem commits, hardware ou ativação operacional. Firmware NÃO VALIDADO fisicamente.

## Auditoria e fronteira

Revisados os relatórios MON-HW-1/2/3, o modelo/calibração e apresentação MON-HW-1, o núcleo MON-HW-3 e os contratos/relatórios INT-AUT-1/2. Permanecem válidas as distinções entre identidade declarada e verificada, relógio remoto e proprietário, ACK/resultado e integridade/autenticidade. Esta entrega não implementa INT-AUT-3.

O DeviceService atual possui heartbeat, configuração e atuação. Não foi utilizado como canal passivo. Nenhum import novo foi adicionado ao servidor, firmware ou painel. O protocolo operacional v1, boias, AUTO/MANUAL, SOIL_WET e comandos permanecem inalterados. Os arquivos preexistentes, inclusive não rastreados, foram preservados.

## Arquivos criados

- `test/support/reservoir-observer.js`: envelope experimental, encoder de fixtures, recepção de linhas/fragmentos, sessão, frescor, composição MON-HW-3/MON-HW-1 e DTO de apresentação.
- `test/reservoir-observer.test.js`: 19 testes determinísticos novos.
- Este relatório.

Não foram alterados arquivos anteriores. Nenhum staging, commit, instalação, mudança no .env ou gravação de dados reais.

## Contrato experimental observador

É um namespace independente `HYDRA_MON_TEST`, versão 1 **deste contrato de testes**, sem relação com v1 operacional. Somente source=TEST é aceito. HARDWARE e SIMULATION são recusados; não existe modo físico escondido ou fallback. Nenhum frame recebe autoridade para operar bombas.

Uma linha JSON contém exatamente: namespace, version, source, deviceId, session, boot, sequence, sensorId, channel, startedUs, pulseUs e checksum. Canal 0 corresponde ao Poço; 1 à Caixa. São slots lógicos, não pinos. `pulseUs=null` representa ausência de eco/timeout; largura numérica representa pulso de teste. Não se aceita uma porcentagem pronta como distância.

Checksum: SHA-256 hexadecimal sobre JSON de array dos primeiros onze campos na ordem acima. Detecta alteração acidental; **não autentica origem**, pois qualquer emissor pode recalculá-lo. deviceId/sensorId são comparados com a associação fornecida ao construir o receptor. Não existe descoberta confiável de hardware nesta etapa.

`encodeFixture()` retorna texto para testes, sem escrever em transporte. `receive()` aceita uma linha completa até 2.048 bytes; schema fechado, identidade, versão, origem, integridade, tipos, sequência crescente, sessão, ordem de aquisição e tempo são conferidos antes do processamento. Não existe evento ACK, heartbeat, write, comando ou retry de saída.

`receiveChunk()` reúne fragmentos de texto já decodificado, até 8.192 bytes por chamada. A linha acumulada é limitada; overflow descarta até o próximo delimitador. Desconexão/reconexão limpa fragmentos. O futuro proprietário deve definir decodificação de bytes e ciclo de vida reais; não há biblioteca serial ou abertura de porta neste módulo. O checksum usa biblioteca Node, não foi implementado/medido no Uno.

## Sessões, reinício e tempo

`connect()` é chamado pelo harness confiável, com sessão inédita, boot monotônico e âncora de microssegundos do controlador associada ao relógio monotônico do host. Nenhuma dessas pré-condições pode ser assumida verdadeira a partir de um body web ou anúncio não verificado. São injetadas por fixtures; sincronização, deriva e identidade físicas permanecem pendentes.

Boot maior produz RESTARTED e limpa a mediana. Boot menor ou sessão reutilizada é recusado. Reconexão do mesmo boot também exige sessão inédita. Mensagem com boot diferente não é adotada automaticamente. Reinício é reconhecido pela abertura confiável de nova sessão; o frame isolado só é rejeitado. A memória de sessões limita-se a 1.024 entradas; uma nova instância perde esse histórico. Não há antirollback persistente, prova de época após reinício do host ou promessa equivalente aos journals INT-AUT-2.

A aquisição deve estar entre a âncora e o presente normalizado. Futuro, atraso igual/superior ao prazo, repetição ou aquisição anterior ao avanço do núcleo são recusados, sem renovar a conexão. O timeout de comunicação padrão é 1 s, configurável apenas para prazo positivo até 1 s. Sem mensagens aceitas nesse intervalo, as leituras são limpas e o estado vira COMMUNICATION_LOST. Regressão do relógio gera CLOCK_UNCERTAIN. Pausas fora do alcance seguro do relógio raw também invalidam a sessão.

O snapshot avança o núcleo ao presente, portanto um frame atrasado anterior a esse avanço é rejeitado conservadoramente, mesmo se ainda estivesse dentro do prazo. Isso favorece indisponibilidade sobre reutilização ambígua; filas reais e sincronização precisam projeto antes de integrar hardware. Não há tradução direta de micros remoto para Date.now ou hora civil.

## Processamento e apresentação

O receptor reconstrói exclusivamente em memória a intenção de trigger, bordas e timeout, reutilizando HcSr04Monitor. Exige alternância e silêncio definidos na MON-HW-3, sem pulso simultâneo virtual. Não recria algoritmos de filtragem: mediana de três amostras, faixa, ruído, aquecimento e vencimento continuam no núcleo existente. Um canal com timeout não preenche o outro. Um pacote recente não torna todas as amostras recentes: a validade da mediana é verificada por canal.

`estimatedLevel()` reutiliza os cálculos MON-HW-1 e verifica calibração/faixa HC-SR04. Calibração sem associação não fornece porcentagem; associação divergente é explicitamente recusada. Sem capacidade/geometria suficientes, litros ficam nulos. Nenhuma medida dos testes foi gravada como calibração real.

O DTO de snapshot mantém `river` e `reservoirs.poco/caixa`, com percent/litres/valid/reason/calibration/connected e dados brutos disponíveis. Acrescenta mode=TEST, source=TEST e physical=false. Rio é sempre 50% ilustrativo, SIMULADO e valid=false. Cada reservatório aceita preferência própria percent/litres; o valor escolhido não altera o percentual usado para representar altura. Zero válido permanece zero. Volume é ESTIMATIVA de água armazenada, não consumo.

Esse DTO prepara a fronteira de apresentação, **não está conectado à Water Experience**. A UI MON-HW-1 continua aceitando somente a fonte operacional simulada existente e suas preferências por conta/navegador. Não se deve injetar TEST nessa UI como SIMULATION/HARDWARE nem substituir guards de origem. A futura integração exigirá fonte de apresentação explicitamente aprovada e validada, sem mudar controles de bombas ou confundir timestamps monotônicos com horários civis. Visual, DOM e controles atuais não foram modificados.

## Testes

Novos: duas leituras filtradas; calibrações distintas; percent/litres independentes; schema/origem/versão/identidade/sensor; checksum; malformed/overflow/fragmentos; replay; futuro e vencimento; timeout de canal; ruído/faixa; calibração ausente; capacidade ausente; desconexão; reconexão; reinício; regressão de relógio; mediana vencida; snapshot anterior a frame atrasado; zero verdadeiro; isolamento de dependências.

Comando direcionado: `node --test --test-reporter=spec test/reservoir-observer.test.js` — **19 aprovados**, zero falhas. As fixtures usam calibrações fictícias identificadas TEST; não representam reservatórios reais.

A regressão selecionada inclui HC-SR04, MON-HW-1, Water Experience, configurações, navegação, INT-AUT-1/2, AUT-2, protocolo, auth e Fase 2. A execução intermediária passou 310 testes antes dos dois últimos cenários de fragmentação. Não somar execuções repetidas como testes distintos. Resultado da execução final registrado no fechamento abaixo.

As falhas iniciais dos cenários de reconexão mostraram que o relógio do host da fixture estava sendo reiniciado indevidamente; corrigida a fixture para manter host monotônico e reiniciar somente época/ticks remotos. Usadas chegadas em milissegundos inteiros para não fazer o erro de arredondamento de ponto flutuante parecer pacote futuro. Nenhum teste anterior foi afrouxado.

## Ausência de saída e preservação

O receptor importa apenas crypto, o núcleo de teste MON-HW-3 e o modelo puro MON-HW-1. Não recebe objeto de transporte, callback de escrita, porta, Socket, DeviceService ou PumpControl. Sua API apenas recebe texto/estado confiável de fixture e devolve resultados/DTO. Os testes conferem ausência de imports operacionais e métodos write/command/heartbeat, além de ausência de import do receptor pelo runtime.

Regressões usam os servidores efêmeros/memória e harnesses emulados anteriores, sem conexão com Arduino. Nenhum Ollama real foi carregado, serviço em uso reiniciado ou MySQL real modificado. Não houve inspeção visual nova porque nenhuma interface foi alterada. Compilação/emulação das etapas anteriores não comprova funcionamento físico.

## Riscos e próxima aprovação

Pendente: fabricante/variante e ficha exatos dos HC-SR04, placa disponível, dimensões/geometria/capacidade úteis, distâncias de vazio/cheio, orientação/posição e obstáculos. Reservatórios rasos e interferência precisam avaliação real. Nada foi presumido a partir das boias.

Antes de aquisição física: revisar mapa de recursos/ISR e firmware dedicado somente leitura com saídas inibidas, contrato real de identidade/época/tempo, framing/recursos no Uno e associação autenticada do canal. Esse envelope TEST não deve simplesmente ter o source trocado para HARDWARE. Não basta usar SIMULATE=false ou conectar o serviço v1: seus caminhos ativos continuam existindo.

Uma etapa futura supervisionada exige autorização própria, adulto responsável e profissional qualificado, inicialmente sem bombas energizadas. Deve verificar primeiro leitura independente, depois interferência, referências/calibração, perda/reinício e origem na interface. Não há instrução elétrica, upload, abertura serial ou acionamento autorizado nesta entrega.

INT-AUT-3 permanece não iniciada; firmware NÃO VALIDADO fisicamente. Aguardar aprovação.

## Fechamento

Execução final: **312 testes aprovados, zero falhas/cancelados/ignorados**, 62,81 s. Inclui 19 novos e os 293 anteriores selecionados. Não é a suíte integral do projeto. Comando: `node --test --test-reporter=spec --test-concurrency=1 test/reservoir-observer.test.js test/hc-sr04-monitor.test.js test/reservoir-monitoring.test.js test/water-experience.test.js test/settings-ui.test.js test/ui-navigation.test.js test/int-aut2.test.js test/int-aut1-contract.test.js test/automation-presentation.test.js test/aut2-recovery.test.js test/automation-coordinator.test.js test/aut2-controller.test.js test/aut2-parity.test.js test/aut2-contract.test.js test/protocol.test.js test/auth.test.js test/phase2.test.js`.

Ambos os JavaScript novos passaram em node --check. git diff --check sem erro de whitespace, apenas avisos de finais de linha preexistentes. Comparação SHA-256 dos **326 arquivos preexistentes** confirmou zero alterações. Somente os três arquivos listados nesta entrega foram adicionados; permanecem não rastreados, sem staging ou commits. Os sete arquivos rastreados já modificados e os demais arquivos não rastreados anteriores continuam preservados.
