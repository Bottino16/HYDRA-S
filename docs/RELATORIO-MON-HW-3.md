# MON-HW-3 — Preparação isolada dos HC-SR04

Data: 04/12/2026. Estado: software isolado testado; aquisição física NÃO VALIDADA. Sem commits.

## Escopo e preservação

Foram consultados os relatórios MON-HW-1/MON-HW-2, os componentes de monitoramento existentes, o firmware Uno e os contratos INT-AUT. A identificação visual confirma apenas a família HC-SR04 ou compatível; fabricante e variante continuam pendentes.

Não foram abertos dispositivos seriais, enviados comandos, gravadas placas ou acionadas cargas. Nenhum arquivo preexistente foi alterado nesta etapa. Os componentes novos não são importados pelo servidor, painel ou sketch operacional. AUTO/MANUAL, cinco boias, SOIL_WET e protocolo v1 permanecem como estavam. INT-AUT-3 não foi iniciada.

## Arquivos novos

- `test/support/hc-sr04-monitor.js`: núcleo JavaScript de aquisição virtual e adaptador para os cálculos MON-HW-1.
- `firmware/tests/support/HcSr04Monitor.h`: núcleo C++11 equivalente, sem Arduino.h, GPIO, interrupções ou serial.
- `firmware/tests/hc_sr04_tests.cpp`: harness AVR em memória.
- `scripts/check-hc-sr04.js`: compilação e comparação C++/JavaScript por emulação AVR; temporários removidos ao terminar.
- `test/hc-sr04-monitor.test.js`: 20 testes determinísticos.
- Este relatório.

## Driver isolado

São dois canais lógicos independentes, destinados a Poço e Caixa, sem atribuição de pinos. `arm()` fornece um descritor de intenção de trigger de 10 µs; não produz um pulso elétrico. `edge()` recebe bordas simuladas correlacionadas pelo canal e ticket. A captura elétrica, o temporizador do pulso e o transporte continuam por implementar após aprovação.

Existe uma única janela ativa, alternância entre canais e intervalo de silêncio de 70 ms após conclusão ou falha. O timeout é 30 ms. Cada canal exige três amostras recentes; a mediana mantém o instante e a largura do pulso da amostra correspondente. Uma dispersão superior a 10 mm invalida a janela afetada. As amostras vencem em 1 s. Esses parâmetros são escolhas experimentais de software, não calibrações dos reservatórios nem garantias contra interferência acústica.

Estados explícitos: NO_READING, WARMING, OK, TIMEOUT, OUT_OF_RANGE, UNSTABLE, STALE, EDGE_ORDER e CLOCK_UNCERTAIN. Distâncias inválidas ou não prontas são nulas, nunca substituídas por zero ou valor plausível. Bordas de outro canal ou ticket antigo são ignoradas. Falhas e ruído limpam apenas o canal afetado; uma incerteza de relógio invalida ambos.

O relógio é um contador de microssegundos de 32 bits, com aritmética modular e detecção conservadora de regressão/intervalo ambíguo. Seu meio alcance é aproximadamente 35,8 minutos, diferente do relógio em milissegundos dos contratos anteriores. O proprietário futuro deve garantir observação contínua e identificar reinício/época; o contador bruto não detecta voltas completas não observadas. Não é convertido diretamente em horário civil. Esgotamento dos contadores impede novas aquisições em vez de reutilizar identificadores.

## Referência e limitações físicas

Fonte primária consultada: [ficha HC-SR04 da ElecFreaks, hospedada pela SparkFun](https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf).

A referência informa faixa nominal de 2–400 cm, trigger mínimo de 10 µs e recomenda ciclo superior a 60 ms. O cálculo usa a velocidade nominal de 340 m/s. Esses dados precisam ser conferidos para a variante real; a precisão anunciada não constitui validação sobre água no HYDRA-S.

Reservatórios rasos podem deixar a superfície fora da distância mínima quando cheios. Nesse caso não se deve forçar 100% ou aceitar uma calibração incompatível. Posição, geometria, paredes, obstáculos, inclinação, ondulação, ambiente e condições da superfície precisam de ensaio. Não há comprovação de impermeabilidade ou adequação à condensação para os módulos apresentados. Uma interferência que produza uma distância plausível pode escapar do filtro; alternância e mediana não provam sua ausência. Arredondamento em milímetros não significa precisão de um milímetro.

## Calibração, porcentagem e litros

`estimatedLevel()` reutiliza `convertDistance` e `calibrationState` da MON-HW-1. Mantém distância vazia/cheia, capacidade útil e conversão geométrica existentes, incluindo pontos de volume para recipiente irregular. Não cria dimensões, capacidades ou configurações reais. Calibrações fora da faixa nominal do sensor são recusadas; sem capacidade válida não há litros. Timeout permanece timeout mesmo com calibração inadequada.

O adaptador atual identifica seus resultados como SIMULATION e estimativa: recebe somente fixtures. Não autoriza declarar uma origem física. A identificação futura do dispositivo, época, horário de recepção e proveniência deverá ser validada por um transporte observador separado.

A apresentação existente da MON-HW-1 não foi modificada: Rio ilustrativo em 50%, identificado como simulado, e preferência de exibição em porcentagem/litros preservados. Nada deste driver atualiza a Water Experience operacional.

## Arduino Uno: recursos e conflitos

