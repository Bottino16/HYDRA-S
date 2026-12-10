# AUT-1 — Estados e regras operacionais do HYDRA-S

Data: 02/12/2026. Versão documental: 1.1 — decisões registradas após aprovação final do usuário.

**Status: decisões funcionais APROVADAS; implementação NÃO AUTORIZADA nesta entrega.** D07 está aprovada como diretriz de planejamento; D08 é uma regra provisória aprovada.

A aprovação final da AUT-1 confirma as decisões da seção 12. A autorização atual permite atualizar esta documentação e planejar a AUT-2, sem modificar código operacional, firmware, protocolo, banco, APIs ou permissões. A implementação depende de autorização posterior. O sistema permanece exclusivamente em SIMULAÇÃO, com firmware NÃO VALIDADO fisicamente.

## 1. Escopo, termos e evidências

Esta especificação trata de modo AUTO/MANUAL, suspensão, pedidos manuais, agendamentos, reconciliação de estado e rastreabilidade. Não define novas doses de irrigação, calibrações ou limites físicos.

- `u`: umidade relativa do sensor de solo, válida e recente; não é teor volumétrico nem capacidade de campo.
- `L = dry`: limiar de início. `H = wet`: limiar superior de parada/bloqueio. Faixas: `u < L`, `L <= u < H`, `u >= H`.
- No backend atual, ao aplicar um perfil: `L = limite configurado`, `H = min(100, L + 15)`. Essa relação está documentada, não alterada ou validada agronomicamente por esta etapa.
- “Saída ligada/desligada confirmada” significa estado lógico informado pelo controlador. Não comprova movimento da bomba, abertura mecânica do relé ou vazão.
- “Pendente”, “recusado” e “desconhecido” são estados diferentes; timeout não significa NACK e não comprova desligamento.
- “Suspensão” impede novas decisões automáticas no escopo definido. Não desativa travas nem equivale a corte de energia. Uma nova operação MANUAL pode ser solicitada durante suspensão, se expressamente autorizada e segura.
- “Época operacional” é um identificador conceitual para separar conexões/reinícios/barreiras de parada. Não é um campo já existente no protocolo.

### 1.1 Fontes do comportamento atual

| Origem no repositório | Evidência relevante |
| --- | --- |
| `firmware/sda/Control.h` | Modo global, histerese, SOIL_WET em ambos os modos, retorno ao AUTO por heartbeat, desligamento na troca de modo. |
| `firmware/sda/Config.h` | Constantes atuais de retenção, ciclos, intervalos, simultaneidade e validade dos sensores. |
| `firmware/sda/sda.ino`, `Protocol.h` | Comandos existentes, ACK com saídas/modo, sequência, checksum e telemetria. |
| `src/pump-control.js`, `src/simulated-board.js` | Espelho do controle e transporte virtual. |
| `src/device-link.js`, `src/serial-transport.js` | Fila, correlação de ACK, timeout, conexão e dados vencidos. |
| `src/services/device-service.js` | Serialização dos trabalhos, troca para MANUAL, perfil operacional atual e execução agendada. |
| `src/services/scheduler.js` | Ocorrências por perfil/dia do mês, reserva e prevenção de duplicidade. |
| `src/db/operational-store.js` | Acionamentos, ocorrências, motivos, estimativa e recuperação após reinício. |
| `src/routes/monitoring-routes.js`, `src/controllers/monitoring-controller.js`, `server.js` | Permissões, rotas, sessão/CSRF e propagação atual do autor. |
| `src/assistant/context.js`, `service.js`, `prompt.js` | Perfil informado ao Assistente e proibição de comandos autônomos pela IA. |
| `public/maquete.js` | Solicitação e apresentação de confirmação/erro. |

### 1.2 Lacunas confirmadas — não resolvidas por este documento

1. A fila atual não dá prioridade especial à parada.
2. `prepareManual()` troca o modo global e pode desligar as três saídas antes do pedido específico.
3. MANUAL não suspende o scheduler. Uma ocorrência pode solicitar B3 nesse modo.
4. O firmware inicia em AUTO, retém partidas por 5 s e pode operar depois conforme sensores/travas; MANUAL sem heartbeat válido retorna ao AUTO após 10 s.
5. Não há suspensão persistente e confirmada no controlador. Um bloqueio somente no servidor não impede o AUTO local.
6. O ACK atual informa comando, resultado, código, saídas e modo; não confirma versão de suspensão ou perfil operacional. Telemetria não contém o identificador do comando causador.
7. Autor de início manual pode ser registrado; autor da parada/troca de modo não é auditado de forma completa e uniforme.
8. O perfil usado pelo AUTO, o do agendamento e o do usuário do Assistente podem divergir.

## 2. Modelo de estados ortogonais proposto

Os eixos abaixo coexistem. Não devem ser reduzidos a uma única variável “bomba ligada”. Os nomes são conceituais, não novos campos de API autorizados.

