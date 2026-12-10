# MON-HW-7 — Sketch observador completo para Uno

04/12/2026. **Sketch implementado e compilado em computador; Arduino físico NÃO VALIDADO.** Sem abertura de COM, upload, instalação, cargas ou água. Sem commits e sem INT-AUT-3.

## 1. Entrega e revisão

Criado `firmware/monitoring-readonly/monitoring-readonly.ino`, separado do firmware operacional v1. Reutiliza diretamente `firmware/tests/support/HcSr04Monitor.h` da MON-HW-3; não cria outro motor de filtros ou controle. O emissor C++ produz amostras schema TEST 2 aceitas pelo receptor MON-HW-5, verificadas byte a byte em UART virtual.

Revisados os relatórios MON-HW-1 a MON-HW-6, CONTRATO-MON-HW-5, mapa/recursos de sda, núcleo C++/JS, receptor e backend/painel isolados. As premissas físicas continuam pendentes. O software operacional permanece em SIMULAÇÃO; cinco boias, SOIL_WET, AUTO/MANUAL, permissões e nova suspensão global desativada não foram alterados.

## 2. Arquivos criados

| Arquivo | Função |
| --- | --- |
| `firmware/monitoring-readonly/monitoring-readonly.ino` | Aquisição de dois canais por GPIO/PCINT, escalonamento, timeout, TX limitado e sessão de boot. |
| `firmware/monitoring-readonly/ObserverConfig.h` | Mapa obrigatório, identificação, perfil exclusivo TEST e validações constexpr/static_assert. |
| `firmware/monitoring-readonly/ObserverFrame.h` | Serialização schema 2 e checksum, reaproveitando o buffer TX. |
| `firmware/monitoring-readonly/Sha256.h` | SHA-256 incremental com estado limitado, sem dependência externa. |
| `firmware/monitoring-readonly/BootEpoch.h` | Dois registros observadores de época, sem política de automação. |
| `firmware/monitoring-readonly/README.md` | Compilação em computador, limites e configurações pendentes. |
| `firmware/tests/observer_aux_tests.cpp` | Harness C++ puro de boot/falhas e vetores SHA. |
| `scripts/check-observer-sketch.js` | Compila sketch e casos negativos, emula CPU/GPIO/UART/EEPROM e compara com Node. |
| `test/observer-sketch.test.js` | Dois testes automatizados com as verificações integradas e de isolamento. |
| Este relatório | Resultados, limites e critérios de aprovação. |

Nenhum arquivo preexistente foi modificado. Não houve alteração de backend, frontend, .env, dependências ou contratos operacionais.

## 3. Funcionamento do sketch

- TRIG é produzido por máquina de estados, sem pulseIn/delay de aquisição. ECHO é capturado por mudança de pino, com fila fixa de oito posições e cópia atômica limitada. As ISRs não aplicam filtros nem escrevem saídas operacionais.
- Um único canal fica em aquisição. Poço e Caixa alternam; intervalo mínimo de 100 ms entre partidas totais e silêncio de pelo menos 70 ms após a janela, conforme núcleo existente. Não há emissões ultrassônicas intencionalmente simultâneas.
- Janela de eco com timeout de 30 ms, subida explicitamente temporizada e pulso registrado em microssegundos. Ausência de pulso completo, ordem inadequada, overflow ou timing não utilizável deixam o eco indisponível; não se fabricam distâncias.
- Núcleo C++ anterior mantém faixa, mediana, dispersão, aquecimento e vencimento independentes. Distância nominal calculada em mm. Porcentagem e litros continuam exclusivamente no backend/calibração MON-HW-1.
- A serialização ocorre entre aquisições, com buffer fixo de 512 bytes; transmissão por blocos de até 16 bytes conforme espaço disponível, sem flush bloqueante ou fila ilimitada. Uma aquisição nova só começa após a linha anterior ser entregue ao buffer UART.
- Não há String, malloc, parser de comandos, Control/PumpControl, relés, boias, modos de irrigação, agenda, ACK de atuação ou heartbeat operacional. Depois de Serial.begin, RX e sua interrupção são desabilitados: somente TX.
- Em falha de época/contador/clock/formatação, não continua anunciando leitura válida. O encerramento lógico só pode baixar o TRIG ativo, nunca configura saídas de relés.

