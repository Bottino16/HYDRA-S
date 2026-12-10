# MON-HW-2 — Auditoria de prontidão para aquisição real

Data: 04/12/2026. **Somente auditoria, planejamento e regressões isoladas.** Nenhuma aquisição nova implementada. SIMULAÇÃO para desenvolvimento; firmware NÃO VALIDADO fisicamente. Sem commits. INT-AUT-3 não iniciada.

## 1. Diagnóstico de prontidão

**A base de cálculo/apresentação existe; o caminho físico de aquisição ainda não existe.** Não basta conectar a placa ou mudar SIMULATE para receber duas distâncias de forma exclusivamente observadora.

Foram lidos RELATORIO-MON-HW-1, seus módulos e testes, firmware/sda (Config, Control, Sensors, Protocol e sketch), protocolo/link/transporte v1, DeviceService, apresentação da cena/configurações, armazenamento de leituras e contratos/documentação INT-AUT-1/2.

| Camada | Implementado e inspecionado | Lacuna para aquisição física |
| --- | --- | --- |
| Conversão | `convertDistance`, `volumeAt`, calibração independente, geometria constante/por pontos, null e faixa | Modelo/medidas reais, estabilidade e calibração física. |
| Adaptador isolado | `IsolatedDistanceMonitor`: IDs, modelo, fonte, sessão, seq, idade e validade; objetos em memória | Driver, parser de frames, identidade/época de dispositivo, timestamps de aquisição normalizados. |
| Persistência complementar | Configuração privada, revisão, leitura/escrita MASTER e CSRF | Aplicar revisão de calibração a cada amostra física e invalidar contexto antigo; não é journal de segurança AUT-2. |
| Backend ativo | `ReservoirMonitoring.snapshot()` usa percentuais do simulador | Só admite `state.simulate===true`; físico retorna PHYSICAL_ADAPTER_PENDING. Não recebe distâncias. |
| Water Experience | %/L por reservatório/conta/navegador; Rio ilustrativo; estados vazios | `apply()` exige `current.simulate===true`, percentuais e conexão do estado operacional. Não renderiza fonte física nova. |
| Firmware ativo | Um canal legado de ultrassônico para Caixa, boias/solo/DHT e operação das bombas | Não tem dois canais independentes de distância nem firmware exclusivamente observador. |
| Serial ativo | v1, framing/checksum, fila/ACK, reconexão | Transportes/serviços ativos também escrevem; não oferecem composição de aquisição passiva. |

Funções existentes devem ser reutilizadas onde forem compatíveis. A presença de uma classe e testes com `source:'HARDWARE'` não demonstra sensor conectado ou firmware correspondente.

## 2. Placa e recursos confirmados pelo repositório

Alvo do build: **Arduino UNO / ATmega328P**, FQBN `arduino:avr:uno`; harness usa temporização de 16 MHz. Isso identifica o alvo do código, não a placa física instalada. O sketch tem registradores AVR, interrupções PCINT e static_assert de mapeamento específico. Não presumir compatibilidade com outro modelo de Arduino.

Recursos já utilizados: UART/Serial, millis/micros, interrupções para DHT e um ECHO, ADC do solo, watchdog, debounce das cinco boias, três saídas de relé e buzzer. Os mapeamentos existentes estão em Config.h, mas **nenhum pino novo é proposto nesta auditoria**. Comentário de pino livre não comprova compatibilidade com sensor/interface futura.

Organização:

- Config.h: limites, mapeamentos e calibrações provisórias.
- Control.h: AUTO/MANUAL, histerese, guardas e estados das saídas.
- Sensors.h: debounce, mediana de distâncias do canal legado e conversão do solo.
- Protocol.h: envelope/checksum v1 e parser de comandos.
- sda.ino: aquisição, interrupções, loop, serial, watchdog e aplicação das saídas.

Dependências de compilação esperadas no projeto: Arduino CLI/IDE, core Arduino AVR Boards e toolchain AVR. Os drivers atuais estão no próprio sketch, sem prova de biblioteca necessária aos sensores novos. avr8js executa harnesses em computador. Nenhuma instalação, consulta de placa ou upload foi realizado aqui.