O núcleo compilou para ATmega328P. O objeto mediu 139 bytes; o harness completo ocupou 9.862 bytes de binário. Isso não mede SRAM total, pilha, interrupções, bootloader ou o tamanho do firmware operacional integrado. Não comprova temporização elétrica.

Inventário do código atual, somente para auditoria, sem proposta de ligação:

| Recurso | Uso encontrado |
| --- | --- |
| A0 | Sensor de solo |
| D2, D3, D8, D9, D10 | Cinco boias |
| D7, D5, D4 | Relés operacionais ativos em LOW |
| D6 | Buzzer |
| D11 | DHT |
| A2 / A1 | TRIG / ECHO do ultrassônico existente |
| D0 / D1 | Comunicação serial do Uno |
| D12 / D13 | Comentados como livres; disponibilidade física não confirmada |

Há handlers PCINT0 para DHT e PCINT1 para ECHO existente. Um segundo sensor exige revisão da distribuição de interrupções, captura, latência e compartilhamento dos handlers; não se deve simplesmente adicionar outra ISR com o mesmo vetor. Também há ADC, micros/millis, watchdog e buffers seriais a considerar. Nenhum novo pino foi escolhido.

O filtro ultrassônico operacional atual contém limites antigos da Caixa; não foi reaproveitado como filtro genérico dos dois reservatórios. O novo núcleo não inclui Config.h/Control.h e não alcança relés. As boias permanecem proteções independentes. Distância, porcentagem e litros novos não entram em decisões de acionamento.

## Telemetria observadora planejada

Fluxo futuro: captura por canal → validação de pulso/faixa/ruído → registro observador com identidade, sequência, época, qualidade e atualização → backend passivo → calibração MON-HW-1 → interface com origem explícita e unidade escolhida.

O v1 ativo não foi ampliado para enviar duas distâncias brutas independentes. Nenhum novo codec ou receptor serial foi implementado aqui. A especificação do transporte observador precisa de aprovação separada, preservando os contratos INT-AUT. Não utilizar o DeviceService operacional como receptor passivo: ele possui caminhos de heartbeat/configuração/comandos. Também não basta desativar SIMULATE: o sketch atual executa controle de bombas e o comportamento de perda de heartbeat existente. Uma variante física somente leitura exigirá revisão própria antes de qualquer conexão.

## Testes executados

1. `node --test --test-reporter=spec test/hc-sr04-monitor.test.js`: 20 aprovados. Após o último ajuste, repetido com reporter dot: 20 aprovados, código de saída zero.
2. `node scripts/check-hc-sr04.js`: 156 observações em sete grupos, comparação C++/JavaScript aprovada em AVR emulado. Sem hardware.
3. Regressão selecionada, execução sequencial: 293 aprovados, zero falhas/cancelamentos/ignorados; aproximadamente 59,6 s. Incluiu os testes novos, MON-HW-1, Water Experience, configurações, navegação, INT-AUT-1/2, AUT-2, protocolo, autenticação e Fase 2. Não representa toda a suíte do repositório.
4. Verificações sintáticas JavaScript e verificação de whitespace do diff. Avisos de finais de linha preexistentes não foram normalizados.

Cobertura nova: independência dos canais; aquecimento; mediana; silêncio global; bordas antigas/estranhas; timeout sem subida/descida; ordem inválida; limites antes do arredondamento; ruído e recuperação; vencimento; wrap e ambiguidade de relógio; parâmetros inválidos; esgotamento de contadores; calibrações independentes; ausência de capacidade; reservatório raso; volume irregular e paridade AVR.

Não houve teste físico, medição real de água, teste de interferência acústica, verificação de GPIO/ISR ou nova validação visual do navegador. Interface e configurações foram verificadas por regressão automatizada; nenhum layout foi alterado.

## Informações ainda necessárias

Para cada sensor/reservatório: fabricante e variante exatos, ficha correspondente, dimensões internas e geometria, capacidade útil em litros, referências de vazio e cheio em relação ao sensor, localização e orientação pretendidas, espaço disponível na condição cheia, obstáculos/tampa e posição das boias. Para geometria irregular, pontos confiáveis de altura e volume. As referências de calibração devem ser verificadas; os números dos testes são exclusivamente fictícios.

## Próxima etapa proposta — depende de aprovação

1. Confirmar variantes e medidas, avaliando primeiro a viabilidade em recipientes rasos.
2. Especificar a captura de dois canais e revisar recursos/pinos em variante isolada somente leitura; ampliar testes de temporização e orçamento de memória, sem alterar o sketch ativo.
3. Aprovar contrato observador e testar transporte virtual, identidade, reinício, corrupção, vencimento, calibração e origem na interface, sem caminho de comandos.
4. Somente com autorização específica, realizar validação física supervisionada por adulto responsável e profissional qualificado, inicialmente sem bombas energizadas. A preparação elétrica e a eventual gravação/conexão ficam para essa etapa. Observar um canal e depois os dois, comparando referências conhecidas, ausência de leitura, oscilação e interferência. Interromper o ensaio perante condição elétrica insegura ou comportamento inesperado; leituras ruins não autorizam acionamentos.
5. Validar origem física explícita, distinção do Rio simulado e unidades; continuar sem liberação operacional de bombas por ultrassônico.

Não há autorização para integração física ou ativação operacional nesta entrega. Firmware continua NÃO VALIDADO fisicamente.
