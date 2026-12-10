# AUT-2 — Planejamento técnico da suspensão global e retomada

Data: 02/12/2026. Versão documental: 1.0. Referência: `ESPECIFICACAO-AUT-1.md`, versão 1.1, decisões D01–D08 aprovadas.

**Somente planejamento. Nenhuma subetapa da AUT-2 foi implementada ou autorizada para implementação por este documento.**

A solicitação atual autoriza apenas documentação e inspeção. Sem commits; sem alteração de código, firmware, protocolo, banco, APIs, permissões ou configuração. Exclusivamente SIMULAÇÃO; firmware NÃO VALIDADO fisicamente. Não contém instruções de montagem, acionamento ou ensaio físico.

## 1. Resultado esperado e fronteiras

Implementar futuramente uma ação MASTER chamada **“Suspender automação e desligar todas”**, que cria uma barreira contra partidas automáticas, cancela partidas pendentes com segurança e solicita OFF das três saídas. A intenção recebida pelo servidor, a persistência e a confirmação do controlador são fatos distintos.

A suspensão deve sobreviver à perda da sessão, à perda de comunicação e aos reinícios. Após suspensão reconciliada/confirmada, novas solicitações manuais explícitas podem ser avaliadas, mantendo a suspensão automática e todas as travas. Retomar AUTO exige ação explícita MASTER e confirmação correspondente.

AUTO habilitado permanece como operação principal, reagindo aos sensores e ao perfil operacional. A recuperação conservadora não transforma o produto em operação manual permanente; ela impede que recuperação ambígua seja confundida com autorização. Uma política de funcionamento AUTO offline autônomo não faz parte desta entrega planejada e requer estudo separado.

Fora do escopo: suspensão individual; permissões operacionais para CLIENTES; flexibilização de SOIL_WET; nova metodologia agronômica; L-2; Fase 4.5; redesign de telas; calibração física. Dependências mínimas de perfil/agendamento são tratadas para não romper D02/D05/D06, sem reformular seu CRUD.

## 2. Arquitetura existente a preservar

Base Git inspecionada: `387c2bf`. A AUT-1 e este plano são documentos locais não commitados.

| Camada | Já existe | Lacuna para a AUT-2 |
| --- | --- | --- |
| Seleção/transporte | `config.simulate`, `SimulatedBoard`, `SerialTransport`, transporte falso injetável. | Estados de capacidade/compatibilidade para a nova política; sem fallback silencioso entre real e simulado. |
| Protocolo/link | Envelope v1, checksum, sequência, ACK/NACK, fila serial de um envio pendente e limite de espera. | Confirmação de suspensão/revisão/geração; cancelamento e prioridade; resultado incerto sem reaproveitar comando antigo. |
| Serviço | Serialização, snapshots, eventos, contextos de acionamento e identificação de mudanças de conexão. | Coordenador único de política e persistência; autoria de parada/retomada; barreira contra todas as origens. |
| Controlador | Máquina de estados, retenção, watchdog, sensores e proteções. | Inibição local persistente em efeito, boot sem religamento, heartbeat que não libere AUTO, reconciliação. |
| Scheduler | Ocorrência por perfil/dia do mês, reserva persistente e prevenção de duplicidade. | Bloquear MANUAL/suspensão; referência operacional confirmada; não retomar tarefas antigas. |
| Registros | Acionamentos e eventos; `OccurrenceJournal` usa reserva exclusiva e fsync. | Política durável e histórico de intenção/autor/resultados, distinguindo persistência de memória. |
| Interface | Saídas confirmadas, pendência, erro e modos. | Ação global explícita, suspensão desejada versus confirmada, retomada MASTER e motivo de indisponibilidade. |

Não recriar os adaptadores ou o scheduler. Reutilizar seus pontos de extensão e os testes existentes. Inspecionar também todos os caminhos legados antes de declarar cobertura completa.

## 3. Solução técnica proposta — sujeita ao contrato da AUT-2A

### 3.1 Coordenador único no backend

Criar conceitualmente um coordenador de política/comandos, usado por REST, sockets, controles do painel, ação humana originada no Assistente, scheduler e DEMO-1. O AUTO local precisa de guarda equivalente no controlador. A IA continua sem executar comandos autonomamente.

O coordenador deve distinguir:

- Política desejada: suspensão automática, modo solicitado, motivo/autor e revisão.
- Política confirmada pelo controlador: revisão, escopo global, modo e referência operacional aplicada.
- Estado atual de cada saída e instante da evidência; último estado conhecido fica separado do atual.
- Disponibilidade de comunicação, compatibilidade de capacidades e necessidade de reconciliação.
- Pedidos individuais: recebido, recusado na admissão, em fila, enviado, aceito pendente, confirmado, cancelado antes do envio ou incerto.

Não usar um único booleano “parado” nem interpretar HTTP 200 como atuação. A decisão de permitir ON deve passar por autorização, política e validade do estado antes do envio e novamente pelas proteções locais.

### 3.2 Persistência no servidor

Proposta inicial para uma instalação com um processo: registro de política versionado em arquivo privado e diário de comandos/eventos, sob `.data`, separados de dados públicos. Nomes candidatos: `.data/operational-policy.json` e `.data/command-audit.jsonl`. **Não existem por força deste plano, não foram criados e seu formato final precisa aprovação na AUT-2A.**

Justificativa: permitir política durável inclusive com `DB_MODE=memory`, sem exigir migração imediata de MySQL. Reutilizar os padrões de armazenamento privados existentes; não alterar silenciosamente o arquivo de vazões ou o diário de ocorrências.

Requisitos futuros:

- Escrita serializada, integridade e versão verificadas, estratégia de substituição/recuperação e backup; comprovar comportamento em Windows e em falhas de disco. Rename, sozinho, não será tratado como prova absoluta de durabilidade após perda de energia.
- Bloqueio de escritor concorrente ou recusa de execução com múltiplos escritores não coordenados. Implantação distribuída não está coberta por esse desenho inicial.
- Ausência, corrupção, versão desconhecida ou conflito não autorizam retomada de AUTO. Não apagar arquivos para contornar uma suspensão.
- Identificador interno do autor, origem, alvo, revisão, correlação, instantes e resultado; nunca senha, token ou cookie no diário.
- Publicar eventos existentes de forma sanitizada. Registrar autoria de parada separadamente da autoria do início de ciclo. Alterações de schema/API, se necessárias, precisam proposta e aprovação específicas.
- Tentar OFF/inibição com prioridade mesmo se o registro falhar; manter estado degradado e impedir nova energização sem política confiável. Não anunciar “suspensão persistida” antes da evidência de gravação.

A combinação servidor/placa não é uma transação atômica. Se o servidor cair antes de transmitir ou persistir, o resultado pode ser incerto. Essa janela deve ser exposta e testada, não escondida com uma promessa de parada instantânea.

### 3.3 Inibição local no controlador

O firmware atual volta ao AUTO ao perder heartbeat e começa em AUTO após boot. Portanto, a AUT-2 não pode ser implementada só no Node.js.

Proposta mínima para avaliação técnica:

1. **Inibição automática independente do modo:** um estado local impede demandas AUTO/agendadas enquanto suspenso. Heartbeat, leitura válida, troca de perfil ou recebimento de limiares não limpam essa inibição.
2. **Suspensão global recebida:** invalidar pedidos pendentes locais, solicitar OFF das três saídas e confirmar a política/saídas efetivamente conhecidas. Todas as origens locais devem passar pela guarda, incluindo pedidos legados ou esperas por capacidade/gap.
3. **Boot conservador:** iniciar com saídas OFF e política automática suspensa/não rearmada. Não restaurar AUTO apenas porque o processo reiniciou ou chegaram sensores válidos. Retenção e demais limites atuais continuam obrigatórios.
4. **Persistência do efeito sem presumir EEPROM:** a combinação de suspensão latente durante execução e boot sempre bloqueado preserva a proibição de religamento após reset, mesmo sem restaurar um modo antigo da memória não volátil. A origem/revisão durável é reconciliada com o servidor. Eventual memória não volátil na placa só deve ser acrescentada se o contrato exigir, com avaliação de integridade e desgaste.
5. **Falha de comunicação:** retirar a autorização de novas partidas e aplicar a política local conservadora de desligamento/inibição a especificar na AUT-2A; não usar o fallback atual que libera AUTO. Quando a comunicação volta, heartbeat não equivale a retomada.
6. **MANUAL após suspensão:** permitir somente um novo pedido explícito de sessão reconciliada e autorizada, com duração e todas as travas. Essa operação não remove a inibição automática. Boot/falha não podem restaurar um pedido manual anterior.
7. **Retomar AUTO:** exigir pedido novo autorizado, geração/revisão válidas e confirmação local. A liberação não apaga cooldown, não aumenta duração ou simultaneidade e não garante que haja demanda.