### Limitações para dois sensores

O canal legado possui uma instância `Median`, um estado de TRIG/ECHO e uma captura de pulso. Não há segunda instância independente. A mediana usa cinco amostras e exige pelo menos três; timeout/validade são próprios desse driver. Copiar esse driver sem identificar os sensores não é uma solução validada.

A distância é calculada internamente a partir do pulso e convertida em percentual com BOX_FULL_MM/BOX_EMPTY_MM provisórios. Nem o pulso nem a distância mediana são transmitidos. O nome “ultrassônico” no código não identifica fabricante/modelo dos sensores físicos novos.

Buffers atuais: RX 192, TX 360; limite Node v1 de linha 512; baud 9600. Dois registros detalhados podem exigir orçamento diferente: medir tamanho máximo, tráfego, flash, SRAM e stack do futuro build antes de escolher formato/taxa. Não aumentar buffers ou alterar guardas automaticamente.

Se os modelos forem acústicos, avaliar interferência e aquisição escalonada; se compartilharem interface digital, verificar endereçamento/concorrência conforme a documentação correta. São riscos condicionais, não características confirmadas da montagem.

## 3. Informações a fornecer

Preencher separadamente para Poço e Caixa; não assumir sensores/recipientes iguais.

| Informação | Poço | Caixa |
| --- | --- | --- |
| Fabricante e modelo completo, inclusive variante/revisão | Pendente | Pendente |
| Link ou arquivo da ficha técnica original | Pendente | Pendente |
| Interface e formato/unidade da saída, conforme fabricante | Pendente | Pendente |
| Faixa útil, zona não mensurável, precisão/resolução e taxa documentadas | Pendente | Pendente |
| Requisitos elétricos e ambientais documentados — para revisão posterior, sem inferir ligações | Pendente | Pendente |
| Quantidade e identificação física dos sensores instalados | Pendente | Pendente |
| Forma do recipiente e dimensões internas úteis, com unidades | Pendente | Pendente |
| Capacidade total e capacidade útil em litros, com origem da medida | Pendente | Pendente |
| Posição/orientação do sensor, referência de medição e obstáculos/tampa | Pendente | Pendente |
| Distâncias de vazio e cheio e altura útil, se já verificadas | Pendente | Pendente |
| Pontos altura-volume, se o formato for irregular e houver calibração | Pendente | Pendente |
| Posições relativas das boias e referências de nível, quando conhecidas | Pendente | Pendente |

Também confirmar modelo/revisão da placa Arduino real e, se conhecida por registro existente, versão/origem do firmware atualmente gravado. Não é necessário conectar, energizar ou executar comandos para fornecer a identificação disponível. Dado não conhecido deve ser marcado como pendente, sem estimativa improvisada.

Após identificação, consultar a documentação oficial dos modelos antes de escolher driver, temporização ou bibliotecas. Não foi feita pesquisa de um modelo hipotético nesta auditoria.

## 4. Por que o caminho atual não é somente leitura

### 4.1 Firmware

O Control inicia em AUTO, retém partidas inicialmente e depois avalia sensores/travas no loop. MANUAL sem heartbeat retorna a AUTO. `applyRelays()` é chamado pelo loop, independentemente de um clique no navegador. Portanto, **não enviar comandos pelo computador não basta para tornar o sketch atual um firmware de monitoramento sem atuação**.

O parser também aceita comandos v1 e L/D/R legados. Nada disso foi modificado. Um futuro ensaio observador não deve reutilizar esse executável presumindo que suas saídas estarão sempre inibidas.

### 4.2 Backend

SerialTransport tenta conectar no construtor e tem método write. DeviceService o associa a DeviceLink, transmite heartbeat periodicamente e pode aplicar limiares/agendamentos. Esconder botões não elimina esses caminhos. VID/porta USB não confirmam identidade, firmware ou capacidade.

