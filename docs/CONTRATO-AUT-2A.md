# AUT-2A — Contratos, estados e modelo isolado

Data: 02/12/2026. Versão do documento: 1.0.

Esta especificação complementa ESPECIFICACAO-AUT-1.md e PLANEJAMENTO-AUT-2.md. Preserva D01–D08, incluindo D07 somente como evolução planejada e D08 provisória com SOIL_WET intacto. Somente o modelo puro em `test/support/aut2-contract.js` é executável nesta entrega. Não é um controlador, transporte ou coordenador pronto para uso. Não importar esse arquivo no servidor.

## 1. Contrato de domínio

| Campo | Representação e validação | Interpretação |
| --- | --- | --- |
| version | Inteiro exatamente 2 | Versão futura do contrato; o protocolo ativo continua 1. |
| requestedMode | null, AUTO, MANUAL | Intenção; não prova aplicação. |
| confirmedMode | null, AUTO, MANUAL | null quando a comunicação perde validade; última evidência fica no histórico futuro. |
| desired | SUSPENDED, ENABLED | Barreira desejada pelo coordenador. |
| confirmed | UNKNOWN, SUSPENDED, ENABLED | Inibição confirmada distinta de intenção. ENABLED exige ACK de retomada correlacionado/aplicado no modelo. |
| communication | UNAVAILABLE, RECONCILING, AVAILABLE | Conexão isolada não confirma estado. Timeout de pedido não equivale por si só a perda de toda telemetria. |
| resume | NOT_REQUESTED, REQUESTED, CONFIRMED, REFUSED, UNKNOWN | Retomada autorizada recebida ainda é REQUESTED até confirmação. |
| pumps | Exatamente três booleanos ou três null no estado indisponível | Apenas saídas lógicas observadas, nunca vazão/movimento físico. |
| session | 16 dígitos hexadecimais; null quando indisponível | Identificador técnico de sessão futura, não cookie nem token de usuário. |
| revision | uint32, sem wrap | Revisão da barreira/liberação. Esgotamento impede retomada e exige manutenção separada. |
| lastEvidence | -1 inicialmente, depois sequência uint32 crescente na sessão | Não aceitar repetição/retrocesso; renovar sessão antes de esgotar. |
| profile | null ou referência compacta de oito dígitos hexadecimais | Referência operacional confirmada, distinta de seleção pessoal. |

AUTOMAÇÃO ATIVA exige comunicação recente, AUTO confirmado, desired e confirmed ENABLED, perfil reconciliado e ausência de política pendente. Isso não significa bomba ligada. Suspensão pendente significa intenção SUSPENDED sem evidência correspondente. Estado desconhecido nunca é OFF.

Cada pedido tem id único de 1–24 caracteres `[a-z0-9-]`, kind, session, revision, actor interno, alvo/on quando aplicável, status e reason. A identidade textual fica no servidor; a correlação compacta futura vai no fio. O modelo recebe o resultado da autorização; **não autentica** usuários nem substitui sessão/CSRF.

| Estado do pedido | Transições admitidas |
| --- | --- |
| QUEUED | SENT; CANCELLED por barreira/falha antes de envio comprovado |
| SENT | ACCEPTED_PENDING; CONFIRMED com ACK aplicado e efeito correspondente; REFUSED por NACK; UNKNOWN por perda/barreira/timeout |
| ACCEPTED_PENDING | CONFIRMED; REFUSED; UNKNOWN |
| REFUSED, CONFIRMED, CANCELLED, UNKNOWN | Terminais para resultado causal; ACK tardio não reabre o pedido |

Telemetria posterior pode atualizar a saída observada sem transformar UNKNOWN em sucesso causal. Há diferença entre ACK aceito e saída correspondente: ON solicitado + saída OFF resulta em ACCEPTED_PENDING. A idade de sensores deve continuar separada da idade de ACK; o modelo não implementa relógios nem expiração automática.

## 2. Regras R01–R08 e concorrência

