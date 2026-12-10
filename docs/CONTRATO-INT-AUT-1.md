# INT-AUT-1 — Contratos de comunicação e compatibilidade

Data: 02/12/2026. Versão semântica deste documento: 1.0. **Somente especificação e modelos isolados em SIMULAÇÃO.** Firmware NÃO VALIDADO fisicamente.

Complementa, sem substituir, ESPECIFICACAO-AUT-1, PLANEJAMENTO-AUT-2, CONTRATO-AUT-2A, relatórios AUT-2A–E, PENDENCIAS-ATIVACAO-AUTOMACAO e PLANO-ATIVACAO-AUTOMACAO. Não modifica os contratos ativos, nem habilita a suspensão no painel. A serialização completa por bytes pertence à INT-AUT-3; a persistência efetiva pertence à INT-AUT-2 e seguintes.

## 1. Fronteiras e reutilização

O v1 de `src/protocol.js`, `src/device-link.js`, `src/serial-transport.js`, `src/simulated-board.js` e `firmware/sda/Protocol.h`/`sda.ino` permanece intacto. Os wrappers AUT-2B já reutilizam Control/PumpControl para as guardas; o coordenador/store AUT-2C/D e a apresentação AUT-2E continuam isolados do servidor.

`test/support/int-aut1-contract.js` é um **modelo puro do contrato de integração**, não outro motor de bombas. Nenhuma guarda agronômica, cálculo de sensor, armazenamento ou codec é reimplementado. Ele complementa o modelo AUT-2A com negociação explícita, fases ACK/RESULT, épocas e relógios separados. Não deve ser importado pelo runtime. Os componentes anteriores não foram modificados para passar nos novos testes.

Distinção necessária: o adaptador AUT-2D retorna `{type:'ack',ok,applied}` por chamada local. Este contrato separa **ACK_ACCEPTED/NACK** de **RESULT**. Não é interoperável com aquele objeto sem adaptação futura explícita; mudar apenas `version` seria incorreto.

## 2. D01–D08 preservadas

| Decisão | Invariante |
| --- | --- |
| D01 | “Suspender automação e desligar todas”: escopo global B01–B03, distinto de OFF individual. Nova operação manual explícita pode ocorrer depois da reconciliação, sem liberar AUTO. |
| D02 | Agendamento não inicia em MANUAL/suspensão; ocorrência impedida é registrada e não acumulada para retomada. |
| D03 | Reinício/perda não restauram autorização, fila ou AUTO. Retomada explícita; operação AUTO offline autônoma não foi aprovada. |
| D04 | MASTER/CLIENTE mantidos; operação e retomada exclusivas MASTER nas permissões atuais. |
| D05 | Perfil operacional confirmado com referência e parâmetros, não a seleção pessoal de uma conta. |
| D06 | Ocorrência automática condicionada; duração é teto, sem duplicação ou prolongamento do ciclo. |
| D07 | Versão nova explícita, incompatibilidade recusada, sem tradução enganosa para v1. |
| D08 | SOIL_WET permanece obrigatório, inclusive solo igual a wet. Sem exceção de usuário/IA. |

Off lógico informado não comprova parada mecânica, vazão ou isolamento elétrico. Nenhuma mensagem nova promete essas propriedades.

## 3. Matriz de compatibilidade

| Backend / controlador | Leitura | Atuação AUT-2 | Recuperação |
| --- | --- | --- | --- |
| v1 atual / v1 atual | Baseline existente | Não existe | Preservar comportamento atual; não anunciar suspensão duradoura. |
| Futuro / somente v1 | Diagnóstico legado identificado como tal | Negada | Sem mandar sondas de atuação v2 nem `setMode` como substituto de suspensão. |
| v1 / futuro v2 | Não prometer interoperabilidade | Negada pelo controlador novo | Boot inibido; rejeitar L/D/R e comandos v1 no modo novo. |
| Futuro / v2 com todas as capacidades | Estado só após negociação e conciliação | Somente depois de autorização e evidência | Sessão/perfil/revisão vigentes, sem replay. |
| Versão desconhecida/incompatível | Indisponibilidade explícita | Negada | Sem fallback automático, inferência por VID ou sucesso por silêncio. |
| Negociação incompleta/falha | Estado não confirmado | Negada | Invalidar tentativa; nova negociação sem reutilizar autorizações. |

