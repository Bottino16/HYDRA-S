# AUT-2B — Controlador e simulador isolados em computador

Data: 02/12/2026. Nenhum commit autorizado ou criado.

**Resultado: núcleo experimental C++/JavaScript implementado e testado em computador. Não integrado ao sketch, ao SimulatedBoard v1, ao backend ou à interface.** O sistema em uso continua com o comportamento v1 anterior. SIMULAÇÃO; firmware NÃO VALIDADO fisicamente.

## A. Escopo e conflitos conferidos antes da implementação

Foram inspecionados AUT-1, planejamento AUT-2, contrato/relatório/modelo/testes AUT-2A, Control.h, Config.h, espelho JS e harnesses existentes.

O planejamento original admitia evolução do protocolo na AUT-2B. A autorização atual proíbe modificar formato **ou semântica** do v1 e permite deixar a integração serial/persistência pendente. O firmware/sketch v1 inicializa em AUTO e pode retornar a AUTO por heartbeat. Substituir isso diretamente mudaria o contrato ativo. A solução desta entrega foi manter esse caminho intacto e implementar componentes locais isolados, sem dizer que a suspensão já funciona no painel.

O contrato AUT-2A exige contador de boot durável para provar frescor após reset. Essa persistência não existe. Nesta entrega, boot/conexão são entradas explícitas de fixtures confiáveis, não contadores físicos negociados. **Não há garantia de proteção contra replay atravessando a destruição/recriação da instância e posterior reutilização desses identificadores.** Estado inicial bloqueado é implementado, mas não substitui a persistência/negociação exigida.

## B. Arquivos

Modificados, de forma aditiva:

- `firmware/sda/Control.h`: método `clearAutoDemand()`; limpa somente as três memórias de demanda, sem apagar cooldown, última partida ou limites.
- `src/pump-control.js`: método equivalente, não chamado pelo transporte atual.

Criados:

- `firmware/tests/support/Aut2Control.h`: componente C++ experimental que encapsula o Control existente.
- `test/support/aut2-controller.js`: componente JavaScript correspondente, com motor privado e snapshots copiados.
- `firmware/tests/aut2_tests.cpp`: harness compilado para ATmega328P e executado em emulação.
- `scripts/check-aut2-controller.js`: fixtures, compilação e comparação byte a byte dos snapshots C++/JS.
- `test/aut2-controller.test.js`: 18 testes locais, incluindo matriz de boias.
- `test/aut2-parity.test.js`: teste de paridade AVR/JavaScript.
- Este relatório.

Não foram modificados Config.h, sda.ino, Protocol.h, src/protocol.js, SimulatedBoard, rotas, serviços, banco, autenticação, permissões ou interface. Não houve alteração no `.env`, Ollama, dependências ou package.json. Os arquivos não rastreados anteriores, inclusive os da AUT-2A, foram preservados.

## C. Implementação e coerência C++/JS

Os dois componentes delegam sensores, SOIL_WET, fonte/destino, cooldown, ciclo, gap, capacidade e histerese ao motor preexistente. Não há cópia paralela das decisões de irrigação. O adaptador JS valida tipos/ausências na fronteira: null/NaN não viram uma medição válida; o C++ recebe a estrutura tipada Input e suas marcas de validade.

| Função local | Comportamento implementado |
| --- | --- |
| Inicialização | Saídas lógicas OFF; política UNKNOWN; sem sessão, manual ou AUTO autorizados. |
| connect | Exige boot/conexão/perfil não nulos; rejeita sessão antiga ou repetida na mesma instância; fica SUSPENDED/MANUAL e limpa pedidos. Não libera AUTO. |
| suspend | Exige autorização previamente verificada, sessão atual e revisão/sequência novas; aplica SUSPENDED, limpa pedidos e memórias de demanda, desliga logicamente as três saídas. |
| manual | Só em suspensão reconciliada, sessão/revisão atuais e sequência nova; duração explícita e guardas reais. Pode aceitar espera por capacidade/gap, sem afirmar ON. |
| resume | Exige autorização, perfil correspondente, revisão/sequência novas, suspensão, saídas OFF e sensores válidos/recentes. Aplica AUTO, mas ON depende da próxima avaliação do motor. |
| heartbeat | Atualiza disponibilidade somente em sessão vigente antes de vencer o prazo. Nunca libera automação. |
| disconnect/expiração | Desliga logicamente, limpa pedidos/demanda, invalida autorização de comunicação e passa a UNKNOWN. Heartbeat tardio não reconecta; exige sessão nova. |
| tick | Expira comunicação antes de avaliar o motor. Mantém todas as travas locais. Não executa agendamentos nem interpreta ACK. |