O evento legado `dados_sensores` contém uma transformação do percentual da Caixa para representação antiga. **Não é distância bruta de sensor** e não deve ser usado como fonte física da MON.

### 4.3 Apresentação e histórico

Além do bloqueio explícito à fonte física no serviço/UI, os modos/saídas e a conexão da cena pertencem ao controlador operacional. Conectar uma amostra de distância não confirma AUTO, MANUAL, boias reais ou saídas OFF.

O armazenamento histórico atual utiliza uma marca simulado por registro e campos percentuais; não registra duas distâncias com fonte/qualidade/revisão por reservatório. Um registro global não descreve corretamente Rio simulado + Poço/Caixa físicos. Na primeira integração, manter o monitoramento atual separado do histórico operacional; histórico híbrido, se necessário, requer proposta própria, sem migração implícita nesta etapa.

## 5. Fluxo exclusivamente observador proposto

```text
Sensores identificados
  → driver de aquisição independente por reservatório
  → variante de firmware de monitoramento, sem caminho de atuação
  → anúncios e amostras espontâneos em canal de monitoramento próprio
  → transporte observador dedicado e parser fechado
  → normalização/validação de origem, sessão, sequência, idade e qualidade
  → IsolatedDistanceMonitor + calibração versionada da MON-HW-1
  → DTO complementar por reservatório
  → Water Experience: % ou L, origem, validade e atualização

Rio → apresentação fixa 50% SIMULADO, fora da aquisição física
Nenhum caminho do monitoramento → comandos, scheduler ou entradas de controle
```

### Separação do firmware

Propor uma variante em diretório novo, por exemplo `firmware/monitoring-readonly/`, depois da aprovação apropriada. Não substituir `firmware/sda/`. Essa variante não instancia o ciclo operacional, não aplica relés, não aceita parser L/D/R/comandos de bomba e não chama Control.step para gerar atuação. A estratégia completa de inibição das saídas no boot/reset requer revisão específica antes de qualquer ensaio físico; ausência de chamada isolada não é certificação elétrica.

Reutilizar apenas funções de aquisição/conversão compatíveis e sem efeitos operacionais. O driver será escolhido após os sensores. Nenhuma decisão de pinagem ou características elétricas está tomada.

### Separação do transporte/backend

Componente novo, opt-in e inativo por padrão, com start explícito em etapa aprovada. Não instanciar SerialTransport operacional nem criar dois donos da mesma porta. Expor somente ciclo de vida/recepção; sem método público write, DeviceLink.command, heartbeat, calibração remota, ACK de atuação ou consultas que enviem bytes.

Na proposta inicial, firmware emite anúncio de identificação e amostras espontaneamente: o computador não precisa transmitir para obter dados. Se um modelo exigir comandos internos de aquisição, isso é responsabilidade do driver do sensor na variante autorizada, sem dar capacidade de comando operacional ao backend. A compatibilidade dessa abordagem depende do modelo identificado.

Abertura de porta, sinais de controle/reset e comportamento da placa/driver deverão ser verificados posteriormente; não prometer que uma porta aberta sem write não tenha efeitos no dispositivo. Nenhuma abertura ocorreu agora.

### Proveniência por domínio

Conexão de monitoramento físico, conexão do controlador de bombas e origem de cada reservatório são fatos distintos. Se a futura primeira composição mantiver o operacional em SIMULAÇÃO, seus controles/boias/saídas continuam explicitamente virtuais; uma leitura física não pode convertê-los visualmente em controle físico. Para o primeiro ensaio observador, preferir uma composição de apresentação sem ações de saída, a aprovar, sem alterar as permissões globais do produto.

Falha do canal físico deixa Poço/Caixa sem dados; não cria fallback para valores simulados. Simulação continua como fonte explicitamente selecionada no desenvolvimento, nunca substituição silenciosa.

## 6. Proposta de comunicação — ainda sem codec novo

Recomenda-se contrato de **monitoramento separado**, com identificador inequívoco distinto de v1 operacional e do candidato AUT-2. Um nome como HYDRA-MON/schema 1 é apenas proposta documental, não parser/formato implantado. Não adicionar campos ao v1 nem chamar essa aquisição de implementação da INT-AUT-3.