| Eixo | Estados propostos | Regra de interpretação |
| --- | --- | --- |
| Modo solicitado | NÃO DEFINIDO, AUTO, MANUAL | Intenção autenticada. Não muda o modo confirmado antes da evidência correspondente. |
| Modo confirmado | DESCONHECIDO, AUTO, MANUAL | Resultado válido e vigente do controlador. Ao vencer a evidência, o modo atual fica desconhecido; o último modo conhecido pode constar somente no histórico. |
| Política automática desejada | LIBERAR, SUSPENDER | Intenção da instalação, com escopo e autor. Persistência é requisito futuro. |
| Política automática confirmada | NÃO CONFIRMADA, LIBERADA, SUSPENSA | SUSPENSA exige futura evidência de inibição no controlador. O protocolo atual não basta para provar essa propriedade duradoura. |
| Elegibilidade automática | INDISPONÍVEL, SEM DEMANDA, COM DEMANDA, BLOQUEADA | Derivada de modo, suspensão, sensores, perfil e travas. LIBERADA não significa que alguma bomba deva ligar. |
| Comunicação | SEM DADOS, CONECTANDO, RECENTE, VENCIDA/FALHA | Porta aberta não significa telemetria válida. Reconexão não autoriza partidas. Detalhamento de CONECTANDO/FALHA exige evolução posterior. |
| Retomada | NÃO SOLICITADA, SOLICITADA, AUTORIZADA PENDENTE, CONFIRMADA, RECUSADA/INCERTA | Autorização é etapa anterior à confirmação do controlador; não remove suspensão de forma otimista. |
| Cada saída | DESCONHECIDA, DESLIGADA CONFIRMADA, LIGADA CONFIRMADA | Sempre acompanhada de fonte, geração e instante da evidência. Nunca inferir de botão, desenho, HTTP 200 ou intenção. |

**AUTOMAÇÃO ATIVA** é um estado derivado: AUTO confirmado, política LIBERADA confirmada e referências necessárias reconciliadas. Pode estar sem demanda ou impedida de ligar por uma trava; não significa bomba ligada. **AUTOMAÇÃO SUSPENSA** exige política SUSPENSA confirmada no escopo. Se existe apenas a intenção SUSPENDER, apresentar **SUSPENSÃO PENDENTE**, sem prometer inibição local. MANUAL confirmado, isoladamente, não comprova essa suspensão duradoura no firmware atual.

### 2.1 Ciclo de vida de cada pedido

| Estado | Evidência necessária | O que não permite concluir |
| --- | --- | --- |
| SOLICITADO | Ação explícita recebida, com identidade e escopo. | Que foi autorizado ou transmitido. |
| RECUSADO NA ADMISSÃO | Sessão, autorização, parâmetros ou política recusam antes do envio. | Que houve NACK da placa. |
| EM FILA | Pedido admitido, aguardando canal/arbitragem. | Que foi enviado ou executado. |
| ENVIADO / AGUARDANDO ACK | Escrita solicitada ao transporte e correlação registrada. | Que a placa recebeu ou mudou a saída. |
| ACEITO PENDENTE | ACK positivo válido, mas saída desejada ainda não está confirmada; por exemplo, espera por capacidade/intervalo. | Que a bomba ligou. Deve haver acompanhamento da espera, sem prometer resultado futuro. |
| COMANDO ACEITO / ESTADO CORRESPONDENTE CONFIRMADO | ACK positivo correlacionado e estado correspondente válido, no próprio ACK ou em telemetria posterior consistente. | Funcionamento mecânico, vazão ou causalidade exclusiva de uma telemetria sem identificador de comando. |
| RECUSADO PELO CONTROLADOR | ACK negativo correlacionado, com motivo. | Desligamento geral ou estado das outras bombas além das saídas explicitamente informadas. |
| CANCELADO ANTES DO ENVIO | Prova de remoção da fila antes de transmissão. | Que uma saída anteriormente ligada desligou. |
| RESULTADO INCERTO | Timeout, perda de conexão, reinício ou evidência insuficiente após possível transmissão. | Que o comando falhou, foi recusado ou deixou a bomba desligada. |

Regras adicionais:

- ACK positivo com saídas ainda desligadas não confirma uma ligação. ACK positivo de parada com saída ainda ligada não confirma desligamento.
- ACK atrasado de uma geração encerrada não conclui pedido da geração atual. Uma indicação válida de saída ligada não deve ser escondida só porque a intenção agora é parar.
- Se o ACK se perder e uma telemetria posterior mostrar a saída desligada, pode-se confirmar **o estado observado**, com seu instante. O resultado do pedido continua sem ACK; não atribuir o desligamento com certeza àquele comando.
- ACK não renova a idade das leituras dos sensores. Critérios de validade de dados permanecem separados da confirmação do pedido.
- Comandos de modo, limiares e suspensão não devem ser considerados aplicados apenas porque o servidor os colocou em fila.

## 3. Diagrama conceitual de transições

O diagrama descreve o alvo funcional APROVADO de suspensão global, **ainda não implementado**. “CONF.” exige as evidências da seção 2. Não descreve o comportamento atual de perda de heartbeat.

```mermaid
stateDiagram-v2
    [*] --> Reconciliacao
    Reconciliacao: Estado atual não confirmado\nsem autorização de partida por recuperação
    Auto: AUTO confirmado\nautomação liberada, travas ativas
    Parada: Interrupção aceita\nsuspender novas partidas e solicitar OFF
    Manual: MANUAL e suspensão confirmados\nsem demanda automática
    PedidoManual: Solicitação manual pendente\nsem antecipar estado da saída
    OperacaoManual: Saída manual confirmada\nsuspensão automática mantida
    Retomada: Retomada explicitamente autorizada\naguarda reconciliação e confirmação
    Incerto: Comunicação ou efeito incerto\nintenção de suspensão mantida

    Reconciliacao --> Manual: política suspensa reconciliada e CONF.
    Reconciliacao --> Retomada: autorização explícita, sem reutilizar pedidos antigos
    Auto --> Parada: interrupção autorizada no escopo informado
    Parada --> Manual: suspensão e desligamento CONF.
    Parada --> Incerto: falha, reinício ou ACK insuficiente
    Manual --> PedidoManual: nova solicitação autorizada
    PedidoManual --> OperacaoManual: ACK e saída correspondente CONF.
    PedidoManual --> Manual: recusa ou cancelamento comprovado
    PedidoManual --> Incerto: efeito não confirmado
    OperacaoManual --> Manual: desligamento ou fim confirmado
    OperacaoManual --> Incerto: evidência perdida
    Manual --> Retomada: pedido explícito de retomar AUTO
    Retomada --> Auto: perfil e política reconciliados, modo e liberação CONF.
    Retomada --> Manual: recusa sem efeito e suspensão ainda confirmada
    Retomada --> Incerto: resultado ambíguo
    Auto --> Incerto: perda de evidência
    Manual --> Incerto: perda de evidência
    Incerto --> Reconciliacao: conexão restabelecida ou reinício
```