- R01: MASTER autorizado cria revisão nova, desired SUSPENDED e pedido global de OFF/inibição. Cancela intenções não enviadas; as potencialmente transmitidas tornam-se UNKNOWN. Não muda os valores de saída observados otimisticamente.
- R02: após suspensão e MANUAL confirmados, nova solicitação explícita MASTER pode ser avaliada. Não libera AUTO. ON requer duração válida, perfil correspondente, sensores/condições válidos e lista explícita de bloqueios vazia.
- R03: retomada exige MASTER, suspensão reconciliada, saídas OFF observadas, condições válidas e perfil. Incrementa revisão; só ACK aplicado, AUTO e ENABLED correspondentes concluem a retomada.
- R04: ocorrência automática é somente B3 ON, com chave única. Registrar observação antes de avaliar reconciliação/modo/suspensão. Ocorrência impedida não é repetida depois. AUTO elegível ainda não implica acionamento; B3 já ligada impede duplicação e prolongamento.
- R05: connect/restart/disconnect não liberam AUTO, não restauram ON e invalidam evidência atual. Boot futuro conservador independe de recuperar EEPROM; o firmware atual ainda não implementa isso.
- R06: validar versão, tipos, sessão, revisão e sequência. ACK de sessão/revisão antigas não conclui pedido; timeout é UNKNOWN, não REFUSED.
- R07: nenhuma permissão contorna proteções, incluindo SOIL_WET. O modelo **consome** bloqueios determinísticos como entrada; não recalcula sensores, histerese, fonte, destino, cooldown, gap ou simultaneidade. Guardas reais continuam no controlador existente.
- R08: escopo suportado somente global; operação de suspensão individual rejeitada. Campo/versão futuro pode evoluir sem conceder essa capacidade agora.

Prioridade: proteção local obrigatória; suspensão/OFF; comunicação essencial; retomada; manual; agendamento; demanda AUTO; configuração. O modelo testa apenas a arbitragem abstrata de pedidos: um envio por vez, suspensão cancela esperas e invalida intenção em trânsito. Marcar um envio UNKNOWN **não interrompe bytes reais**: AUT-2B/C terão de finalizar o frame em curso e priorizar a parada no canal possível, sem intercalar frames nem bloquear indefinidamente atrás do ACK antigo.

Nova suspensão invalida retomada anterior por revisão. Dois pedidos da mesma classe seguem ordem de admissão; IDs duplicados são rejeitados. Fonte sem leitura não impede solicitar OFF. Liberação não apaga cooldown nem autoriza repetir ciclo antigo.

## 3. Frescor e persistência — decisão técnica para implementação futura

O modelo exige sessão nunca reutilizada dentro de seu histórico e rejeita revisão/seq antigas. Isso **não prova frescor após queda real**. O mecanismo futuro definido é:

1. Controlador inicia bloqueado, invalida sessão anterior e não aceita ON/retomada antes de negociação.
2. Contador de boot uint32 durável no controlador, atualizado e verificado antes de aceitar sessão. Contador de conexão uint32 dentro do boot. A concatenação boot/conexão forma os 16 hex da sessão. Reservar zero como indisponível. Sem rollover permitido.
3. Cada nova conexão incrementa contador local e substitui sessão, preservando inibição; heartbeat e identificação nunca liberam AUTO. Repetição de negociação só pode invalidar sessão/manter bloqueio, não restaurar antiga.
4. Persistência do contador exige duas cópias/registro com integridade, ordem de gravação verificável e comportamento conservador para escrita parcial. Boot, corrupção, esgotamento ou impossibilidade de provar não reutilização mantêm atuação indisponível. Nenhum contador é gravado nesta etapa.
5. Backend conserva política/revisão e autoria em armazenamento privado versionado; recuperação não restaura ENABLED automaticamente. Arquivo ausente/corrompido/incompatível exige reconciliação conservadora, não apagar estado para liberar. O modelo só exercita um objeto durável SUSPENDED válido ou sua rejeição; não faz I/O.

Essa escolha adiciona dependência de persistência mínima do contador na placa, para evitar confiar em aleatoriedade sem fonte comprovada no UNO. **Durabilidade, integridade, desgaste, restauração de backup e perda de energia continuam bloqueadores da AUT-2B**, a demonstrar com implementação/emulação antes de declarar compatibilidade. Se os recursos não comportarem a estratégia, apresentar alternativa para aprovação, sem usar sessão constante/seq zero como substituição.

Política e diário futuros seguem o plano: escritor único, arquivo privado versionado, substituição/recuperação testada, autoria interna e sem segredos. OFF/inibição não deve esperar sucesso do disco; falha é explicitada e impede novas energizações. Nenhum novo arquivo `.data`, banco ou schema foi criado.

## 4. Perfil, agendamento e contexto operacional