O framing definitivo/checksum/tamanho só deve ser fechado com orçamento e fixtures. Preferência inicial: registro limitado por reservatório, evitando que falha de um apague a amostra válida do outro; anúncio periódico suficiente para recepção passiva. Não mandar HELLO de comando, heartbeat ou setMode ao dispositivo antigo para sondar suporte.

| Família/informação | Requisito futuro |
| --- | --- |
| Anúncio | Identificador do protocolo/schema, build de monitoramento, identidade técnica, sessão/boot conhecido, canais e capacidades exclusivamente de aquisição. |
| Amostra | ReservoirId, sensorId/modelo ou referência verificada no anúncio, seq, raw e sua unidade/tipo, distância/unidade se calculada, validade e motivo de falha. |
| Tempo | Tick de aquisição e idade da amostra na emissão, quando suportados; instante monotônico de recepção no backend e data de auditoria separados. Não usar só a chegada do frame como prova de leitura nova. |
| Integridade | Cobrir cabeçalho e payload; limite fechado, rejeição de tipo/versão desconhecidos, truncamento, corrupção, overflow e campos extras. Checksum não é autenticação criptográfica. |
| Fonte | Determinada pela composição/canal confiável e configuração aprovada; não confiar apenas na string HARDWARE do payload. Mensagem simulada em canal físico é recusada. |
| Calibração | Backend vincula cada cálculo à revisão efetivamente aplicada; trocar associação/calibração invalida ou recalcula explicitamente a amostra, sem misturar configuração antiga e nova. |

O adaptador MON-HW-1 já admite objetos normalizados, mas não possui todos esses metadados nem faz parsing de bytes. Será necessário fechar rawUnit, identidade de canal, build, aquisição versus recepção, limites dos contadores e razões específicas por sensor. Sua configuração é capturada no construtor; não muda automaticamente ao salvar o formulário.

Sessões/seq atuais são garantias dentro da instância em memória, não prova durável de identidade após recriar todo o ambiente. A nova composição deve invalidar leituras em toda reconexão/reinício e admitir só anúncio/amostras do contexto esperado. O alcance contra replay entre resets completos precisa especificação própria; não copiar flags de boot/âncora da INT-AUT-2 como prova real.

Para idade, usar relógio monotônico local e tratamento explícito de millis remoto, drift, pausas e wrap. A igualdade de passos raw/owner das fixtures INT-AUT-2 não é sincronização de dois clocks reais. Filas/backpressure devem ser limitados; um lote antigo não pode ganhar frescor só por chegar agora. Seq repetida, payload inválido e heartbeat/status sem leitura nova não renovam a idade do sensor.

## 7. Reuso da MON-HW-1 e atualizações futuras

| Arquivos/componentes | Mudança futura necessária, não feita agora |
| --- | --- |
| Novo manifesto de sensor e driver/harness | Identificar modelos, dados brutos/unidades e dois estados de aquisição com timeout/qualidade independentes. |
| Nova variante de firmware de monitoramento | Aquisição/emissão sem caminho de atuação; orçamento e ensaios virtuais. Firmware sda permanece preservado. |
| Novo parser/link/transport de monitoramento | Apenas recepção, opt-in, injeção de porta falsa, sessão/frescor e descarte de mensagens incompatíveis. Não adaptar diretamente o link de comandos. |
| `src/monitoring/reservoir-model.js` | Reutilizar validação/cálculos; revisar contrato de origem/tempo/status, configuração por revisão e limites de sessão para aquisição real. |
| `src/services/reservoir-monitoring.js` | Separar entrada física observadora da ponte percentual virtual; produzir DTO por fonte e por sensor. |
| `src/routes/reservoir-routes.js`, composição `server.js` | Conectar somente DTO de leitura à rota autenticada, com lifecycle seguro e sem referência a comandos. Calibração segue MASTER/CSRF. |
| `public/reservoir-monitoring.js` | Avaliar validade pela fonte/conexão/idade do próprio DTO, não por current.simulate/current.poco/current.caixa do simulador; rotular físico/simulado por reservatório. |
| `public/maquete.js`, `digital-twin.js` | Reutilizar integração da apresentação e percentual para desenho; preservar controles únicos e não deduzir estado de bomba a partir do monitoramento. |
| Testes novos e existentes | Contratos, driver falso, bytes virtuais, independência de canais e ponta a ponta de leitura. |

