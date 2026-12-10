# MON-HW-6 — Prontidão para validação supervisionada do Uno

04/12/2026. **Auditoria concluída; ensaio físico ainda não liberado.** Somente este relatório foi criado. Sem mudança de código, pinagem, protocolo, configuração ou permissões; sem commits, abertura serial, upload ou acionamento físico.

## 1. Decisão de prontidão

A base de processamento e apresentação está preparada para testes virtuais. **Não existe ainda um firmware observador completo para compilar/gravar.** Existem a proposta MON-HW-5 e o núcleo C++ isolado de dois sensores. Faltam captura GPIO/ISR, emissor C++ compatível, identificação de build/época, tempo físico confiável e transporte USB observador. Não basta conectar o Uno ou definir SIMULATE=false.

Revisados os relatórios MON-HW-1 a MON-HW-5, CONTRATO-MON-HW-5, Config/Control/Sensors/Protocol e sda.ino; núcleo C++/JS HC-SR04, receptor, backend/rota isolados e apresentação/configuração de reservatórios. Também inspecionados scripts de build/teste e fontes do core AVR instalado.

## 2. Pinos e dispositivos esperados pelo firmware atual

Fonte: `firmware/sda/Config.h`, `setup()`, handlers e loop de `sda.ino`. Este mapa descreve o código, **não confirma a montagem** e não propõe novas ligações.

| Pino Uno | Uso esperado pelo código |
| --- | --- |
| D0 / D1 | UART RX/TX utilizada por Serial, inclusive interface USB |
| D2 | Boia do Rio/presença |
| D3 | Boia mínima do Poço |
| D4 | Relé B03 — irrigação |
| D5 | Relé B02 — transferência |
| D6 | Buzzer |
| D7 | Relé B01 — captação |
| D8 | Boia máxima do Poço |
| D9 | Boia mínima da Caixa |
| D10 | Boia máxima da Caixa |
| D11 | DHT, captura por PCINT0/PB3 |
| D12 | Sem atribuição no sketch; disponibilidade física pendente |
| D13 | Sem atribuição no sketch; LED integrado no Uno R3; disponibilidade física pendente |
| A0 / digital 14 | Solo por ADC0 |
| A1 / digital 15 | ECHO do ultrassônico legado da Caixa; PCINT1/PC1 |
| A2 / digital 16 | TRIG do ultrassônico legado |
| A3 / digital 17 | Sem atribuição no sketch; disponibilidade física pendente |
| A4 / digital 18 | Sem atribuição no sketch; também SDA/TWI no Uno |
| A5 / digital 19 | Sem atribuição no sketch; também SCL/TWI no Uno |

Boias: INPUT_PULLUP, níveis ativos declarados `{0,0,1,0,1}` na ordem Rio/Poço mínima/máxima/Caixa mínima/máxima. Relés: ativo LOW, inativo HIGH. São expectativas do firmware, não polaridades conferidas na montagem. Não mudar fios ou polaridades com base apenas nesta tabela.

O firmware espera cinco boias, três saídas de relé, buzzer, solo capacitivo/analógico, DHT com interpretação local e **um** ultrassônico legado. Não transmite uma distância independente do Poço. Os valores BOX_FULL_MM=30 e BOX_EMPTY_MM=200 são provisórios, não calibração confirmada dos reservatórios novos.

## 3. Recursos do ATmega328P e conflitos