Não se assume que falta de comandos de relé proteja uma montagem conectada. Bootloader, reset, polaridades e estado elétrico anterior não foram ensaiados. A variante observadora não executa simultaneamente com sda na mesma CPU nem deve compartilhar a porta com DeviceService.

## 4. Pinagem explícita e compilação

Sem perfil TEST, `ObserverConfig.h` exige quatro sinais e três IDs. Não há pinagem física padrão. Colisões, UART/boias/relés/buzzer/DHT/solo reservados, IDs inválidos/iguais e alvo fora de ATmega328P/16 MHz são recusados em compilação.

Perfil usado **somente no computador**:

| Canal | TRIG virtual | ECHO virtual | ID TEST |
| --- | --- | --- | --- |
| Poço | 17/A3 | 18/A4 | P_TEST |
| Caixa | 16/A2 | 15/A1 | C_TEST |

Isso não aprova A3/A4 na montagem. Nenhuma constante do firmware operacional foi alterada. No sketch v1 continuam boias D2/D3/D8/D9/D10, relés D7/D5/D4, buzzer D6, DHT D11, solo A0, TRIG/ECHO legado A2/A1 e Serial D0/D1. A disponibilidade física dos pinos restantes continua sem confirmação.

Comando reproduzível, na raiz do projeto, sem placa:

```powershell
node --test --test-reporter=spec test/observer-sketch.test.js
```

O runner invoca somente compile para `arduino:avr:uno` e ferramentas AVR de inspeção. O núcleo original é copiado para o caminho relativo esperado dentro do build temporário, sem duplicação no repositório. Não há comando de upload ou argumento de porta. O runner remove seus próprios diretórios temporários ao terminar.

Dependências já disponíveis: Arduino CLI/Arduino AVR Boards 1.8.7, toolchain AVR e biblioteca EEPROM fornecida pelo core. Nenhuma biblioteca HC-SR04/DHT/ArduinoJson ou programa novo foi instalado. avr8js executa a CPU e periféricos falsos. A compilação padrão sem mapa é deliberadamente recusada: o resultado compilável entregue usa configuração explícita de teste, não um artefato autorizado para a maquete.

## 5. Telemetria e compatibilidade MON-HW-5

As amostras preservam exatamente `HYDRA_MON_TEST`, version=2, source=TEST, deviceId, session, boot, sequence, sensorId, channel, startedUs, pulseUs, riseDelayUs e checksum SHA-256. Sem campos novos no schema fechado.

Pulsos completos podem estar fora da faixa e continuam transmitidos como dados brutos, para o mesmo núcleo do receptor reconhecer OUT_OF_RANGE/UNSTABLE. Timeout envia pulseUs/riseDelayUs null. As distâncias filtradas são calculadas pelo núcleo C++ e pelo mesmo modelo no backend; os testes do sketch têm observabilidade em memória para a distância/qualidade do núcleo. Não foram adicionadas porcentagens ou litros presumidos ao firmware.

SHA-256 cobre o array canônico já definido na MON-HW-5, com decimal de microssegundos estendidos sem usar printf de 64 bits. Não é autenticação física. As mensagens são recusadas pelo decoder de comandos v1 nos testes. Não há ACK nem aplicação de política: observar não é comandar.

O anúncio inicial acrescentado é de família **informativa separada**, `HYDRA_MON_INFO`, version=1, type=boot, source=TEST, build=MON-HW-7, deviceId, boot, session, sensors, rawUnit=us, distanceUnit=mm. Ele não tem checksum próprio e não é prova de identidade ou amostra válida. O receptor de amostras MON-HW-5 o recusa como leitura; o harness o trata separadamente, injeta sua âncora de tempo confiável e então valida as amostras. Não foi criado anúncio de atuação ou negociação AUT-2.

O proprietário USB físico, verificação de anúncio/build/época e limite real de idade permanecem pendentes. Não se deve aceitar a declaração do anúncio como identidade autenticada nem copiar a âncora exata da simulação para produção. Source permanece TEST; esta entrega não libera HARDWARE no receptor ou painel e não transforma valores capturados futuramente em físicos apenas mudando um rótulo.

## 6. Sessão e EEPROM

Antes de configurar aquisição, o sketch verifica e avança a época. Sessão tem formato T + oito hex da época; seq reinicia em zero na sessão nova, sem wrap. A inicialização TEST com NVM virtual apagada cria duas cópias válidas e anuncia boot=2; o reset preservando essa NVM anuncia boot=3.