Esse comportamento modifica futuramente a política de recuperação, não os limites de proteção ou SOIL_WET. Precisa autorização de implementação e testes em controlador emulado antes de qualquer consideração de hardware. Nenhuma dessas mudanças está presente no firmware atual.

### 3.4 Contrato versionado e compatibilidade

Candidato: evolução de contrato **v2**, a fechar na AUT-2A; não alteração do v1 agora. Antes do formato de bytes, definir o significado e orçamento das mensagens:

| Informação/operação conceitual | Evidência exigida |
| --- | --- |
| Identificação de versão/capacidades | Saber se o par suporta suspensão, recuperação e confirmação; VID da USB não comprova isso. |
| Sessão/geração de execução e revisão da política | Rejeitar partidas/retomadas de uma conexão ou revisão anterior. Sequência serial sozinha não basta. |
| Suspensão global e consulta | Confirmar revisão aplicada, inibição automática, modo e três saídas. |
| Retomada explícita | Aceitação correlacionada e estado aplicado; não aceitar retomada antiga depois de nova suspensão. |
| Operação manual nova | Não herdar autorização ou pedido pendente de antes da barreira. |
| Referência operacional | Identidade/revisão compacta e limiares efetivos confirmáveis, sem dados pessoais. |
| Solicitação automática condicionada | Somente em AUTO liberado, com perfil/estado válidos; duração como teto, sem duplicar ou alongar ciclo já em andamento. |
| Estado e motivos | Diferenciar inibição, espera, recusa, confirmação e perda de evidência. |

Definir frescor de sessão/boot e correlação de forma verificável; não assumir que contador reiniciado em zero ou identificador constante resolve replay após reset. O mecanismo de geração, seu armazenamento e o que acontece no esgotamento/reuso devem ser fechados e testados na AUT-2A. Sem prova de frescor, o caminho de energização fica indisponível.

O UNO R3/ATmega328P possui orçamento limitado; o projeto usa RX 192, TX 360 e o backend aceita linhas até 512 caracteres. Avaliar tamanho máximo real, memória, overflow, checksum, sequência e carga serial a 9600 baud. Não aumentar buffers nem relaxar validações automaticamente. IDs longos e textos de usuário ficam no servidor; o fio deve transportar somente o mínimo técnico aprovado.

Matriz de compatibilidade alvo:

| Backend | Controlador/simulador | Política para AUT-2 |
| --- | --- | --- |
| Atual v1 | Atual v1 | Comportamento atual, sem garantia AUT-2; preservar como baseline de testes. |
| Novo | Antigo/incapaz de confirmar suspensão | Não habilitar atuação AUT-2; diagnóstico de incompatibilidade, sem fingir suspensão persistente. |
| Antigo | Novo | O novo controlador não deve aceitar pedidos antigos que liberem atuação sem o novo contrato; manter inibição/estado de incompatibilidade. |
| Novo | Novo, contrato correspondente | Admitir atuação somente após reconciliação e autorização apropriadas. |
| Qualquer versão | Versão desconhecida/dados corrompidos | Sem energização autorizada; estado atual não confirmado. |

Não implementar fallback operacional silencioso para v1. Os comandos legados `L/D/R`, as rotas e eventos antigos também não podem liberar/iniciar por fora da política. Sua rejeição ou adaptação segura precisa ser coberta pelos contratos e testes. Nenhum parser foi alterado nesta entrega.

### 3.5 Prioridade, cancelamento e ACK

Fluxo futuro de suspensão:

1. Validar MASTER e escopo; estabelecer barreira em memória antes de aguardar uma fila de trabalhos.
2. Identificar/cancelar partidas ainda não transmitidas em todas as filas, inclusive trabalhos compostos do scheduler e DEMO-1. Não basta limpar os contextos do backend.
3. Atender OFF/inibição antes de partidas/configurações adiáveis, preservando comunicação essencial sem starvation. Não tentar intercalar bytes de dois frames.
4. Tratar como potencialmente executado todo ON que já possa ter sido transmitido. Aguardar/reconciliar o que chegou; enviar parada prioritária possível. Nunca rotular como “cancelado antes do envio” sem prova.
5. Confirmar separadamente recepção do pedido, aplicação da revisão de suspensão, saídas OFF e persistência do registro.
6. Em ACK perdido, conservar intenção e resultado incerto; consultar estado com operação sem efeito de energização. Não reenviar ON ou retomada automaticamente.