DeviceService, PumpControl, boias e APIs de comando não precisam ser alterados para a primeira trilha separada de monitoramento. Compartilhamento futuro da mesma UART com controle ou substituição do sketch operacional é outra decisão, com compatibilidade e autorização próprias.

Boias continuam as proteções do caminho existente. Distância/volume são complementares e não substituem SOIL_WET, níveis mínimos/máximos ou fonte/destino. Divergência entre boia/distância deve ser informada sem inventar causa, após conhecer posições/calibração; nunca escolher o valor que permita ligar. Não transportar percentuais físicos novos para entradas operacionais como boxPercent nesta trilha.

## 8. Próximas entregas propostas — nenhuma executada agora

| Entrega | Objetivo e arquivos | Testes/critério de aceitação | Dependência e reversão |
| --- | --- | --- | --- |
| MON-3A — Identificação e contrato de aquisição | Manifesto documental dos dois sensores/placa e contrato de mensagens, unidades, qualidade e tempo; fixtures isoladas futuras | Nenhum modelo/interface presumido; mapa de campos completo, tamanhos previstos e decisão de variante só leitura revisados | Identificação fornecida pelo usuário + aprovação. Revisar só docs/fixtures, sem runtime. |
| MON-3B — Driver isolado | Driver apropriado fora de sda e mocks/harness; dois canais de leitura | Respostas corretas/inválidas, ausência/timeout, ruído, concorrência/interface e independência. Nenhuma referência a atuação | MON-3A aprovado e documentação oficial. Descartar/revisar somente variante isolada; sem upload. |
| MON-3C — Telemetria e transporte virtuais observadores | Codec/manifesto de monitoramento e transporte falso, fora do v1/DeviceService | Bytes fragmentados/corrompidos/antigos, reconnect/reset, limites de memória/linha; zero chamadas de escrita operacional e zero abertura física | Aprovação específica do protocolo de monitoramento. Retirar composição de teste; v1 fica intacto. Não é INT-AUT-3. |
| MON-3D — Validação e calibração | Normalizador + modelo/serviço MON-HW-1, revisão de calibração e DTO | Duas fontes independentes, idade real, unidades, curva irregular, ausência versus zero, configuração antiga; sem dados inventados ou efeito nas guardas | Etapas anteriores aprovadas; calibração física fica pendente até ensaio próprio. Reverter só o cálculo/composição nova mantendo indisponibilidade. |
| MON-3E — Water Experience por fonte | Integração do DTO autenticado e renderer existente, sem duplicação | Fixtures explicitamente simuladas, físico indisponível até ativação, troca %/L, dois temas/mobile/teclado; estado de bomba separado | Aprovação de integração visual/leitura. Gate permanece fechado para porta física; retirar nova fonte sem fallback enganoso. |
| MON-3F — Validação física supervisionada de leitura | Plano próprio de build/identidade e observação real, inicialmente sem cargas energizadas | Conferência da placa/sensores, evidências de ausência de atuação, distâncias/calibração e perda/reconexão reais; software e físico reportados separadamente | Aprovações específicas para gravação, conexão e ensaio; adulto responsável e profissional qualificado. Não tratar retorno ao firmware v1 como rollback fisicamente seguro. |

Riscos por entrega: documentação incompleta em A; driver/interface e interferência em B; framing/recursos e abertura indevida em C; timestamps/calibração em D; mistura de fontes em E; montagem e comportamento real em F. Cada entrega deve apresentar diff, resultados e limites antes da aprovação seguinte.