`BootEpoch.h` reserva **32 bytes, EEPROM 0–31**, em dois registros de 16 bytes: magic MO, schema, época, complemento, soma de integridade, reservado e marca final. Atualização invalida a marca do slot antigo, grava e confere antes de anunciar. Uma cópia inválida/incoerente, cópias iguais, contador esgotado ou falha de leitura de volta impedem o início; não se volta automaticamente para uma época mais antiga.

Provisionamento de NVM apagada só está habilitado pelo perfil TEST. Fora dele, fica desabilitado por padrão; não foi criado procedimento físico de inicialização/reparo. A biblioteca EEPROM faz esperas limitadas na inicialização — não é a aquisição não bloqueante. Uso do espaço 0–31 e provisionamento **precisam de revisão e autorização antes de qualquer gravação futura**, incluindo possíveis conflitos com dados de outro firmware.

Não é o journal de política INT-AUT-2 nem altera sua memória/layout. Duas cópias antigas coerentes restauradas juntas podem repetir uma época: **não há antirollback absoluto sem âncora independente**. Corte que deixe cópia inválida exige recuperação autorizada futura; nenhuma formatação automática tenta liberar aquisição. Não se grava a época a cada leitura/heartbeat. Endurance e comportamento EEPROM físicos ainda não foram validados.

## 7. Compilação, memória e testes

Resultado do sketch completo para Uno, perfil TEST:

| Medida | Resultado |
| --- | --- |
| Flash reportada pelo build | **15598 bytes / 32256 (48%)** |
| RAM estática reportada | **1028 bytes / 2048 (50%)** |
| Saldo para stack/locais | **1020 bytes** |
| Maior stack observada na emulação exercitada | **548 bytes** |
| Margem observada entre stack e dados estáticos | **471 bytes** |

São medidas do artefato TEST; não prova de pior caso universal, bootloader, montagem, IDs/pinos de outro build ou estabilidade física. Não há heap alocado pelo sketch. Ampliar buffers ou identificadores exige recompilar e repetir orçamento. A medição de stack é por ponteiro SP ao executar instruções no emulador, não medição elétrica.

Regressão final selecionada: **330 testes aprovados, zero falhas/cancelados/ignorados**, **80,64 s**. Inclui 328 anteriores selecionados e dois novos testes Node; os casos internos abaixo são verificações desses testes, não uma contagem inflada de testes independentes.

- Compilação do sketch inteiro e três builds negativos: mapa ausente, sinais duplicados, TRIG em pino de relé reservado.
- GPIO virtual com dois sensores: 27 amostras em 2,8 s; pulsos independentes, aquecimento/mediana, ausência, timeout por eco longo, valor fora de faixa e oscilações. Distância coerente com o pulso de teste e estado inválido quando apropriado.
- UART virtual: bytes/checksum C++ iguais ao encoder Node, todas as amostras aceitas pelo receptor MON-HW-5 com âncora de fixture; sequências crescentes, alternância, versões e sessão; pacote antigo/corrompido recusado.
- Reset da CPU com EEPROM virtual preservada: dez amostras adicionais em 1 s, nova época/sessão e seq zero. Corrupção da época impede anúncio e aquisição.
- Oito verificações C++ de boot: apagado sem autorização, provisionamento explícito, avanço, corrupção, esgotamento, escrita interrompida, recusa de reparo automático e cópias iguais.
- Seis vetores SHA-256 em CPU AVR, comparados independentemente com crypto do Node: vazio, abc, comprimentos 55/56/64 e mil caracteres.
- Ausência de DDR de relé/DHT/buzzer no perfil testado, RX desabilitado, ausência de parser/imports operacionais e rejeição dos frames como comandos v1.
- Regressões anteriores de HC-SR04, MON-HW-1–5, Water Experience/configurações/sidebar, INT-AUT/AUT-2, protocolo, autenticação e Fase 2. A paridade anterior de 156 observações continua exercitada. Não é a suíte integral do repositório.

Comando amplo:

```powershell
node --test --test-reporter=spec --test-concurrency=1 test/observer-sketch.test.js test/observer-backend.test.js test/hc-sr04-monitor.test.js test/reservoir-observer.test.js test/reservoir-monitoring.test.js test/water-experience.test.js test/settings-ui.test.js test/ui-navigation.test.js test/int-aut2.test.js test/int-aut1-contract.test.js test/automation-presentation.test.js test/aut2-recovery.test.js test/automation-coordinator.test.js test/aut2-controller.test.js test/aut2-parity.test.js test/aut2-contract.test.js test/protocol.test.js test/auth.test.js test/phase2.test.js
```

A primeira versão compilou, mas a comparação por bytes revelou corrupção do checksum por pressão/colisão de stack. Corrigido reutilizando TX como material canônico em vez de manter outro buffer local. Só a versão corrigida passou na validação C++/Node e nas medições acima. Uma falha inicial de busca do header compartilhado também foi corrigida no staging temporário do runner; não foi copiado ou alterado o núcleo original no repositório.

## 8. Checklist antes de qualquer gravação futura

- [x] Sketch observador separado completo, compilação Uno TEST e compatibilidade de amostras verificados em computador.
- [x] Nenhum caminho de comando/automação/relé adicionado; v1 e contratos INT-AUT preservados.
- [ ] Confirmar placa/ponte USB, fabricante/variante dos sensores e ficha correspondente.
- [ ] Conferir conexões existentes e aprovar os quatro sinais reais, recursos PCINT e comportamento de boot/reset com responsável técnico. O perfil TEST não é mapa aprovado.
- [ ] Aprovar reserva EEPROM, identidade/provisionamento/recuperação e estratégia confiável de época e idade real.
- [ ] Validar proprietário USB exclusivamente observador, separação de mensagens informativas/amostras e build identificado. Abrir uma porta pode reiniciar a placa; não tratar como operação neutra nem reutilizar DeviceService v1.
- [ ] Por reservatório, informar geometria/dimensões, capacidade útil, orientação/posição, distâncias vazio/cheio e faixa mínima útil. Curva altura-volume se irregular. Recipiente raso incompatível não recebe 100% artificial.
- [ ] Nova autorização explícita, com adulto responsável/profissional qualificado e isolamento físico das cargas revisado, inicialmente sem alimentação de bombas/relés de potência. Nenhum procedimento de energização/upload está autorizado ou fornecido aqui.
- [ ] Validar GPIO/tempo, estabilidade sobre superfície, interferência, perdas/reconexões e calibração fisicamente; emulação não substitui essas evidências.

Limites adicionais: fila de eco é limitada e falha de captura vira indisponibilidade, sem inventar qual componente falhou. A extensão de micros pressupõe observação contínua; uma pausa não observada de volta inteira não tem prova externa de continuidade. O watchdog herdado é desarmado na inicialização deste sketch independente; ele não altera o watchdog do firmware operacional. Travamento do observador deve resultar em vencimento no receptor, não em leituras eternamente válidas.

## 9. Git e artefatos

Somente arquivos novos desta MON-HW-7, sem staging/commits. O manifesto de arquivos preexistentes será conferido no fechamento; firmware operacional, protocolos, backend/painel, permissões, .env, MySQL e Ollama não foram modificados. Testes HTTP anteriores usam memória e diretórios próprios, não banco real ou hardware.

O runner limpa seus builds temporários. Uma pasta da compilação exploratória inicial, `%TEMP%/hydra-mon7-build`, ficou preservada porque a revisão automática rejeitou sua remoção com “blocked by policy”. Ela pode conter um artefato intermediário anterior à correção: **não utilizar para gravação**. Não se tentou contornar o bloqueio. Isso não afetou os builds temporários e testes finais corrigidos.

MON-HW-7 concluída exclusivamente em software. Firmware/placa/sensores permanecem **NÃO VALIDADOS fisicamente**. Aguardar aprovação; não avançar para upload, COM física, cargas ou INT-AUT-3.

Fechamento: **337 arquivos preexistentes idênticos por SHA-256, zero alterados/ausentes; dez arquivos novos**, todos sem staging/commit. git diff --check sem erros de whitespace; avisos LF/CRLF somente dos arquivos preexistentes. JavaScript do runner/teste passou na verificação de sintaxe. Após reforçar as asserções de GPIO reservado, qualidade UNSTABLE, distâncias do núcleo C++ e recusa por sessão/integridade, os dois testes MON-HW-7 foram repetidos e passaram em **16,16 s**, mantendo os tamanhos e a margem de stack reportados. Não somar essa repetição aos 330 testes distintos da regressão.