O modelo representa v1 com `LEGACY_V1_READ_ONLY`. Isso **não modifica nem restringe o servidor v1 atual**: é a política do futuro fluxo AUT-2. Nenhum simulador é iniciado como substituto silencioso de hardware.

## 4. Negociação e capacidades

Sequência futura:

1. Backend abre um canal lógico novo e observa passivamente, sem energização. Identificação de porta não é identificação de firmware.
2. Controlador v2 inicia inibido, publica HELLO com versão, build, origem, dispositivo, boot e capacidades. A persistência/verificação do boot antecede qualquer atuação futura.
3. Após HELLO válido, o backend solicita negociação sem atuação, vinculada à época do backend e à conexão. A resposta NEGOTIATED precisa corresponder ao boot anunciado, época atual, conexão inédita e subconjunto das capacidades anunciadas.
4. Entra em RECONCILING. Consulta de estado não libera AUTO. Estado recente SUSPENDED/MANUAL com revisão/perfil coerentes concilia a suspensão; nenhuma saída é inferida por ausência de dados.
5. Só uma nova ação MASTER, validada no servidor e posteriormente confirmada por RESULT, pode retomar. Identificação, heartbeat e perfil nunca fazem isso.

Capacidades obrigatórias do modelo: `globalSuspend`, `safeBoot`, `session`, `policyRevision`, `appliedResult`, `query`, `profile`, `expiry`. Significam, respectivamente, inibição global; boot bloqueado; sessão fresca; revisão sem wrap; resultado causal aplicado; consulta sem atuação; perfil confirmável; expiração local de pedidos pendentes.

`conditionalSchedule` é opcional e independente. Sem ela, não traduzir ocorrência automática em manual. Mesmo anunciada, **a execução agendada não foi implementada neste modelo**. Capacidades desconhecidas/duplicadas são recusadas nesta revisão fechada; uma futura revisão pode negociar extensões explicitamente, sem aceitá-las silenciosamente.

O anúncio é uma declaração de capacidade, não prova de implementação. Nos testes, `bootVerified` e `anchorVerified` são **pré-condições técnicas confiáveis injetadas**. Na integração, dependerão de validação real de identidade, persistência e âncora; não podem vir de body, socket ou de um `fresh:true` arbitrário do dispositivo. A etapa não implementa esse verificador.

Reinício no meio da negociação invalida o boot/sessão anterior. Falha de negociação, ausência de resposta ou capacidade ausente nunca resultam em AVAILABLE. Repetições não estendem indefinidamente uma autorização de atuação. Anúncios podem reiniciar uma negociação sem atuação; uma enxurrada de anúncios afeta disponibilidade, nunca libera bombas.

## 5. Identificadores e regras de frescor

| Campo | Domínio / regra |
| --- | --- |
| version | Exatamente 2 nos objetos novos; v1 continua exatamente 1 no codec ativo. |
| device/source | Identidade técnica da instalação e SIMULATION/HARDWARE; devem coincidir com a configuração confiável. Não reutilizar política virtual para placa física. |
| firmware | Build técnico limitado a 24 caracteres ASCII no modelo; não é atestado criptográfico nem prova de teste físico. |
| session | 16 hex: boot uint32 não zero + conexão uint32 não zero; sem reuso ou wrap. |
| backendEpoch | 16 hex não zero da execução do backend; nova em cada reinício. Valores dos testes são fixtures, não geração de produção. |
| command | uint32 positivo reservado por pedido admitido, único no backendEpoch/session; recusa na admissão não consome número transmitível. |
| id | ID interno 1–24 caracteres, só no servidor/modelo. Futuro mapa sem colisões para command; não truncar IDs hex do coordenador. |
| revision | Revisão uint32 da política; suspensão/retomada criam revisão nova. Manual usa a revisão vigente. Nunca faz wrap. |
| sequence | Sequência crescente de evidências da sessão (negociação/ACK/RESULT/STATE); heartbeat tem espaço separado. Mensagem repetida/antiga não renova evidência. |
| profile, dry, wet | Referência não nula de 8 hex + parâmetros inteiros efetivos, 0 <= dry < wet <= 100. Não aplicar perfil por hash truncado sem mapa e verificação. |