Uma consulta posterior pode confirmar saídas observadas, mas não inventa o ACK nem prova qual pedido causou o desligamento. Uma retomada atrasada deve ser rejeitada depois de uma revisão mais recente de suspensão. Nenhuma classe de prioridade supera as travas locais.

Não prometer prazo físico de parada. Medir futuramente tempo de espera no backend, transmissão, processamento, ACK e estado; o timeout atual de 2500 ms por envio não é um limite garantido da parada completa.

### 3.6 Cobertura de todas as origens

| Origem | Durante MANUAL/suspensão |
| --- | --- |
| AUTO local | Não gerar partidas automáticas enquanto a inibição local estiver aplicada. |
| Scheduler | Reservar/registrar ocorrência impedida conforme o diário, sem executá-la depois. Não depender somente de um botão desativado. |
| DEMO-1 e cenários que geram partidas | A interrupção global deve cancelar sua intenção de execução e impedir que o próximo tick a restaure. Cenários não podem limpar a suspensão. |
| Painel REST/socket e caminhos legados | Mesma autorização/coordenador; não pode existir rota alternativa para contornar a barreira. |
| Ação humana no Assistente | Mesma política de pedido manual; texto do modelo nunca é comando ou autorização. |
| Novos pedidos MANUAIS explícitos | Podem ser avaliados após reconciliação, com todas as proteções; a suspensão automática continua. |
| Aplicação de perfil/limiares | Não retoma AUTO, não libera fila antiga e não troca silenciosamente a referência operacional. |

A ação global não pode ser recusada apenas porque a demonstração está ativa, embora os guardas atuais bloqueiem certas trocas de modo durante demo. Esse conflito deve ser resolvido pelo coordenador, sem abrir exceção de autorização.

Agendamento continua baseado em dias do mês, perfil e duração existentes. Não inventar registros de execução por períodos em que o servidor esteve desligado; eventual ocorrência não observada deve ser identificada como tal e nunca recuperada por acionamento acumulado. A duração de uma ocorrência não prolonga ciclo já ativo; o término não deve retomar uma automação que foi suspensa pelo usuário.

## 4. Sequência recomendada

Ordem proposta: **AUT-2A contratos → AUT-2B controlador/simulador isolados → AUT-2C coordenação do backend → AUT-2D recuperação → AUT-2E interface/regressão**.

A ordem coloca a capacidade de inibição local antes da integração que poderia anunciá-la ao usuário. Cada subetapa tem autorização e revisão próprias. Até o conjunto ser validado, implementações parciais ficam em testes isolados, sem habilitar atuação no servidor em uso ou hardware.

### AUT-2A — Contratos, estados e testes determinísticos

| Item | Planejamento |
| --- | --- |
| Objetivo | Fechar estados, invariantes, mensagens mínimas e critérios de compatibilidade antes de mudar execução. |
| Arquivos envolvidos | AUT-1 e este plano; novos documentos de contrato e fixtures/testes puros propostos sob `docs/` e `test/fixtures/`. Referência de leitura: protocolo, DeviceLink, Control e serviço atuais. |
| Alterações necessárias | Especificar revisão de política, frescor de sessão/boot, correlação, precedência, cancelamento comprovável, estado durável e aplicação de perfil. Modelos de teste isolados não entram no runtime. Fechar como uma ocorrência condicionada tem prazo sem mudar MANUAL silenciosamente. |
| Dependências | D01–D08 já aprovadas; escolhas técnicas de serialização/persistência e critérios de frescor precisam revisão nesta subetapa. |
| Riscos | Contrato grande demais para buffers/RAM; confundir ACK com saída; modelo que não representa filas locais, demo ou falha de disco. |
| Testes automatizados futuros | Matriz M01–M18/T01–T15 em modelos puros; eventos permutados e limites; geração antiga; capacidade; igualdade em wet; orçamento máximo de mensagem; modelo de estados sem dupla conclusão. |
| Critérios de aceitação | Contrato inequívoco e limites documentados, sem placeholders para frescor/compatibilidade; testes virtuais aprovados e limitações explícitas; nenhuma mudança no caminho operacional ou ativação automática. Ainda não é evidência de firmware correto. |
| Reversão | Remover/revisar somente contratos, fixtures e modelos isolados da subetapa; runtime existente não é trocado. Manter evidência das decisões revisadas. |