`auth=true` é uma **pré-condição de harness** que representa autorização já verificada. Não é API de usuário, credencial ou concessão de permissão. Não há novo acesso CLIENTE. A referência de perfil representa parâmetros previamente conciliados; negociação e aplicação do perfil não estão implementadas.

O refresh interno do heartbeat do motor legado acontece somente depois de o guardião local verificar o prazo real do peer. Sua função é impedir que o motor encapsulado execute o fallback AUTO legado enquanto suspenso. Não é heartbeat de rede, não confirma conexão e não implementa persistência. O motor não é exposto para contornar a guarda.

Revisão e sequência não fazem wrap. Como restrição conservadora local, o último valor uint32 é reservado à suspensão: retomada não pode consumir a última revisão/sequência; manual não pode consumir a última sequência nem energizar com revisão esgotada. Isso evita liberar AUTO sem reservar espaço para nova barreira. Não altera o v1 ou o modelo AUT-2A preexistente; é uma restrição adicional da implementação isolada a incluir na revisão do contrato futuro.

As confirmações desta etapa são observações da memória/saída lógica do componente no harness. O retorno booleano de `manual` significa admissão local, não ACK serial nem confirmação física. A fila anterior ao envio não existe nesse componente; é responsabilidade futura do coordenador.

## D. Testes executados

### Suíte selecionada

```powershell
node --test test/aut2-controller.test.js test/aut2-parity.test.js test/aut2-contract.test.js test/protocol.test.js
```

**50 testes aprovados, zero falhas, zero cancelados e zero ignorados**. Última execução: aproximadamente 2,27 segundos neste ambiente. São 19 novos testes AUT-2B (18 locais + 1 de paridade), 20 AUT-2A e 11 existentes de protocolo/link/simulador/JSDOM. Não é a suíte integral do projeto.

### Paridade em AVR emulado

```powershell
node scripts/check-aut2-controller.js
```

**3.193 snapshots equivalentes C++/JS**:

- 3.072 combinações: 32 estados de boias × 32 máscaras de validade × 3 bombas.
- 121 passos de cenários: suspensão, pedidos pendentes, revisão antiga, retomada, perda/reconexão, sensor inválido, SOIL_WET, duração/cooldown e esgotamento de contadores.
- Comparação de admissão, política, modo, saídas, pedidos pendentes, alertas, motivos, disponibilidade, revisão e sequência.
- Programa de testes gerado: 16.354 bytes de binário. Esse tamanho inclui o harness e fixtures, **não** representa tamanho do sketch futuro integrado nem prova de orçamento de SRAM/stack.

Ferramentas já instaladas: avr-g++ e avr8js. Nenhuma instalação/download, enumeração ou abertura serial. O runner interrompe com falha se não encontrar o compilador; não inventa aprovação nem ignora silenciosamente a paridade.

### Regressão do motor existente

```powershell
node scripts/check-firmware.js
```

Resultado: 9.319 verificações, zero falhas, 3.072 vetores de paridade e 25 cenários; variante isolada com simultaneidade 2: mais 6 verificações, zero falhas, 1 cenário. Configuração real não modificada.

### Regressão do sketch completo v1

```powershell
node scripts/check-sketch.js
```

Resultado: 15 verificações aprovadas; 9,4 segundos virtuais, 9 frames de telemetria, 4 ACKs; `physicalHardware=false`. Compilação do sketch v1: 14.150 bytes de programa, 1.124 bytes de variáveis globais, 924 bytes restantes reportados para variáveis locais. Esses números não medem o futuro sketch AUT-2 integrado.

### Inspeções

`git diff --check` sem erros de whitespace; somente aviso do Git sobre normalização CRLF/LF. Teste de isolamento confirma ausência de importação do componente novo no sketch, SimulatedBoard, serviço, protocolo e servidor. VERSION ativo continua 1. Os artefatos gerados ficam sob `.data/aut2b-parity`, ignorados pelo Git; não são registros operacionais nem arquivos de política.

## E. Cobertura e limites