Correlação completa: **device/source do canal negociado + backendEpoch + session + command + revision**. Telemetria sem command não é prova causal de pedido. Perfil e saída também devem corresponder ao efeito solicitado. Confirmação de outra revisão/sessão, após timeout ou de pedido terminal é ignorada para conclusão, sem renovar o estado.

Backend mantém maior boot/conexão/revisão conhecidos; restauração exige prova independente. Boot ou link menor/repetido é recusado. Reserva-se o último command/revision para inibição: retomada/manual não consomem o espaço terminal. Esgotamento demanda manutenção/reconciliação aprovada, sem reiniciar contadores para liberar.

Idempotência: a mesma chave com autor/intenção normalizados iguais retorna o registro, após revalidar autorização. Mesma chave com payload diferente é erro explícito. Não reenviar ON/retomada automaticamente; não prometer execução exatamente uma vez através de quedas distribuídas.

## 6. Mensagens e confirmações

**Os nomes/campos abaixo definem objetos de domínio, não bytes a enviar ao UNO.** Validador fechado rejeita extras, valores ausentes, tipo incorreto e contradições. Ele não decodifica JSON/linhas nem calcula checksum v2.

Todos os objetos recebidos têm `version,type,sequence`. HELLO acrescenta `device,source,boot,firmware,capabilities`. NEGOTIATED acrescenta `session,backendEpoch,capabilities`. As demais mensagens têm `session,backendEpoch` e os campos da tabela:

| Tipo | Campos adicionais / interpretação |
| --- | --- |
| ack | `command,revision,accepted,reason`; accepted=true/OK é só aceitação; accepted=false/motivo é NACK. Não carrega estado nem prova aplicação. |
| result | `command,revision,outcome,reason,policy,mode,pumps,profile,dry,wet`; outcome APPLIED/REFUSED/EXPIRED/CANCELLED. APPLIED exige efeito lógico coerente. |
| state | `revision,policy,mode,pumps,profile,dry,wet,sensorAgeMs`; observação atual independente do resultado causal. sensorAgeMs=null continua ausência, não zero. |
| heartbeat | Sem leitura/saída/perfil; mantém só evidência de comunicação, não renova sensores ou telemetria. |

`policy=SUSPENDED` exige MANUAL; ENABLED exige AUTO nesta revisão. `pumps` contém três booleanos exclusivamente quando a observação é válida. Ao vencer a evidência, **o estado do modelo** expõe três null; não fabrica um frame com OFF. Uma política SUSPENDED pode coexistir com ON manual autorizado; isso não é liberação AUTO.

Famílias de pedidos futuras (sem codec/execução): NEGOTIATE, QUERY, HEARTBEAT, SUSPEND_ALL, RESUME_AUTO, MANUAL_OUTPUT, PROFILE_APPLY e AUTOMATIC_OCCURRENCE. QUERY/NEGOTIATE/HEARTBEAT não concedem autorização. PROFILE_APPLY exige fronteira sem ciclo, referência e parâmetros confirmados. AUTOMATIC_OCCURRENCE exige capacidade própria e chave/deadline; não será adaptada a manual. Modelo executável limita admissão a suspend/resume/manual; os demais são requisitos para etapas posteriores, não capacidades testadas de execução.

| Fato | Estado do pedido / evidência |
| --- | --- |
| Servidor recebeu solicitação | Evento recebido, ainda sem prova de autorização/transmissão. |
| Admissão autorizada | QUEUED com autor e intenção; autorização real continua no servidor existente. |
| Transmissão iniciada | TRANSMITTING; algum byte já pode ter saído; não chamar de cancelamento seguro. |
| Transporte informa frame transmitido | SENT; não prova recebimento remoto. |
| ACK aceito | ACCEPTED_PENDING; sem atualização otimista de saída/política. |
| RESULT APPLIED | CONFIRMED somente com sessão/revisão/efeito/perfil correspondentes. |
| NACK / resultado recusado ou expirado | REFUSED + motivo específico; não presume OFF. |
| Timeout / perda após possível envio | UNKNOWN; terminal causal, sem reabrir por ACK tardio. |
| Cancelamento comprovado antes de transmissão | CANCELLED. Bytes já enviados não são desfeitos. |
| STATE válido recente | Atualiza observação, não ressuscita pedido UNKNOWN. |