O estado de uma saída é separado: durante “Parada” ela pode continuar LIGADA CONFIRMADA ou se tornar DESCONHECIDA. “Parada solicitada” nunca equivale a “desligada”.

## 4. Interrupção, suspensão e retomada

### 4.1 Interrupção manual desejada

1. Autenticar e verificar autorização do pedido. Registrar autor, escopo e instante; não registrar segredos.
2. Estabelecer uma barreira lógica para novas partidas automáticas no escopo antes de aguardar a fila. Isso confirma apenas a intenção no servidor, não suspensão na placa.
3. Cancelar partidas ainda não transmitidas e invalidar sua autorização antiga. Preservar identificação e motivo do cancelamento.
4. Priorizar a transmissão de parada/inibição assim que o canal permitir. Não é possível desfazer uma transmissão já em curso; uma partida em trânsito exige reconciliação e solicitação subsequente de OFF.
5. Não depender de sensores saudáveis para decidir que uma saída deve desligar. Sensores/travas continuam obrigatórios para energização. Não dispensar autenticação de pedidos humanos por chamar a ação de “parada”. As proteções locais atuam independentemente da sessão.
6. Confirmar separadamente: pedido aceito, suspensão efetivamente conhecida e estado OFF das saídas afetadas.
7. Em falha/timeout, manter a intenção de suspensão, alertar sobre estado desconhecido e não reenviar automaticamente o pedido de ligar anterior.
8. Não retirar uma suspensão por logout do solicitante, passagem de tempo, edição de perfil ou conclusão de outro trabalho. Retomada requer nova autorização explícita.

Se a gravação de auditoria falhar, isso deve ser sinalizado e recuperado sem inventar registro persistido. A persistência indisponível não deve se transformar em pré-requisito que atrase uma ação local de proteção. Estratégia de registro degradado depende de desenho posterior.

### 4.2 Retomada desejada

Exige autorização válida, escopo explícito, nova reconciliação de geração, perfil operacional identificado, ausência de comandos antigos reutilizáveis e confirmação do controlador. Leituras exigidas precisam estar válidas para qualquer partida.

A liberação não apaga cooldown, duração máxima, histerese, limite de partidas ou qualquer outra trava. Pode haver AUTO liberado sem demanda ou com demanda bloqueada. A UI deve dizer “AUTO retomado; partidas sujeitas às condições e travas”, sem prometer ligação.

Após uma interrupção ou recuperação incerta, a política APROVADA exige retomada explicitamente autorizada e confirmação das condições necessárias; não permite apresentar dados insuficientes como estado confirmado nem executar agendamentos perdidos em lote. A implementação dessa política ainda depende de autorização.

### 4.3 Suspensão global versus individual

| Critério | Global | Individual por bomba |
| --- | --- | --- |
| Escopo | Suspende demandas automáticas das três bombas; recomenda-se desligamento das três saídas na ação global. | Suspende somente a demanda da bomba indicada; as demais podem continuar sujeitas às próprias regras. |
| Vantagem | Política mais simples de explicar, reconciliar e testar; próxima do modo global existente. | Mantém captação/transferência independentes de uma interrupção na irrigação. |
| Risco | Interrompe serviços não pretendidos se a UI disser apenas “parar B3”. Não pode ser efeito oculto. | Há dependências entre reservatórios e bombas; filas e retomadas podem afetar etapas posteriores do circuito. |
| Compatibilidade atual | `setMode(MANUAL)` já limpa pedidos/desliga saídas, mas não cria uma suspensão duradoura nem impede scheduler/retorno ao AUTO. Compatibilidade apenas parcial. | Firmware atual não oferece AUTO/MANUAL ou suspensão individual. Não pode ser obtida de forma confiável só com uma mudança visual. |
| Dependências futuras | Estado de inibição reconhecido localmente, reconciliação, rastreabilidade, política de reinício e heartbeat. | Todas as dependências globais mais máscara de inibição por bomba, arbitragem de recursos e testes cruzados. |
| Interface | Ação com o nome APROVADO “Suspender automação e desligar todas”, com alcance informado antes do uso; não acrescentar confirmação tardia que impeça a prioridade da parada. | Informar alvo e quais etapas continuam automáticas; mostrar separadamente cada suspensão. |
| Teste decisivo | Nenhuma das três pode partir automaticamente enquanto suspensa, inclusive após recuperação. | A bomba suspensa não parte; as demais não contornam disponibilidade, simultaneidade ou dependências hidráulicas. |

**D01 APROVADA:** começar pela suspensão global, sob a ação “Suspender automação e desligar todas”. Ela impede novos acionamentos automáticos e solicita OFF das três saídas; não comprova parada física instantânea. Após suspensão confirmada, novos pedidos manuais autorizados podem ser avaliados, preservando as proteções. Suspensão individual permanece somente planejada para versão futura.

## 5. Prioridades propostas

Prioridade não elimina guardas de segurança, não interrompe magicamente bytes já enviados e não autoriza uma conta sem permissão.