Questões técnicas a fechar na AUT-2A, sem reabrir decisões funcionais: formato/revisão de mensagens; mecanismo de frescor após boot; armazenamento privado e degradação; prazos mensuráveis; fronteira de perfil; tratamento das memórias de histerese do ciclo interrompido. A proposta é cancelar a intenção de ciclo antigo e avaliar uma nova demanda após retomada, sem alterar L/H nem a histerese normal entre ciclos não interrompidos.

### AUT-2B — Controlador e simulador compatíveis, somente em computador

| Item | Planejamento |
| --- | --- |
| Objetivo | Tornar a suspensão uma propriedade real da máquina de estados, não apenas do backend. |
| Arquivos envolvidos | `firmware/sda/Control.h`, `Protocol.h`, `sda.ino`; `Config.h` somente se o contrato demonstrar necessidade técnica sem relaxar limites; `src/pump-control.js`, `src/simulated-board.js`, `src/protocol.js`; testes C++/JS/AVR existentes e novos casos. |
| Alterações necessárias | Inibição local, boot sem autorização herdada, heartbeat sem liberação implícita, limpeza de pedidos, retomada correlacionada, confirmação de revisão/perfil e demanda agendada conforme contrato. Fechar caminho legado. Manter guarda SOIL_WET e demais proteções. |
| Dependências | AUT-2A concluída e autorização específica para alterar/compilar firmware e protocolo em ambiente sem placa. |
| Riscos | Divergência C++/JS; uso de memória; filas locais sobrevivendo à suspensão; código antigo aceito como retomada; alterações de inicialização não verificadas em hardware. |
| Testes automatizados futuros | Matriz de boias/sensores, partidas pendentes por capacidade/gap, ON em trânsito, suspensão/heartbeat/reset, retorno MANUAL sem liberar AUTO, pedidos de versão antiga, paridade C++/JS e sketch emulado. |
| Critérios de aceitação | Paridade determinística; nenhuma origem de partida supera a inibição; boot não restaura ON/AUTO por si só; limites e SOIL_WET preservados; tamanhos/recursos dentro do orçamento medido. Sem upload ou abertura serial física. |
| Reversão | Reverter apenas os artefatos de teste/branch da subetapa e manter pares de versões coerentes. Não colocar firmware antigo em operação física como “rollback seguro”; ele não oferece a política nova. Backend antigo não deve habilitar o controlador novo. |

### AUT-2C — Coordenação persistente no backend

| Item | Planejamento |
| --- | --- |
| Objetivo | Centralizar política, prioridade, cancelamento e autoria para todas as entradas. |
| Arquivos envolvidos | `src/services/device-service.js`, `src/device-link.js`, `src/services/scheduler.js`, `src/services/irrigation-demo.js`, controladores/rotas de monitoramento e `server.js`; novos módulos de política/diário propostos; armazenamento operacional existente para eventos, sem migração silenciosa. |
| Alterações necessárias | Barreira antes da fila, cancelamento de trabalhos não enviados, integração com capacidades novas, estado durável e registros por pedido; agendamento impedido em MANUAL/suspensão; perfil operacional explícito; passar autor de OFF/retomada. Reutilização ou evolução mínima de rotas será especificada antes de qualquer mudança. |
| Dependências | Contrato e par controlador/simulador da AUT-2B; desenho de persistência aprovado; autorização específica para mudanças de backend/API que forem demonstradas necessárias. Somente MASTER continua operando. |
| Riscos | Corrida entre reserva e envio; duas filas diferentes; falha de arquivo; múltiplos processos; demo bloqueando parada; perda de autoria. |
| Testes automatizados futuros | Rest/socket/ações humanas do chat no mesmo coordenador; prioridade com lote agendado; cancelamento sem comando extra; escrita interrompida e permissão de disco; reinício com `DB_MODE=memory`; exclusão de CLIENTE; registros com autor e sem segredos. |
| Critérios de aceitação | Nenhuma entrada operacional contorna a política; estado de suspensão é recuperável mesmo em memória; nenhuma partida antiga é reexecutada; bloqueios agendados são registrados uma vez; falha de persistência não aparece como sucesso durável. |
| Reversão | Desativar a integração nova em ambiente isolado, conservando registros e suspensão. Backup/versão de estado antes de conversão; versão desconhecida permanece inibida. Não apagar diário nem retornar a backend antigo que presuma AUTO liberado. Sem alterações em serviços locais em uso sem autorização. |