| Cenário solicitado | Evidência / situação |
| --- | --- |
| Suspensão solicitada/aplicada | Transição local síncrona e snapshot; ciclo de pedido/ACK continua no modelo AUT-2A. Integração serial pendente. |
| Não iniciar AUTO e OFF das três | Implementado nos componentes isolados, inclusive depois de heartbeat/perda. |
| Pedidos antigos/capacidade/gap | Pedidos locais cancelados; revisão/sequência antigas recusadas. Fila do backend/bytes em trânsito pendentes. |
| Concorrência | Ordens de chamadas com revisão/sequência exercitadas. Concorrência distribuída/múltiplos usuários pendente. |
| Manual suspenso | Implementado sem liberar AUTO; estado ON não presumido pela admissão. |
| Retomada válida/inválida | Autorização, perfil, sensores, saídas e revisão exercitados; serviço de autorização real não alterado. |
| Falha, reconexão, reinício | Nova instância começa bloqueada; sessão antiga recusada dentro da mesma instância. Persistência/frescor após reset real pendentes. |
| Suspensão/retomada incompleta | Operação local inválida não confirma aplicação. Frame parcial, ACK perdido e gravação interrompida não implementados aqui; cenários abstratos AUT-2A continuam passando. |
| Sensores/fonte/SOIL_WET | Matriz completa e cenários, incluindo wet na igualdade, dados inválidos/vencidos/contraditórios, fonte seca. |
| Duração, gap, cooldown, capacidade | Testados com limites existentes; máximos das três bombas; nenhuma constante relaxada. |
| Agendamentos e outras origens | Modelo AUT-2A preservado; coordenação efetiva de scheduler/DEMO/REST/socket ainda pendente. |
| Firmware/simulador | Paridade dos componentes e regressão do baseline, somente nas fixtures/janelas medidas. |

**Limitação adicional identificada, não corrigida:** o motor JS legado usa subtração comum para vários temporizadores, enquanto o C++ usa uint32. Num ensaio isolado com boot em `0xfffff000` e avanço de 5.000 ms com wrap, o componente JS manteve BOOT e recusou retomada. A lógica C++ de elapsed é modular. A suíte de paridade desta entrega não cobre essa janela; não se declara equivalência para rollover (~49,7 dias de millis). É uma diferença legada de temporização a tratar com autorização específica, sem relaxar guardas. Esse caso não foi contado como aprovação de paridade.

Também não estão validados: queda de energia, EEPROM/contador durável, desgaste, replay após recriar a instância, SRAM/stack do futuro sketch integrado, troca de perfil no fio, deadlines agendados, watchdog com a nova camada, parser novo, ACKs novos, latência de parada distribuída ou funcionamento físico.

## F. Protocolo e proposta de evolução

Nenhum byte, ACK, checksum, formato ou semântica v1 foi alterado. O teste existente que verifica retorno ao AUTO por perda de heartbeat continua aprovado no caminho legado — **isso não é a garantia AUT-2**.

Uma integração futura exige aprovação específica para versão/capacidades novas: sessão comprovadamente nova (boot/conexão), revisão, sequência/correlação, perfil/limiares confirmáveis, suspensão/retomada e evidência de saídas aplicadas. Preservar razões existentes, adicionar razões de política em tabela versionada, fechar negociação e todos os tamanhos/limites. Não habilitar atuação AUT-2 com v1/incapacidade e não aceitar comandos legados por fora da guarda.

Antes disso, implementar/testar persistência do contador com integridade e recuperação conservadora, conforme AUT-2A; escolher estratégia aprovada para falha/esgotamento. Os valores de boot/conexão das fixtures não podem ser copiados como constantes de produção.

## G. Preparação para AUT-2C e Git

AUT-2C depende de revisão desses limites e de autorização própria. Coordenador precisará de barreira antes das filas, prioridade sem intercalar frames, cancelamento comprovável, persistência privada e autoria, reconciliação, bloqueio do scheduler/DEMO e retomada MASTER. Não conectar simplesmente esses wrappers a uma rota ou deixar o cliente enviar `auth`, perfil ou sessão.

É necessário resolver a fronteira com a evolução serial e o frescor persistente antes de prometer a garantia completa; o backend sozinho não corrige o firmware v1 ativo. Nenhuma dessas integrações foi realizada.

Git: dois arquivos rastreados modificados, somente quatro linhas aditivas. Os novos componentes/testes/relatório permanecem não rastreados, junto dos documentos e testes preexistentes. Sem staging, commit, reset ou reescrita. Não houve alteração do servidor em uso, serviços Windows ou dados persistentes do sistema. Artefatos de compilação/emulação são os únicos arquivos gerados sob `.data`.

Nenhum upload, porta física, relé ou bomba real foi utilizado. O software não confirma fluxo nem parada mecânica. Firmware permanece NÃO VALIDADO fisicamente. Aguardar avaliação do usuário; não avançar para AUT-2C.