Capacidades nominais do Uno R3: CPU 16 MHz, 32 kB flash, 2 kB SRAM, 1 kB EEPROM; dois timers de 8 bits, um de 16 bits, USART, SPI, TWI, watchdog e interrupções por mudança de pino. O Uno expõe seis entradas ADC. Isso é capacidade da plataforma, não orçamento livre ou validação da placa apresentada. [Ficha oficial](https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf), [pinagem oficial do Uno](https://store.arduino.cc/products/arduino-uno-rev3).

| Recurso | Situação auditada / implicação |
| --- | --- |
| Timer0 | Core Arduino usa overflow para tempo; micros/millis são usados no sketch. Não reaproveitar alterando a base de tempo. |
| Timer1 | Inicializado pelo core; não foi encontrado uso especializado/captura pelo sketch. Isso não aprova reserva nem prova ausência de conflito físico. |
| Timer2 | Inicializado pelo core. tone() no core AVR usa Timer2; BUZZER_ACTIVE=true atualmente escolhe saída digital, mas a alternativa passiva existe. |
| PCINT0 | Handler próprio para DHT em D11. Um ECHO adicional nesse grupo exige composição do mesmo vetor. |
| PCINT1 | Handler próprio para ECHO A1. Outro pino desse grupo exige tratamento independente dentro do handler, sem duplicar ISR. |
| PCINT2 | Sem handler próprio encontrado no sketch; disponibilidade no build/futura montagem precisa revisão. Não foi selecionado. |
| INT0 / INT1 | Associados a D2/D3, já atribuídos às boias. Não são pinos livres para assumir outro sensor. |
| ADC | ADC0 e registradores usados pelo solo; não interferir nas referências/configuração existentes. |
| USART | Uma UART do ATmega328P, utilizada pelo v1. Dois proprietários/baud incompatível na mesma porta não são canais independentes. |
| SPI / TWI | Não usados pelo sketch inspecionado. SPI compartilha D10/D11/D12/D13, já com boia/DHT; TWI compartilha A4/A5. Não concluir que toda interface está livre. |
| Watchdog | Configurado para aproximadamente 2 s no sketch operacional; reset deve ser tratado no projeto observador próprio. |
| SRAM/flash/stack | Orçamento integrado observador ainda não medido. Buffers e checksum/emissor não estão incluídos no tamanho do núcleo. |

Fontes locais de confirmação do core: `wiring.c`, `Tone.cpp`, `HardwareSerial0.cpp` e `variants/standard/pins_arduino.h` do Arduino AVR Boards 1.8.7 instalado. O core inicializa timers; não chamar Timer1/2 de completamente ociosos.

Conflitos principais para dois ultrassônicos: quatro sinais ainda sem mapa aprovado; captura de dois ECHOs independente; vetores PCINT compartilhados; latência das interrupções DHT/UART/tempo; escalonamento para evitar emissão simultânea; volume de telemetria e buffers. A alternância/mediana em software não prova ausência de interferência acústica ou estabilidade sobre água.

## 4. Bibliotecas, dependências e protocolo

- Sketch atual: Arduino core/HardwareSerial/GPIO/millis/micros, avr-libc (`avr/interrupt.h`, `avr/wdt.h`, `avr/pgmspace.h`, `util/atomic.h`, tipos/stdio/string), headers locais Config/Control/Sensors/Protocol. Não há include de biblioteca externa HC-SR04, DHT ou ArduinoJson no sketch auditado. Não é necessário instalar uma biblioteca presumida nesta etapa.
- Núcleo observador C++: C++11 e stdint; não inclui Arduino.h, Control, GPIO, Serial ou parser operacional.
- Build esperado: Arduino AVR Boards + avr-g++; pacote local AVR Boards **1.8.7**, toolchain local **7.3.0-atmel3.6.1-arduino7**, verificados por diretórios instalados. Não foram reinstalados.
- Testes em computador: Node >=20.19 conforme package.json; avr8js, node:test, JSDOM e Supertest; Express e os componentes existentes. O receptor usa crypto do Node. serialport existe no projeto operacional, mas não é importado pela composição observadora.

O v1 ativo continua a 9600, RX=192/TX=360 no firmware e MAX_LINE=512 no Node. Publica solo/bruto, temperatura/umidade do ar, Caixa percentual legado, boias, bombas, modo e alertas. Não publica dois pulsos/distâncias, identificação dos sensores, anúncio de build observador ou época apropriada de aquisição. Campos rio/poco opcionais no Node não provam leitura física correspondente no Arduino.

**Não é preciso alterar o protocolo operacional v1 para um canal observador separado.** É necessário implementar o contrato físico do monitoramento, seu emissor C++ e receptor de origem física, preservando v1. Misturar as duas funções na mesma UART/sketch seria outra etapa explicitamente aprovada, não esta MON-HW-6 nem INT-AUT-3.

Schema observador TEST 2 já recebe canal, sensorId, sessão/boot/seq, startedUs, riseDelayUs, pulseUs e SHA-256. O encoder existe no Node, não no Uno. Anúncio físico/identidade, fonte confiável, sincronização/idade real e proprietário USB ainda faltam. Checksum detecta corrupção, não autentica Arduino. Não promover um pacote TEST apenas trocando sua string para HARDWARE.

Com 512 bytes/frame a dez frames/s, seriam 5120 bytes/s antes da sobrecarga UART: não cabe no perfil operacional 9600/8N1. O candidato dedicado 115200/8N1 da MON-HW-5 ainda exige medição de recursos/carga e aprovação; nenhuma velocidade foi alterada.

## 5. Estado do firmware observador e da compilação

| Requisito | Estado verificável |
| --- | --- |
| Canais Poço/Caixa separados | Existem no núcleo C++ e no contrato; associação física não confirmada. |
| Distância/filtro/timeout | Núcleo interpreta pulsos fornecidos por software; ainda não captura ECHO real. |
| Interferência | Escalonamento virtual e silêncio de 70 ms após janela; efeito acústico não validado. |
| Telemetria identificável | Encoder/receptor Node TEST implementados; emissor C++/anúncio físico ausentes. |
| Não aceitar atuação | Núcleo não tem parser; proposta exige exclusão do controle. Não existe executável observador completo para demonstrar a propriedade no build integrado/boot. |
| Não controlar relés | Núcleo não tem I/O; hardware/bootloader/montagem não verificados. Sketch v1 atual controla relés e não é substituto. |
| Compilar observador completo | **Não executado: sketch completo inexistente**, não falha do compilador. |

Recompilado somente o harness existente `firmware/tests/hc_sr04_tests.cpp`, para ATmega328P/C++11: **156 observações equivalentes C++/JS, sete grupos, physicalHardware=false**. Objeto do núcleo: **139 bytes**; binário completo do harness: **9862 bytes**. Não são medições de SRAM total, stack ou flash do futuro firmware observador. Não houve upload, mapa de pinos de teste novo ou fixação arbitrária de conexões.

`scripts/check-sketch.js` é um ensaio do sketch operacional com UART/GPIO virtuais e comandos virtuais; não compila um firmware observador. Não foi usado para declarar prontidão de leitura física nesta etapa.

## 6. Checklist curto

**CONFIRMADO — código/documentação, sem equivalência física**

- [x] Mapa e expectativas do firmware atual inventariados; Uno/ATmega328P é o alvo do build.
- [x] Contrato, processamento e cálculos individuais existem; firmware observador completo ainda não existe.
- [x] Canal virtual não envia comandos; v1, cinco boias, SOIL_WET, AUTO/MANUAL e permissões preservados.
- [x] Rio continua ilustrativo em 50%; %/L por reservatório continuam preferências independentes. INT-AUT-3 e nova suspensão global não ativadas.

**PENDENTE DO USUÁRIO — informações físicas**

- [ ] Modelo/revisão da placa, ponte USB e registro do firmware atualmente presente, se conhecido sem nova conexão.
- [ ] Modelo/fabricante/variante/ficha dos dois sensores; identificar qual será Poço e qual Caixa.
- [ ] Registro das conexões existentes de sensores, cinco boias e saídas; conferir diferenças em relação ao mapa acima com responsável técnico.
- [ ] Por reservatório: geometria/dimensões internas, capacidade útil em litros, orientação/posição, obstáculos, distâncias de vazio/cheio e faixa mínima útil confirmada. Curva altura-volume se irregular.

Não inventar medidas ausentes nem confirmar calibração só por preencher o formulário. Se a superfície em cheio ficar na zona não mensurável, registrar incompatibilidade; não limitar artificialmente a 100%.

**PENDENTE DE VALIDAÇÃO — software integrado e depois hardware**

- [ ] Aprovar mapa e implementar/compilar captura/emissão observadora sem controle, com memória/latência e bytes Node/C++ verificados.
- [ ] Validar anúncio/build, época/reinício, identidade/proveniência e limite real de idade; concluir transporte USB opt-in e revisão de reset.
- [ ] Após autorização específica, verificar placa/porta, mensagens, dois sensores, estabilidade/interferência, perdas/reconexões e calibração em ensaio supervisionado.
- [ ] Só então aprovar origem física no backend/painel; nenhuma leitura de distância autoriza bomba.

Os testes em emulação são evidência separada na seção 8, não itens de funcionamento físico confirmados.

## 7. Critérios observáveis da futura validação

**Condições para iniciar:** informações físicas fornecidas, mapa aprovado, build observador identificado e compilado sem caminhos de atuação, compatibilidade de bytes comprovada, revisão USB/reset/tempo concluída e nova autorização explícita. Adulto responsável e profissional qualificado devem supervisionar; bombas e relés de potência inicialmente sem alimentação conforme revisão técnica. Esta auditoria não autoriza conexão, gravação ou alteração elétrica.

| O que comprovar futuramente | Evidência a registrar / condição de aprovação |
| --- | --- |
| Reconhecimento da placa | Identificação observada no computador e correspondência com placa/ponte conferidas; uma COM reconhecida não prova firmware correto. |
| Identificação do firmware | Anúncio do build observador, versão, dispositivo, sessão/boot e canais correspondentes ao artefato autorizado. Boot v1 ou mensagem desconhecida é incompatível, não sucesso por silêncio. |
| Somente monitoramento | Registro do tráfego recebido e ausência de bytes operacionais enviados pelo receptor; revisão do binário sem parser/rotina de relés. Não inferir ausência física de acionamento apenas de pumps=false no painel. |
| Independência dos sensores | Observar cada canal em referência conhecida, isoladamente e depois juntos, preservando associação Poço/Caixa; falha de um não preenche o outro. |
| Valores/erros explícitos | Amostra dentro da faixa/idade com tolerância definida pela ficha/calibração; ausência/timeout/instabilidade/vencimento aparece sem dados, nunca zero fabricado. Não foi inventada tolerância física universal. |
| Reset/reconexão | Sessão nova, filtros antigos descartados, nenhuma leitura anterior reaparece como atual; nenhum fallback silencioso para simulação. |
| Compatibilidade MON-HW-5 | Fixtures de bytes idênticas ao emissor; versão/origem/integridade aceitas no canal aprovado; inválidos/repetidos/vencidos rejeitados. Hoje HARDWARE continua recusado. |
| Ausência de atuação | Revisão técnica confirma isolamento das cargas e observação supervisionada sem efeito operacional. Qualquer efeito inesperado interrompe o ensaio; parada de software não certifica isolamento elétrico. |
| Painel | Rio 50% SIMULADO; Poço/Caixa com origem correta; percentual só calibrado; litros sempre estimativa e só com parâmetros; estado de bombas/boias não convertido em físico por essas leituras. |

A documentação oficial descreve [reset automático por DTR no Uno](https://store.arduino.cc/products/arduino-uno-rev3). Portanto, abrir uma porta pode ter efeitos; não se fornece instrução para desabilitar reset ou contornar a revisão de segurança. Não realizar ensaio se identidade/build/origem/idade estiverem incertos.

**Menor próximo passo:** receber identificação/conexões/medidas e autorizar a implementação do sketch observador completo, reutilizando o núcleo existente e validando captura/emissor em computador. Depois, aprovar separadamente a comunicação física supervisionada. Não são necessárias novas camadas de modelo para isso.

## 8. Testes desta auditoria

```powershell
node --test --test-reporter=spec --test-concurrency=1 test/hc-sr04-monitor.test.js test/reservoir-observer.test.js test/observer-backend.test.js test/reservoir-monitoring.test.js test/int-aut1-contract.test.js test/int-aut2.test.js test/protocol.test.js
node scripts/check-hc-sr04.js
```

**163 testes existentes aprovados**, zero falhas/cancelados/ignorados, **15,57 s**. Cobrem driver, frames, backend/UI isolados, auth/permissões exercitadas pelos testes de monitoramento, cálculos/calibração, contratos INT-AUT, persistência/relógios em memória e v1/simulador. Não é a suíte integral nem uma repetição integral dos 328 da MON-HW-5.

Runner de compilação/paridade: 156 observações aprovadas; os mesmos vetores foram repetidos para registrar os tamanhos, não são testes novos adicionais. Testes C++/JS da INT-AUT continuam em CPU/memória falsas. Sem instalação de programas, portas virtuais de sistema ou hardware. Servidores HTTP efêmeros usam memória e diretórios temporários próprios; MySQL real e Ollama não foram utilizados.

## 9. Arquivos e Git

Único arquivo criado: `docs/RELATORIO-MON-HW-6.md`. Nenhuma implementação, teste, contrato anterior ou configuração foi alterado. Comparação SHA-256 dos arquivos preexistentes registrada no fechamento. Nenhum commit, staging, reset, publicação, upload, abertura serial ou encerramento de serviço em uso.

As modificações rastreadas e os arquivos não rastreados anteriores pertencem às etapas anteriores e foram preservados. Firmware operacional permanece NÃO VALIDADO fisicamente. Aguardar aprovação antes de implementar ou realizar a próxima etapa.

Fechamento: **336 arquivos preexistentes idênticos por SHA-256, zero alterados/ausentes; somente este relatório acrescentado**, não rastreado. git diff --check sem erros de whitespace, apenas avisos preexistentes LF/CRLF. Nenhum commit ou staging.