### AUT-2D — Falhas, reinícios e reconciliação

| Item | Planejamento |
| --- | --- |
| Objetivo | Demonstrar que a garantia continua válida nas falhas, não apenas no caminho de sucesso. |
| Arquivos envolvidos | Coordenador e persistência novos; `src/device-link.js`, `src/serial-transport.js`; modelo/simulador/controlador e harness de emulação; testes de protocolo, serviço e ocorrências. |
| Alterações necessárias | Reconciliação de intenções versus estado aplicado; expiração de autorização antiga; tratamento de ACK perdido/atrasado, frames parciais e reabertura; fluxo explícito de retomada MASTER. Ajustes somente quando falhas demonstrarem necessidade. |
| Dependências | AUT-2B/C integradas e aprovadas em testes sem hardware; relógios e transporte falsos controláveis. |
| Riscos | Sequência reiniciada aceita indevidamente; recuperação que reenvia ON; normalização de sensor liberando suspensão; conflito disco/placa; starvation de comunicação. |
| Testes automatizados futuros | Cortar o fluxo antes/depois de cada gravação/envio/ACK; repetir/resetar processo e placa virtual; desconectar enquanto suspenso/retomando; ACK antigo depois de nova suspensão; reconexão sem dados; lotes concorrentes e duração de filas sob carga controlada. |
| Critérios de aceitação | Incerto nunca vira OFF/sucesso sem evidência; suspensão não some com reboot/heartbeat; retomada antiga não vence suspensão nova; nenhuma duplicação; indicadores de fonte/compatibilidade consistentes; relatório de latência sem promessa de tempo físico. |
| Reversão | Retornar ao último par integrado aprovado em simulação, preservando inibição e journal. Se a versão do registro não for suportada, permanecer indisponível para energização; não migrar política para “liberada” como recuperação. |

### AUT-2E — Interface e regressão do sistema

| Item | Planejamento |
| --- | --- |
| Objetivo | Exibir a política efetiva e a ação global sem remodelar telas aprovadas ou antecipar confirmação. |
| Arquivos envolvidos | `public/maquete.js`, apresentação de estado/histórico e contexto do Assistente somente quando necessário; testes frontend, autenticação, dispositivo, scheduler e regressões anteriores. |
| Alterações necessárias | Ação exata “Suspender automação e desligar todas”; intenção/persistência/ACK/saídas distintas; retomada MASTER; mensagens de espera/recusa/incerteza; origem e perfil aplicado. Tratar controles antigos sem alegar suspensão individual. |
| Dependências | Estados e critérios de evidência estáveis após AUT-2D; autorização específica da integração visual mínima. |
| Riscos | Botão ficar verde antes do ACK; rótulo por bomba esconder efeito global; UI antiga chamar operação incompatível; Assistente usar perfil pessoal como operacional. |
| Testes automatizados futuros | Dois clientes veem a mesma política; um clique/um pedido; MASTER/CLIENTE; CSRF; sessão expirada; perda do SSE do chat não muda política; saída ON durante parada pendente; telemetria vencida e ACK perdido. |
| Critérios de aceitação | Estado desconhecido explícito; nenhuma execução automática pela IA; sem regressão de limites/permissões; avaliação visual/teclado nos dois temas e nas larguras previstas em navegador quando disponível, com limitações documentadas. |
| Reversão | Interface anterior somente se continuar respeitando o bloqueio central/capacidades; controles incompatíveis ficam indisponíveis. Não retirar o coordenador ou interpretar v1 como garantia nova para restaurar um botão. |

## 5. Registro de eventos proposto

Fatos distintos devem permanecer distintos: intenção recebida; recusa de autorização; barreira criada; pedido cancelado antes do envio; envio tentado; ACK aceito/recusado; saída observada; revisão de suspensão confirmada; registro durável confirmado; comunicação perdida; política divergente; retomada autorizada/confirmada.

Um ciclo iniciado por A e interrompido por B tem dois autores, não um autor sobrescrito. Pedido de retomada registra o MASTER que autorizou. Não preencher autoria desconhecida como “automático” sem base. A origem SIMULAÇÃO/HARDWARE acompanha os registros e não pode ser modificada pela troca de transporte silenciosa.