| Classe | Tratamento proposto | Observação |
| --- | --- | --- |
| P0 — Proteção local obrigatória | Pode impedir energização e desligar a saída independentemente do servidor. | É uma regra do controlador, não somente um item de fila. |
| P1 — Parada/inibição aceita | Prevalece sobre partidas ainda não enviadas no mesmo escopo. | Não aguarda tarefas de baixa prioridade se houver forma segura de adiar/cancelá-las. |
| P2 — Reconciliação e comunicação essencial | ACKs, verificação de estado e heartbeat devem ter atendimento limitado e definido. | Não deixar heartbeat disparar retorno imprevisto ao AUTO por starvation. Prioridade de parada exige revisão desse comportamento atual. |
| P3 — Retomada autorizada | Só pode liberar após conciliar suspensão, geração e comandos anteriores. | Não vence uma parada concorrente pendente ou não resolvida. |
| P4 — Partida manual autorizada | Admitida apenas em contexto manual reconciliado, com todas as travas. | Não pode ultrapassar uma barreira de parada anterior; após suspensão confirmada, uma nova solicitação manual explícita pode ser avaliada. |
| P5 — Ocorrência agendada | Demanda automática admitida somente pela política escolhida e perfil correspondente. | Não deve ultrapassar MANUAL/suspensão ou partida já ocupando B3. |
| P6 — Demanda AUTO por sensores | Avaliada localmente conforme política liberada, perfil e sensores válidos. | Não é hoje um pedido da fila Node.js. A precedência distribuída precisa ser garantida no controlador. |
| P7 — Configuração e manutenção | Aplicadas em fronteira operacional apropriada. | Mudança de limiar/perfil não deve liberar implicitamente pedido cancelado ou alterar silenciosamente o perfil de um ciclo. |

Entre pedidos da mesma classe, utilizar ordenação determinística e identificação única. Parada vence partida concorrente ainda não enviada. Uma retomada concorrente deve ser recusada/adiada até resolver a interrupção. Reenvio/idempotência futuros precisam especificação própria; não presumir execução única pelo simples uso de sequência serial.

## 6. Matriz de comportamento proposta

As tabelas 6.1 e 6.2 compartilham IDs e formam uma única matriz. A 6.1 contém estado inicial, solicitação, decisão e proteções; a 6.2 contém confirmação, recuperação e apresentação. Não são testes executados.

### 6.1 Admissão e decisão

| ID | Estado inicial | Solicitação/demanda | Decisão desejada | Proteções aplicáveis |
| --- | --- | --- | --- | --- |
| M01 | AUTO confirmado/liberado; B3 OFF; `u < L` | Demanda do solo | Avaliar partida automática; ligar somente quando admitida pelo controlador. | Todas as guardas de B3 e recursos compartilhados. |
| M02 | AUTO confirmado; `u >= H` | Demanda inexistente ou irrigação em curso | Não iniciar; interromper B3 se estava ligada. | SOIL_WET permanece obrigatório. |
| M03 | AUTO confirmado; `L <= u < H` | Avaliação do solo | Preservar a histerese: não iniciar um ciclo novo se a memória não demandava irrigação; ciclo já demandado pode continuar até condição de parada. | Demais guardas e limite de ciclo continuam. |
| M04 | MANUAL e suspensão automática confirmados; `u < L` | Usuário autorizado solicita B3 ON com duração válida | Avaliar somente esse pedido manual; não liberar automação. | Sensores, água na origem, duração, cooldown, simultaneidade e gap. |
| M05 | MANUAL confirmado; `L <= u < H` | Usuário autorizado solicita B3 ON | Mostrar aviso agronômico e avaliar pelo caminho manual existente, sem alterar limiares para obter aceitação. | Todas as guardas; ausência de recomendação automática não cria uma nova trava. |
| M06 | MANUAL confirmado; `u >= H`, inclusive igualdade | Usuário solicita B3 ON | Recusar por SOIL_WET. Se B3 já estava ligada, aplicar parada local. | Bloqueio atual preservado. |
| M07 | AUTO; B3 ligada ou partida em trânsito | Interrupção manual autorizada | Aplicar barreira e priorizar OFF/inibição no escopo aprovado. Na referência global, informar que as três saídas serão afetadas. | Autorização; nenhuma nova partida contorna a barreira. Não aguardar sensores bons para desejar OFF. |
| M08 | MANUAL confirmado | Ocorre agendamento | Regra APROVADA: não iniciar automaticamente. Registrar ocorrência impedida pelo modo manual, sem execução automática posterior. | Autorização/origem, política de modo e reserva única. Difere do código atual; implementação pendente. |
| M09 | Automação suspensa ou suspensão ainda não confirmada | Ocorre agendamento | Não iniciar. Registrar impedimento; a falta de confirmação da suspensão não autoriza partidas no servidor. | Política de suspensão e unicidade. Garantia no controlador exige evolução futura. |
| M10 | Suspensão desejada/confirmada anteriormente | Reinício do backend, da placa ou de ambos | Iniciar reconciliação; não restaurar pedidos antigos ou liberar AUTO implicitamente. | Estado local de inibição/boot seguro futuro, geração e persistência reconciliadas. Incompatível com garantia completa no firmware atual. |
| M11 | Qualquer modo, com ou sem pedido em trânsito | Perda de comunicação, telemetria vencida ou ACK perdido | Bloquear novas partidas pelo servidor; manter intenção de suspensão quando existente; tratar efeito pendente como incerto. | Validade temporal e política local de falha. Comportamento físico depende do controlador; não presumir OFF. |
| M12 | Qualquer modo | Dados exigidos inválidos, ausentes ou contraditórios | Impedir partida das bombas afetadas e respeitar desligamentos locais. Um sensor não relacionado não deve receber causa inventada por inferência da máscara global. | Mapeamento atual de sensores por bomba; DHT atual é exigido pelas três. |
| M13 | Qualquer modo | Origem da bomba sem água | Bloquear/interromper a bomba correspondente. | RIVER_DRY, boia mínima de origem e demais condições efetivamente aplicáveis. |
| M14 | Há fila e pedidos concorrentes | ON/ON, OFF/ON ou retomada/OFF | Resolver deterministicamente: parada vence partidas anteriores não enviadas; ligações compatíveis aguardam recursos, sem ultrapassar barreiras. | Fila, validade, simultaneidade, gap, cooldown e duração. |
| M15 | AUTO liberado, perfil operacional conciliado | Agendamento elegível e `u < L` | Tratar como solicitação automática condicionada; avaliar sensores, perfil e proteções; não duplicar ciclo já ativo. Não trocar silenciosamente a semântica do modo. | Reserva, perfil e guardas. Duração é teto, não obrigação de permanecer ligada. O contrato técnico futuro depende da AUT-2A. |
| M16 | Modo/saídas atuais desconhecidos | Pedido de retomar AUTO ou ligar manualmente | Não apresentar liberação/ligação como confirmada; exigir reconciliação antes de admitir energização. | Autorização, origem da evidência, geração, perfil e sensores. |
| M17 | Suspensão confirmada; dados e perfil reconciliados | Retomada explícita autorizada | Solicitar liberação/AUTO; só concluir retomada após evidência correspondente. Recalcular demandas, sem replay. | Todas as travas continuam, inclusive cooldown; liberação não garante partida. |
| M18 | Qualquer modo | Pedido humano sem permissão ou com sessão inválida | Recusar antes da transmissão. Proteções autônomas locais continuam podendo desligar. | Sessão, CSRF, autorização e escopo existentes/futuros aprovados. |