RESULT completo pode chegar antes do ACK (ACK perdido/reordenado) e concluir o pedido se toda a correlação/efeito for válida. ACK tardio não reabre nem reconta evento. RESULT perdido deixa UNKNOWN quando o prazo vence; consultar posteriormente pode demonstrar estado atual, mas não inventar autoria causal.

`confirmedRevision` acompanha a revisão efetivamente observada; `revision` é a intenção alvo. Após uma nova solicitação, a confirmação anterior não comprova aplicação da revisão nova. Saída e política são eixos distintos. Uma recusa recente não deve substituir visualmente todo o diagnóstico atual.

## 7. Razões, autorização e proteção

Os códigos v1 permanecem intocados: 0 OK; 1 retenção de boot; 2 origem sem água; 3 destino cheio; 4 sensor; 5 cooldown; 6 máximo por ciclo; 7 capacidade; 8 gap; 9 SOIL_WET; 10 sequência antiga; 11 frame/checksum; 12 parâmetro/modo. O modelo usa nomes técnicos correspondentes, sem alterar o mapeamento do DeviceLink.

Razões adicionais de domínio: UNAUTHORIZED, OLD_SESSION, OLD_REVISION, DIVERGENT_POLICY, PROFILE, EXPIRED, CANCELLED, COUNTER_EXHAUSTED, PERSISTENCE, INCOMPATIBLE. Não atribuir códigos numéricos novos ao v1. A futura tabela compacta v2 precisa fixtures cruzadas na etapa de codec.

SOIL_WET, fonte/destino, sensor, duração, cooldown, gap, simultaneidade e histerese continuam sendo decisões do Control/PumpControl e wrappers existentes. O modelo novo apenas consome condições/bloqueios técnicos de fixtures, não transforma uma flag do navegador em autorização. Regressões exercitam as guardas reais em memória/emulação.

Retomada exige MASTER vigente, suspensão conciliada, saídas OFF conhecidas, perfil e condições válidos. Nova solicitação manual exige suspensão conciliada; nenhuma normalização de sensor, fim de ciclo, edição de perfil, logout, heartbeat ou consulta retoma AUTO. OFF/inibição não exigem sensores saudáveis, mas pedidos humanos continuam autenticados/autorizados. Suspensão individual é recusada.

Durações máximas de 120/120/60 s não mudam; cooldown 30 s, gap 2 s e simultaneidade 1 continuam no controlador. O modelo não recalcula esses temporizadores, nem permite que passar numa validação de duração dispense qualquer guarda.

## 8. Prazos independentes — parâmetros somente do modelo

Relógio do proprietário é monotônico local; não comparar Date.now do servidor com millis remoto. Igualdade ao deadline já é vencimento. Valores abaixo **não alteram configuração, firmware ou o coordenador existente**, nem são garantia física; são baseline contratual de teste a medir/revisar antes da integração.

| Fase | Baseline | Início | Vencimento |
| --- | --- | --- | --- |
| Negociação | 5.000 ms | Abertura/tentativa sem atuação | NEGOTIATION_TIMEOUT, sem compatibilidade presumida. |
| Reconciliação | 5.000 ms | NEGOTIATED válido | RECONCILIATION_TIMEOUT, sem admitir ON. |
| Fila | 5.000 ms | Admissão | Cancelar somente o não transmitido, registrar QUEUE_EXPIRED. |
| Transmissão | 1.000 ms | Início informado pelo transporte | UNKNOWN; invalidar/quarentenar canal no integrador futuro. |
| ACK | 2.500 ms | Frame transmitido informado | UNKNOWN/ACK_TIMEOUT, não NACK e não OFF. |
| Aplicação | 5.000 ms | Primeiro ACK aceito | UNKNOWN/APPLICATION_TIMEOUT, mesmo que haja heartbeat. |
| Estado | 5.000 ms | Último STATE aceito | STATE_STALE; saídas/política/modo atuais desconhecidos. |
| Heartbeat | 10.000 ms | Negociação/heartbeat novo | COMMUNICATION_LOST; STATE não substitui heartbeat. |

Sensor tem idade/validade própria e limites específicos do controlador. ACK, RESULT e heartbeat **não** reiniciam o relógio de sensores nem stateAt. `conditionsValid` dos testes representa essa avaliação externa, não um cálculo novo a partir de sensorAgeMs genérico. Não utilizar idade nula como medição válida na integração.