Referência compacta identifica ID/revisão de perfil por mapeamento sem colisões mantido no servidor, não por hash truncado sem verificação. O controlador confirma referência **e** dry/wet aplicados; o modelo recebe apenas referência já conciliada. Registro completo contém snapshot imutável dos parâmetros. Perfil pessoal não altera o operacional.

Aplicação futura deve ocorrer em fronteira sem ciclo ativo e com confirmação; mudança durante ciclo exige adiar/recusar, sem modificar silenciosamente seu motivo. AUTO/scheduler/Assistente consomem a mesma referência confirmada. Isso não foi integrado nesta etapa.

Ocorrência automática condicionada futura mantém AUTO: só admite nova B3 quando houver demanda pelo perfil/sensores e guardas. Duração é deadline máximo monotônico desde início confirmado, limitada também ao firmware; não estende ciclo ativo. Após interrupção, cancelar memória de demanda do ciclo antigo e reavaliar nova demanda na retomada, preservando histerese normal e L/H. O modelo não simula esse relógio ou histerese.

## 5. Transporte candidato e compatibilidade

O contrato de domínio acima não é enviado literalmente ao UNO. Candidato compacto para futura revisão: JSON ASCII, uma linha, envelope `v,seq,data,checksum`; checksum uint16 soma dos bytes de `2|seq|JSON(data)`, com ordem canônica, LF. O checksum detecta corrupção simples, não é autenticação criptográfica. Canal serial pressupõe backend local confiável; não expor como API de clientes.

Fixtures de orçamento usam arrays posicionais, sem nomes/autores/textos longos:

- Manual: `["m",session,revision,commandNumber,pump,on,durationMs,profileRef]`.
- ACK: `["a",session,revision,commandNumber,ok,applied,mode,pumpMask,profileRef,alertMask,reasonCode]`.
- Inibição/retomada: `["h" ou "r",session,revision,commandNumber,profileRef]`.
- Perfil: `["p",session,revision,commandNumber,profileRef,dry,wet]`.
- Consulta sem atuação: `["q",session,revision,commandNumber]`.

mode: 0 MANUAL/1 AUTO; on/ok/applied: 0/1; pumpMask 0–7; alertMask 0–511. Razões atuais 0–12 preservadas; novas razões de política precisam tabela separada antes do parser futuro. Negociação/telemetria completa ainda precisam fixtures próprias; estes exemplos **não são especificação de parser pronto**.

O teste de orçamento cobre somente os maiores exemplos manual/ACK acima, incluindo LF e valores máximos. RX atual 192, TX 360, backend 512; não alterar buffers. Ainda faltam medir SRAM/stack, parser, todos os tipos, tráfego e tempos a 9600 baud. Timeout atual de ACK 2500 ms não é garantia física de parada.

| Par | Resultado esperado futuro |
| --- | --- |
| v1 atual / v1 atual | Baseline preservado, sem garantia AUT-2 |
| Futuro / v1 ou desconhecido | Não habilitar atuação AUT-2; incompatibilidade explícita |
| v1 / futuro | Novo controlador deve permanecer inibido para comandos antigos/legados |
| Futuro / futuro | Negociação de capacidade, sessão nova, perfil e revisão reconciliados antes de atuar |

Nenhum fallback silencioso, nenhuma adaptação de L/D/R nesta etapa. Sequência ativa v1, checksum e parsers permanecem intocados. Compatibilidade com Arduino é **esperada e pendente**, não demonstrada por mocks.

## 6. Limites da especificação executável

Sem temporizadores, arquivos, sockets, rotas, serial, firmware, simulação física ou decisões agronômicas. A entrada `conditionsValid` e a lista `blockers` são resultados confiáveis de componentes futuros, nunca campos autorizáveis pelo cliente HTTP. `authorized` é resultado do controle de acesso, não uma credencial. O modelo não pode ser promovido ao runtime sem substituir essas abstrações por validações reais.

Snapshots usam cópia profunda: erro não modifica entrada. Tipos e transições são validados nos pontos de entrada; modelo não importa dependências operacionais. Evidências inválidas lançam erro; antigas são ignoradas para conclusão. A camada futura de observação deve ainda expor divergências/saídas ligadas de revisões antigas sem aceitar causalidade nem liberar política.

Prazos, persistência efetiva, frames completos, autorização real, revogação, prioridade sob carga, repetição após reinício do scheduler, desgaste do contador, UI e caminhos DEMO/REST/socket/Assistente são testes de integração **pendentes**, não resultados aprovados nesta etapa.