### 6.2 Evidência, recuperação e informação ao usuário

| ID | Estado confirmado ou desconhecido | Após reconexão/reinício | Informação esperada |
| --- | --- | --- | --- |
| M01 | Saída só é ON quando recebida evidência válida; espera é pendência. | Não reenviar o pedido antigo; reconciliar política e demanda atual. | “Demanda de irrigação”; depois “Saída ligada confirmada” ou motivo de espera/bloqueio. |
| M02 | OFF somente pela informação correspondente; sem comunicação, atual desconhecido. | Reavaliar leituras atuais e política; nunca preservar uma leitura úmida vencida como atual. | “Solo atingiu wet; irrigação bloqueada/interrompida”, somente se esse motivo for comprovado. |
| M03 | Estado conhecido apenas por evidência; regra não determina por si só ON/OFF. | Reconstruir estado/memória conforme política aprovada; não inventar continuidade de ciclo. | “Faixa de histerese; decisão depende do estado do ciclo e das travas”. |
| M04 | ACK aceito pode ainda estar pendente; confirmação de ON é distinta. | Não restaurar operação manual antiga; reconciliar e exigir nova solicitação. | “Pedido manual em análise/fila”, resultado e tempo máximo autorizado. |
| M05 | Igual a M04; aviso não confirma execução. | Nenhuma repetição automática da autorização anterior. | “Solo acima do limiar de início; irrigação pode ser desnecessária. As travas permanecem obrigatórias”. |
| M06 | NACK/código confirma recusa do pedido; a saída exige sua própria evidência. | Preservar SOIL_WET e reavaliar somente dados válidos. | “Bloqueado: solo igual/acima de wet”; não dizer que um aviso foi ignorado. |
| M07 | Durante parada pode haver saída ON confirmada ou desconhecida. Só declarar OFF/suspensão com evidências próprias. | Intenção de suspensão permanece; reconciliação não pode liberar automaticamente. | “Parada solicitada — aguardando confirmação”; se necessário, “Não foi possível confirmar o desligamento”. |
| M08 | Nenhuma execução atribuída à ocorrência impedida. | Ocorrência não é repetida no mesmo minuto nem recuperada automaticamente. | “Agendamento não executado: operação manual”. |
| M09 | Intenção local bloqueia envio; suspensão física pode continuar não confirmada. | Reconciliar inibição; não executar ocorrências perdidas. | “Agendamento impedido por suspensão”; mostrar se a confirmação no controlador falta. |
| M10 | Estado após boot é desconhecido até receber dados; não copiar estado anterior como atual. | Reconciliar política persistida, versão, modo e saídas; conflito mantém energização indisponível até resolução. | “Reinício detectado; retomada automática não autorizada”; garantia só após futura implementação local. |
| M11 | Pedido pode ter sido executado mesmo sem ACK. Telemetria posterior confirma estado observado, não autoria causal do comando. | Não restaurar fila antiga; preservar suspensão desejada, reconciliar. | “Comunicação indisponível/resultado incerto”; último estado conhecido separado do atual. |
| M12 | Sensores ficam indisponíveis, não zero; OFF não é presumido. | Exigir novas leituras válidas; correção do sensor não remove suspensão manual. | Sensor/condição identificável ou “Falha reportada pelo controlador; causa específica não confirmada”. |
| M13 | Motivo de bloqueio pode ser conhecido sem provar que a saída física desligou. | Reavaliar presença de água e intenção; não repetir partida cancelada. | “Sem água na origem da bomba X”, quando comprovado por dado/motivo. |
| M14 | Resultado individual por pedido; nunca um único “sucesso” para toda a fila. | Descartar autorizações antigas de partida e reconciliar o que pode ter sido transmitido. | Ordem, pendência, cancelamento comprovado ou resultado incerto por pedido. |
| M15 | Reserva/aceitação não confirma ligação; tratar saída e prazo separadamente. | Sem duplicidade nem execução atrasada por retomada. | Perfil/ocorrência identificados, resultado e motivo real. |
| M16 | Modo, suspensão e saídas não são deduzidos do desejo do usuário. | Uma nova conexão inicia reconciliação, não uma liberação. | “Estado não confirmado; aguarde reconciliação”. |
| M17 | AUTO/liberação somente após confirmação; bomba pode continuar OFF por falta de demanda ou trava. | Outro reinício invalida a conclusão anterior como estado atual. | “Retomada autorizada, aguardando controlador”; depois situação confirmada e eventuais bloqueios. |
| M18 | Recusa na autorização não é NACK de hardware. | Não reaproveitar pedido recusado; nova sessão/permissão não o executa automaticamente. | “Operação não autorizada”, sem prometer alteração da saída. |