Espera local por capacidade/gap deverá ser **finita**. O futuro pedido leva validade relativa limitada, aplicada desde a aceitação local; até essa validade, o controlador confirma aplicação ou expiração/cancelamento. Ao vencer, remove a intenção local antes de poder iniciar mais tarde. Nesta baseline, espera não pode exceder a janela de aplicação de 5 s; cooldown/ciclo longos resultam em recusa/expiração, sem relaxar guardas nem aumentar timeout. A duração do ciclo começa no ON aplicado e é um teto diferente da validade de espera. O modelo testa prazo do observador, **não implementa a expiração local do controlador**; ela é bloqueadora para integração.

Nova suspensão cancela pedidos comprovadamente em fila e invalida resultados de retomada anteriores por revisão. A prioridade não autoriza intercalar frames; um frame em andamento deve terminar ou o canal deve ser interrompido/quarentenado com resultado incerto. Os eventos transmit/transmitted do modelo são fatos injetados, não um escalonador serial ou prova de prioridade no fio.

Espera de fila inclui atrasos do proprietário, inclusive I/O. O início da inibição em memória e a tentativa prioritária de OFF não podem aguardar fsync bem-sucedido. Separar no futuro receivedAt/queuedAt/txAt/sentAt/acceptedAt/appliedAt e confirmação de persistência. Um disco travado pode impedir até o event loop: só uma arquitetura e ensaio de I/O independentes demonstrarão prioridade nesse caso. **Nenhum teste atual comprova limite total de desligamento**, nem a soma dos prazos equivale a prazo físico.

## 9. Reinício, restauração e antirollback — requisitos, não implementação

| Situação | Regra |
| --- | --- |
| Backend reinicia | Época nova, fila anterior CANCELLED/UNKNOWN conforme estágio, observação atual descartada; nunca restaurar ENABLED como autorização. |
| Controlador reinicia | OFF lógico/inibição de boot futuros; boot durável novo validado antes de aceitar conexão/atuação. Não restaurar ON ou liberação. |
| Conexão muda | Link novo dentro do boot; sessão antiga não recebe/autoriza pedidos. Reconciliar antes de novas ações. |
| Revisão menor | Descartar para conclusão/renovação; preservar evidência histórica separada, sem esconder divergência conhecida. |
| Revisão maior inesperada | POLICY_DIVERGENT, sem adotar o valor que libera mais; nova barreira posterior aprovada na integração. |
| Backup menor que âncora confiável | Recusar conciliação/energização; manter registros e exigir recuperação autorizada. |
| Âncora ausente ou sem prova | FRESHNESS_UNPROVEN; não declarar antirollback completo. |
| Contador corrompido/esgotado/época reutilizada | Atuação indisponível, sem zerar para contornar. |

O mecanismo escolhido na AUT-2A continua sendo boot uint32 durável + conexão uint32 volátil, concatenação sem wrap. A época do backend também precisa não ser reutilizada após restauração; fonte de identidade e estratégia durável devem ser definidas/ensaiadas na INT-AUT-2. Não gerar uma constante de produção a partir dos valores das fixtures.

Integridade e frescor são propriedades diferentes: checksum/hash/duas cópias detectam certas corrupções, não detectam necessariamente backup antigo completo válido. Exige âncora independente do conjunto restaurável e política de recuperação revisada; nem dois arquivos restaurados juntos nem HMAC fornecem monotonicidade sozinhos. O teste com anchorRevision é somente um oráculo em memória que especifica a recusa esperada. Não implementa âncora, EEPROM ou proteção contra adulteração local.

INT-AUT-2 precisa fechar layout/slots, escrita interrompida, verificação antes da sessão, desgaste, esgotamento, identificação da instalação, fonte da âncora e limites de ameaça. Sem prova dessas propriedades, não promover capacidade safeBoot/session/antirollback como validada no produto. Mudança de fonte SIMULATION→HARDWARE exige namespace e revisão explícitos, nunca migração implícita.

## 10. Bytes, recursos, reversão e limites