O Assistente poderá explicar esses fatos sanitizados depois; não receberá identidades pessoais e não escolherá retomada, perfil ou exceção a uma trava. Estimativa de consumo continua a existente, sem apresentar tempo/saída como medição de vazão.

## 6. Preparação futura para Arduino — sem execução

Compatibilidade esperada deve ser demonstrada por contrato/paridade, não presumida pela presença de uma porta serial ou pelo nome da placa. O firmware inspecionado é específico de UNO R3/ATmega328P; a placa disponível, driver, firmware instalado e comportamento real da comunicação ainda precisam ser confirmados numa etapa própria.

Evidências mínimas antes de propor validação física supervisionada:

1. Contrato fechado, matriz de compatibilidade e orçamento de mensagens/memória.
2. Testes puros, paridade C++/JS e sketch emulado com retenção/boot/heartbeat e todos os caminhos de comando novos.
3. Relatório de falhas injetadas, com revisão da política preservada e nenhum replay de partida/retomada.
4. Persistência comprovada em reinício de processos e arquivos corrompidos/indisponíveis, sem presumir desligamento físico.
5. Sessão/ACK/estado/perfil rastreáveis, versões identificadas e recusa de combinações incompatíveis.
6. Revisão humana do firmware e das limitações; documentação de interfaces atualizada sem instruções de montagem nesta fase.
7. Autorização separada para qualquer contato com hardware e participação de adulto responsável e profissional qualificado na futura validação supervisionada. Nenhum roteiro de acionamento físico faz parte da AUT-2 aqui planejada.

Software confirma saídas lógicas; não comprova fluxo, contato mecânico ou ausência de defeito físico. Nenhuma parada de software substitui uma medida física de segurança apropriada. Esta documentação não fornece instruções elétricas e não declara o sistema pronto para operação real.

## 7. Riscos e pontos de liberação

| Risco | Barreira planejada |
| --- | --- |
| Fallback atual ao AUTO após falha | Nova inibição local e boot bloqueado, não apenas flag no servidor. |
| Firmware antigo aceito por backend novo | Capacidade/versionamento e recusa de energização incompatível. |
| Stop aceito pelo servidor, mas não chegou à placa | Estado pendente/incerto; política local de comunicação; nenhuma alegação de parada instantânea. |
| ACK atrasado ou retomada antiga | Geração/revisão e frescor comprovados no contrato; sem reenvio automático de ON. |
| Backend em memória e disco indisponível | Política local conservadora; registro degradado explícito e bloqueio de nova energização sem estado confiável. |
| DEMO, socket ou comando legado por fora do fluxo | Inventário de todas as entradas e guarda comum, inclusive no controlador. |
| Mudança de perfil durante ciclo | Referência confirmada, snapshot da decisão e fronteira de aplicação; nada silencioso. |
| Buffers/RAM insuficientes | Orçamento e medição em emulação; não aumentar limites automaticamente. |
| Reversão para versão sem suspensão | Reversão isolada em simulação, estado preservado, combinações incompatíveis sem atuação. |
| Percepção falsa de validação física | Relatórios distinguem teste puro, simulador, emulação e hardware; último permanece não validado. |

Nenhuma subetapa parcial autoriza implantação no servidor em uso, migração, abertura serial, alteração real de `.env` ou substituição de firmware físico. Cada uma deve entregar diff, testes, limitações e reversão para aprovação antes da próxima.

## 8. Primeira subetapa recomendada e verificação desta entrega

**Recomendar autorização somente da AUT-2A.** Entrega esperada dessa futura subetapa: contrato mínimo versionado, representação de estados, matriz de compatibilidade, estratégia de persistência/frescor e testes determinísticos isolados, sem integrar novo comportamento operacional. Se o contrato não couber nos recursos disponíveis ou deixar garantia essencial sem solução, revisar o desenho antes da AUT-2B.

Verificação presente: inspeção estática e conferência documental. Nenhum teste de aplicação/emulação, comando de bomba, API operacional, acesso ao MySQL, execução do Ollama, enumeração/abertura serial, upload ou teste físico realizado. Os arquivos e módulos propostos não foram criados.

Somente `docs/ESPECIFICACAO-AUT-1.md` foi atualizado e este plano criado. Sem commits. A implementação continua aguardando autorização do usuário.