## 7. Recomendações, autorização e travas preservadas

### 7.1 Avisos agronômicos

Solo entre L e H pode justificar aviso de irrigação possivelmente desnecessária; recomendações sobre economia e cultura devem reconhecer calibração, incerteza e simulação. Perfil não é medição. Clima ou texto da IA não pode liberar comandos, superar bloqueios ou fornecer confirmação de estado.

### 7.2 Autorização

**D04 APROVADA:** somente MASTER/CLIENTE continuam existindo. Nesta etapa o controle operacional permanece exclusivo MASTER, incluindo retomada da automação. Permissões individuais para CLIENTES ficam planejadas para o futuro, sem concessão nesta entrega. Configurar perfil não equivale a autorizar comando de bomba.

Uma suspensão aceita não deve desaparecer quando a sessão do autor expirar. Novos pedidos humanos continuam exigindo autenticação; ações locais de proteção do controlador não dependem de login.

### 7.3 Proteções que não podem ser reduzidas por esta proposta

- Estado seguro inicial e retenção de partida; sensores exigidos por bomba e checagem de contradições.
- Fonte de água, destino cheio, condição do ultrassônico e boias aplicáveis.
- SOIL_WET para B3 em **u >= H**, tanto AUTO quanto MANUAL.
- Máximo por ciclo, intervalo mínimo entre ciclos, intervalo global entre partidas e limite simultâneo.
- Sequência, checksum, validade de ACK/estado, recusa de dados corrompidos e indisponibilidade de leituras vencidas.
- Falta de confirmação não autoriza afirmar que a saída está desligada.

As constantes atuais continuam intocadas: ciclos de 120/120/60 s, intervalo mínimo de 30 s por bomba, gap de 2 s e uma bomba simultânea em `Config.h`. Valores documentados não são validação de fonte, corrente ou hidráulica.

### 7.4 Solicitação manual acima de H — avaliação futura separada

**D08 APROVADA PROVISORIAMENTE:** manter SOIL_WET sem remoção ou flexibilização. Execução manual em `u >= H` não está autorizada. O estudo posterior de maior liberdade manual permanece separado. Antes de reclassificar o bloqueio seria necessário: justificar agronomicamente a mudança; confirmar calibração e significado da leitura; avaliar excesso de água/drenagem; estabelecer proteções independentes e limites de exposição; revisar comportamento de sensores/falhas; definir autorização e rastreabilidade; testar simulador e firmware; depois validar de forma supervisionada. Nenhum ensaio físico ou instrução de montagem é autorizado nesta entrega.

Aviso, confirmação humana, aumento de limiares ou solicitação ao Ollama não constituem justificativa para contornar SOIL_WET. Nenhum comando de exceção é criado ou aprovado aqui.

## 8. Perfil operacional como fonte de verdade

### 8.1 Divergência atual

O serviço procura o primeiro MASTER ativo e usa seu perfil selecionado para limiares globais. Uma ocorrência pode aplicar outro perfil desse MASTER; o fluxo agendado entra em MANUAL e não possui retorno explícito ao AUTO ao terminar. O Assistente seleciona o perfil do usuário que pergunta, que pode não ser o efetivamente aplicado.

### 8.2 Proposta de referência operacional

Definir conceitualmente uma referência por instalação com: ID e revisão do perfil, L/H efetivos, origem da ativação, instante, autoridade responsável e estado de aplicação (solicitada/confirmada/desconhecida). Esses dados não existem todos hoje e não são novo contrato de API nesta entrega.

Diretriz D05 APROVADA: uma referência operacional explícita e confirmada deve ser consistente para AUTO, agendamentos e Assistente. Os detalhes de contrato abaixo orientam o planejamento, sem criar campos ou alterar permissões nesta entrega:

1. O perfil selecionado na interface de uma conta é distinto do perfil **operacional aplicado**. Não promover silenciosamente um ao outro.
2. Definir explicitamente o responsável operacional da instalação; não depender da ordem de MASTERs no array. Não criar novo papel de usuário.
3. Cada decisão/ciclo utiliza um snapshot imutável do perfil e dos limiares. Edições posteriores não reescrevem o motivo de uma decisão passada.
4. Alteração do perfil aplicado deve ter fronteira operacional e confirmação apropriadas. Não modificar silenciosamente limites de um ciclo para liberar um pedido anteriormente bloqueado.
5. UI, scheduler e Assistente consomem a mesma referência operacional. Perfil pessoal pode ser mostrado separadamente como contexto do usuário, sem atribuir a ele a decisão da instalação.
6. Sem prova de aplicação dos limiares, informar “perfil solicitado, aplicação não confirmada”. O ACK atual não carrega revisão do perfil nem telemetria com os limiares; a rastreabilidade completa exige evolução aprovada.
7. Enviar ao Assistente dados técnicos sanitizados da decisão, sem identidade pessoal, credenciais ou liberdade para executar comandos. A IA explica uma decisão registrada; não inventa sua causa.

### 8.3 Agendamento inteligente aprovado; contrato técnico ainda por projetar