Envelope v1, checksum e semântica não mudam. A AUT-2A propôs envelope JSON ASCII `v,seq,data,checksum`, soma uint16 e arrays compactos; continua candidato para o **codec futuro**, não o formato literal dos objetos verbosos deste documento. Não enviar esses objetos por JSON.stringify à porta física.

RX 192, TX 360 e MAX_LINE 512 continuam limites reais; baud 9600. Os dois exemplos anteriores de 117/120 bytes não cobrem anúncio, perfil e telemetria. Antes da INT-AUT-3: atribuir códigos compactos, incluir época/identidade sem estourar limites, medir comprimento máximo com LF/NUL, projetar eventual fragmentação limitada, validar corrupção/overflow/interoperabilidade Node/C++, orçamento de SRAM/stack/flash e carga. **Tamanho máximo v2 completo e interoperabilidade por bytes estão pendentes**, não aprovados pelos testes desta etapa. Não aumentar buffers automaticamente.

Reversão desta entrega: retirar/revisar somente os quatro arquivos novos INT-AUT-1, sem reset, sem apagar política ou tocar nos arquivos anteriores. Não há seleção operacional nova para desligar. Reversão futura deve manter pares de versões compatíveis e inibição; nunca fazer fallback silencioso para atuação v1 ou apagar diário para liberar AUTO.

O transporte ativo permite auto-detecção por VID e reconexão, mas VID não é versão/capacidade. O v1 atual inicia AUTO e pode voltar a AUTO por heartbeat; regressão passando comprova preservação desse baseline, **não** a garantia AUT-2. A suspensão continua não operacional no painel.

## 11. Preparação documental para Arduino

Alvo confirmado **pelo código/build**, não pela placa montada: Arduino UNO R3 / ATmega328P, `arduino:avr:uno`, temporização 16 MHz no harness. `sda.ino` usa registradores/interrupções AVR e static_assert de pinos específicos. Não presumir que outro Arduino seja equivalente.

Para compilar futuramente: Arduino CLI (ou backend da IDE), pacote Arduino AVR Boards/core compatível e toolchain avr-g++/avr-objcopy/avr-nm. Harness em computador usa dependência npm avr8js. Drivers DHT/ultrassônico são implementados no próprio sketch; os includes inspecionados não exigem biblioteca externa DHT/ArduinoJson. Não houve instalação ou upload nesta entrega. Versões exatas do core/toolchain precisam ser fixadas com o futuro build integrado; não foram inferidas do nome da placa.

O sketch ativo só anuncia boot v1, sem manifesto negociável das capacidades novas. Não é possível certificar firmware AUT-2 por porta aberta, etiqueta da placa ou nome de arquivo. Futuro firmware compatível deve informar versão/build/capacidades/boot/sessão e passar nos testes cruzados e de recuperação antes de ser selecionado.

Antes de qualquer integração física: confirmar modelo/revisão real, versão de firmware, documentação técnica, orçamento e integridade do build; concluir persistência e comunicação em software; preparar etapa específica de comunicação sem autorização de atuação; revisar sensores, polaridades e medidas de segurança com adulto responsável e profissional qualificado. Validação de comunicação, de saídas lógicas e de comportamento hidráulico/elétrico são evidências distintas e exigem aprovações próprias. Nenhuma instrução elétrica, gravação ou acionamento faz parte desta entrega.

Continuam sem validação física: boot/watchdog, relés/saídas, boias e polaridades reais, DHT, ultrassônico, calibração do solo, fonte/correntes, vazão, falhas e comportamento após reconexão/reset. Montagem pronta não comprova funcionamento. Parada de software não substitui medidas físicas de segurança adequadas.

## 12. Dependências para a próxima autorização

INT-AUT-2: persistência mínima e relógios nos núcleos isolados, com NVM falsa e falhas, sem promover firmware operacional. Deve provar as pré-condições bootVerified/anchorVerified, ou declarar a limitação e solicitar alternativa antes de qualquer ativação. Nenhuma aprovação desta INT-AUT-1 autoriza instalar/gravar firmware, alterar v1, integrar rotas ou habilitar UI.

INT-AUT-3 em diante: bytes, ciclo de vida de porta/lease, prioridade real sob I/O e frames, perfil/agendamento, expiração local, integração do coordenador com todas as origens, histórico e UI única, testes completos e autorização final apenas em SIMULAÇÃO. Arduino físico continua separado e NÃO VALIDADO.