**Primeira implementação recomendada: MON-3A, depois da identificação dos sensores.** Fechar manifesto e contrato de aquisição com fixtures antes de escrever driver ou tocar no backend ativo. Ainda não há base para escolher uma implementação de driver específica.

## 9. Testes necessários para liberação futura

1. Driver por modelo com sensor falso: unidade, valor bruto, faixa, timeout, erro, recuperação e estabilidade; nenhuma leitura plausível no lugar da falha.
2. Dois sensores: um presente e outro ausente, sessões/revisões independentes, bloqueio de associação duplicada/incorreta e nenhuma troca de reservatório.
3. Parser fechado: versão/capacidade incompatível, anúncio falso/incompleto, schema, corrupção, chunks, overflow, repetição, contador esgotado e reinício no meio do frame.
4. Tempo: aquisição versus emissão/recepção, backlog antigo, relógio civil regressivo, drift, wrap e pausas; validade por sensor, não só conexão global.
5. Conversão: extremos/meio, unidades, zero válido, geometria constante/irregular, ausência de parâmetros, mudança de calibração e volume não confundido com consumo.
6. Observador: transporte sem write, sem heartbeat/limiares/scheduler/DEMO; porta falsa falha se houver qualquer chamada de atuação ou abertura automática. Variante de firmware sem caminhos de saída, inclusive boot/reset, a comprovar também em emulação.
7. Integração virtual: frame → DTO → %/L → cena; hardware indisponível não reutiliza simulação. Auth/CSRF/MASTER e controles operacionais preservados.
8. Após aprovação física: aquisição e calibração supervisionadas, começando sem cargas energizadas, com critérios próprios de interrupção definidos na revisão técnica. Não há procedimento elétrico ou de acionamento nesta auditoria.

## 10. Verificações executadas nesta auditoria

```powershell
node --test --test-reporter=spec --test-concurrency=1 test/reservoir-monitoring.test.js test/int-aut1-contract.test.js test/int-aut2.test.js test/protocol.test.js
```

**108 testes aprovados, zero falhas/cancelados/ignorados; 10,70 s**, incluindo MON-HW-1 (19), INT-AUT-1 (45), INT-AUT-2 (33) e protocolo/link/simulador (11). São testes preexistentes reexecutados, não funcionalidades novas de MON-HW-2. A paridade INT-AUT-2 usa CPU AVR emulada e memória falsa, sem upload.

As aplicações HTTP/JSDOM de MON-HW-1 usam DB_MODE=memory, SIMULATE=true, credenciais efêmeras e configuração em diretório temporário. Não iniciam transporte físico. Os testes de protocolo usam linhas/motores virtuais; não são comandos enviados a Arduino. Não foi executada a suíte integral, teste real de sensor ou inspeção visual nova.

Não houve instalação, enumeração/abertura de porta, consulta de placa, gravação de firmware, acesso ao MySQL real, acionamento de equipamento, carga do Ollama ou alteração de configuração real. Nenhuma das seis entregas propostas foi executada.

## 11. Preservação, Git e pendências de aprovação

Somente este relatório é acrescentado. Conferência final SHA-256: **319 arquivos preexistentes idênticos, zero modificados e zero ausentes**; único acréscimo: docs/RELATORIO-MON-HW-2.md. As modificações/não rastreados já existentes pertencem às etapas anteriores e permanecem. Sem staging, commit, reset ou publicação.

Pendentes de decisão: modelos/placa reais, metadados de aquisição/tempo, variante dedicada de firmware, contrato de monitoramento separado, transporte opt-in observador e apresentação por fonte. Nenhuma decisão concede permissão operacional nova ou libera hardware. INT-AUT-1/2 e D01–D08 continuam preservadas; AUT-2 não é habilitada por esta trilha.

Fornecer primeiro as identificações e fichas técnicas disponíveis, dimensões/capacidades e posições dos dois reservatórios/sensores. O restante pode continuar marcado como pendente. Aguardar essas informações e aprovação da próxima entrega antes de implementar aquisição real.