**D05 APROVADA:** nenhuma seleção individual pode alterar silenciosamente os parâmetros ativos. Como tratamento conservador a detalhar na AUT-2A, uma referência divergente ou não confirmada não deve autorizar energização ou aplicação implícita de outro perfil; registrar o impedimento e solicitar resolução ao MASTER.

Perfil temporário por ocorrência não faz parte da primeira implementação planejada. Permanece alternativa futura sujeita a projeto e aprovação específicos, sem alterar um ciclo manual ou romper suspensão.

**D06 APROVADA:** a ocorrência é uma solicitação automática condicionada, não uma janela de permissão nem uma obrigação de irrigar. No horário, avaliar sensores, referência operacional e proteções; não duplicar uma irrigação ativa. A duração é limite máximo. **D02 APROVADA:** MANUAL/suspensão impedem disparo e ocorrências impedidas são registradas, sem execução acumulada na retomada. O firmware atual recebe partidas explícitas em MANUAL; o novo mecanismo técnico para executar a semântica aprovada mantendo a distinção dos modos será projetado na AUT-2A, sem modificar o protocolo agora.

## 9. Reconexão, reinício, auditoria e limitações físicas

Na política alvo, servidor e controlador precisam reconciliar intenção persistida, estado confirmado e geração. A suspensão não pode depender apenas de memória RAM do servidor, de continuar enviando MANUAL periodicamente ou de uma sessão aberta. Em caso de conflito/ausência de prova, não concluir que a automação está liberada.

O firmware atual não garante essa política: pode voltar ao AUTO por heartbeat/reinício. Portanto, esta AUT-1 **não declara que uma parada atual ficará retida após falha**. Persistência, boot, watchdog e retomada precisam projeto específico aprovado, preservando as demais proteções. Não definir detalhes elétricos ou gravar firmware nesta fase.

**D03 APROVADA:** perda de comunicação/reinício não cancelam suspensão manual. Estado ou política não confirmados não podem autorizar religamento inesperado; a retomada exige autorização explícita e condições confirmadas. AUTO habilitado continua sendo o modo principal. Uma política de AUTO autônomo offline fica para avaliação separada e não é aprovada aqui. A recuperação conservadora pode reduzir disponibilidade e exigir intervenção humana; não prova que o controlador atual tenha parado enquanto o servidor estava sem comunicação.

Rastreabilidade futura por pedido deve distinguir: autor/identificador interno, origem (manual/sensor/agendamento/proteção), alvo e escopo, instantes, perfil/revisão, evidências relevantes, motivo determinístico, geração, correlação de ACK, cancelamento comprovado, resultado incerto e eventual retomada. Uma parada tem seu próprio autor; não sobrescrever apenas o autor do início do ciclo. Estrutura de persistência e migrações ainda dependem de aprovação.

Um evento deve diferenciar “registrado em memória” de “persistido”; falha do banco não confirma registro durável. Reconciliação não deve reenviar uma partida só porque o último registro dizia “pendente”.

O software conhece saídas comandadas. Sem instrumentação apropriada não confirma contato do relé, corrente ou vazão. Parada de software não substitui isolamento elétrico de segurança. Ensaios físicos futuros exigem autorização própria, supervisão e conferência da montagem; não são parte da AUT-1.

## 10. Arquivos candidatos a mudanças futuras — não alterados

| Etapa/área | Arquivos/componentes candidatos | Dependência de aprovação |
| --- | --- | --- |
| Estado e arbitragem no backend | `src/services/device-service.js`, `src/device-link.js` | Prioridade, barreiras, cancelamento, reconciliação e representação de estado. |
| Controle e transporte | `firmware/sda/Control.h`, `Protocol.h`, `sda.ino`, `src/protocol.js`, `src/pump-control.js`, `src/simulated-board.js` | Política local de suspensão/retomada, compatibilidade de protocolo e espelho do simulador; nenhuma alteração automática autorizada. |
| Agendamento | `src/services/scheduler.js`, serviço do dispositivo e testes de ocorrências | Política de modo, suspensão, perfil e tratamento de ocorrência perdida. |
| Identidade e autorização | `server.js`, rotas/controladores de monitoramento e autenticação existente | Permissões individuais, autoria dos comandos, sem novos papéis. |
| Persistência | `src/db/operational-store.js`, `src/db/store.js`, schema/migrações e eventual armazenamento da política operacional | Qualquer campo/migração requer proposta específica; nada criado nesta etapa. |
| Apresentação | `public/maquete.js`, componentes de configurações/histórico e autenticação do frontend | Mostrar pedido versus confirmação, escopo da parada e retomada explícita, preservando o design aprovado. |
| Explicações | `src/assistant/context.js`, `prompt.js`, `service.js` e base técnica | Consumir fatos operacionais registrados, sem delegar decisões à IA. |

## 11. Cenários de testes futuros e critérios de aceitação

Nenhum dos testes abaixo foi executado ou implementado nesta etapa documental.

| ID | Ensaio futuro | Critério de aceitação |
| --- | --- | --- |
| T01 | `u < L`, `u = L`, faixa intermediária, `u = H`, `u > H`; memória de histerese nos dois modos. | M01–M06 respeitados; SOIL_WET preservado inclusive na igualdade; zero válido não vira “sem dados”. |
| T02 | Cada sensor exigido ausente, vencido, inválido ou boias contraditórias. | Bloqueio correspondente e mensagem sem inventar causa; OFF não presumido sem evidência. |
| T03 | Origem seca, destino cheio, limite de ciclo, cooldown, gap e capacidade. | Nenhum pedido manual/agendado/automático supera as travas; limites permanecem os aprovados. |
| T04 | Parada com fila vazia, várias partidas em espera e uma partida já transmitida. | Esperas conflitantes canceladas antes do envio; parada priorizada no canal possível; efeito em trânsito reconciliado, sem promessa de instante físico. |
| T05 | ACK positivo com saída OFF em pedido ON; capacidade/gap; ACK negativo. | ACEITO PENDENTE distinto de ON confirmado e de recusa. |
| T06 | Perda de ACK, resposta atrasada, frame corrompido, sequência repetida, reboot durante pedido. | Resultado incerto onde cabível; nenhum frame antigo confirma pedido novo; telemetria posterior não inventa causalidade. |
| T07 | Suspensão seguida de normalização de solo/sensores, fim de ciclo ou edição de perfil. | Nenhuma origem retoma automaticamente por esses eventos. |
| T08 | Backend reiniciado, placa reiniciada, perda de heartbeat e reconexão com suspensão. | Intenção conciliada; sem liberação automática ou replay. Precisa validar implementação futura no controlador, não só mock do backend. |
| T09 | Agendamento em MANUAL, suspensão, AUTO com B3 ocupada e reinício no mesmo minuto. | Sem conflito, duplicidade ou execução acumulada após retomada; motivo e ocorrência registrados. |
| T10 | Parada e retomada concorrentes, dois usuários, revogação antes de energização. | Ordenação determinística; retomada não remove parada não resolvida; nenhum comando sem autorização apropriada. |
| T11 | Novo perfil, revisão durante ciclo, perfil agendado diferente e pergunta de CLIENTE ao Assistente. | Fonte operacional inequívoca; sem atribuir perfil pessoal ao ciclo da instalação. |
| T12 | Pedido manual durante suspensão confirmada, depois do término do ciclo. | Pode ser avaliado explicitamente, sem liberar AUTO; término deixa suspensão mantida. |
| T13 | Falha de banco/log, queda após envio e recuperação de registros pendentes. | Nenhuma partida repetida para “corrigir” histórico; persistência incerta sinalizada; ação de proteção não depende de falso sucesso de auditoria. |
| T14 | UI com requisição pendente, timeout, reconexão e saídas divergentes da intenção. | Não exibe ligação/desligamento ou retomada confirmados antes da evidência; escopo global/individual é claro. |
| T15 | Segurança da IA, dados simulados/ausentes, referência operacional não confirmada. | Explicação reconhece limites, não executa comandos, não inventa leitura/motivo/perfil aplicado. |

Os testes devem começar determinísticos em computador, depois integração do backend/simulador e emulação do controlador disponível. Ensaios físicos constituem etapa posterior própria. Aprovação de mocks não comprova atuação real.

## 12. Registro das oito decisões aprovadas

| ID | Status registrado | Definição aprovada |
| --- | --- | --- |
| D01 | APROVADO | Suspensão global; ação “Suspender automação e desligar todas”; impedir novas partidas automáticas e solicitar OFF das três; permitir depois novos pedidos manuais autorizados com travas. Individual fica futura. |
| D02 | APROVADO | Agendamentos não iniciam em MANUAL/suspensão; registrar impedimentos sem execução acumulada depois da retomada. |
| D03 | APROVADO | Suspensão não é cancelada por falha/reinício; sem religamento inesperado com política/estado incertos; retomada explicitamente autorizada. AUTO é o modo principal habilitado; offline autônomo será avaliado separadamente. |
| D04 | APROVADO | Somente MASTER/CLIENTE; controle operacional e retomada exclusivos MASTER nesta etapa. Concessões individuais a CLIENTES apenas futuras. |
| D05 | APROVADO | Referência operacional explícita e confirmada, consistente entre AUTO, agendamentos e Assistente; seleção individual não altera silenciosamente o controlador. |
| D06 | APROVADO | Agendamento como solicitação automática condicionada a sensores, perfil e proteções; sem duplicação de ciclo; duração como teto. |
| D07 | APROVADO COMO DIRETRIZ DE PLANEJAMENTO | Evolução mínima, versionada e testável, preservando arquitetura e planejando confirmações/modo/suspensão/perfil. Protocolo não modificado nesta entrega. |
| D08 | APROVADO PROVISORIAMENTE | Preservar SOIL_WET. Estudar maior liberdade manual depois, sem remover ou flexibilizar o bloqueio agora. |

A aprovação das definições funcionais não autoriza implementar a AUT-2 nem modificar banco, APIs, permissões, firmware, protocolo, fila ou ACK nesta solicitação.

## 13. Verificação e entrega da AUT-1

Critérios documentais atendidos: estados ortogonais e ciclo de pedido; diagrama; suspensão/retomada propostas; comparação global/individual; matriz de prioridade; matriz M01–M18 com recuperação e UI; agendamentos/reinícios; SOIL_WET e travas preservados; referência operacional; arquivos futuros; testes T01–T15; decisões D01–D08.

Verificação desta entrega: releitura estática das fontes e conferência da consistência documental. Nenhum comando operacional, teste de controle, acesso ao banco, abertura serial, modelo Ollama ou ensaio físico executado. Diagrama Mermaid fornecido como fonte; renderização gráfica não validada nesta entrega.

Na entrega original, somente este arquivo foi criado. Nesta revisão, ele foi atualizado e foi criado `docs/PLANEJAMENTO-AUT-2.md`. Nenhum commit, mudança operacional, alteração de permissões, firmware, API, fila, ACK ou limites foi realizado. O planejamento da AUT-2 não equivale a implementação; cada subetapa exige autorização posterior.

## 14. Histórico documental

- 1.0 — formalização de estados, matrizes M01–M18, testes futuros T01–T15 e decisões D01–D08 submetidas.
- 1.1 — aprovação final D01–D06 registrada; D07 registrada como diretriz aprovada para planejamento; D08 registrada como regra provisória aprovada. Riscos atuais, matrizes, limitações físicas e dependências preservados. Sem implementação.
