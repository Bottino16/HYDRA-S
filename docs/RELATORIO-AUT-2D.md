# AUT-2D — Recuperação, reconciliação e temporização isoladas

Data: 02/12/2026. Exclusivamente SIMULAÇÃO. Firmware NÃO VALIDADO fisicamente. Nenhum commit.

## A. Resultado e fronteiras

Implementados mecanismos de prazo, expiração, reconciliação conservadora e recuperação na camada experimental AUT-2C, reutilizando armazenamento, contratos e motores existentes. A correção do wrap foi aplicada somente ao adaptador JavaScript isolado. **Nenhuma funcionalidade nova foi habilitada no servidor/painel v1.**

Referências: AUT-1/D01–D08, planejamento AUT-2, contrato/relatório AUT-2A, relatórios AUT-2B/C, coordenador/store, motores C++/JS, DeviceLink e serviço de dispositivo atuais. O caminho v1 continua iniciando em AUTO e retornando a AUTO por heartbeat conforme seu comportamento anterior; esta entrega não apresenta isso como suspensão duradoura.

Não houve alteração de firmware operacional, protocolo, fila v1, autenticação, permissões, banco, Ollama, interface ou configuração real. Não houve porta física, upload ou acionamento de equipamento. O que foi exercitado são saídas lógicas em memória e emulação.

## B. Arquivos

Modificados nesta etapa, todos já existentes como arquivos não rastreados de etapas anteriores:

- `src/services/automation-coordinator.js`: prazos de ACK/resultado, heartbeat, validade de estado, reconciliação, observação histórica separada e invalidação de evidência incerta.
- `src/services/automation-policy-store.js`: revisão monotônica em processo, validação de revisão versus histórico e detecção de desaparecimento/regressão do arquivo.
- `test/support/aut2-controller.js`: conversão isolada do relógio uint32 e timestamps de sensores para linha de tempo interna.
- `scripts/check-aut2-controller.js`: fixtures de reinício do objeto e wrap/ciclo/cooldown, sem alterar o C++ operacional.

Criados:

- `test/support/aut2-transport.js`: adaptador de objetos de domínio v2, exclusivamente para testes e sem UART/parser/porta.
- `test/aut2-recovery.test.js`: 19 testes determinísticos novos.
- Este relatório.

Os dois arquivos rastreados previamente modificados na AUT-2B (`firmware/sda/Control.h`, `src/pump-control.js`) não receberam mudanças nesta AUT-2D. Modelos/testes AUT-2A e testes anteriores foram preservados; não foi necessário mudar expectativas anteriores para obter aprovação.

## C. Relógios, disponibilidade e limites

O coordenador separa o relógio de auditoria (`clock`, data dos eventos) do relógio monotônico (`monotonic`, prazos; default performance.now). Não usa millis do controlador como relógio do servidor.

Prazos default do componente isolado, configuráveis por injeção e sem mudar `.env`:

| Prazo | Valor | Efeito |
| --- | --- | --- |
| ACK | 2.500 ms | Aborta o lease lógico do envio, marca resultado desconhecido e desconecta a sessão experimental. |
| Confirmação de resultado após ACK aceito/pendente | 5.000 ms | Se a aplicação não for confirmada, invalida a sessão e mantém resultado desconhecido. |
| Estado recente | 5.000 ms | Vence desde o último state válido; antes do primeiro, desde a conexão. ACK/heartbeat não renovam essa idade. |
| Heartbeat | 10.000 ms | Exige sequência nova da sessão vigente; estados recentes não substituem heartbeat. |

ACK usa um timer limitado, inclusive se o adaptador nunca resolver. Expiração de estado/heartbeat/resultado é avaliada por `tick()` e também nas entradas snapshot, request, flush e receive. Não há timer de housekeeping ou rota nova no servidor ativo. Na futura integração, o proprietário deverá chamar tick periodicamente mesmo sem consultas; validade é sempre reavaliada antes de admitir/enviar/confirmar.

Falha/regressão do relógio monotônico resulta em CLOCK_UNCERTAIN, nunca em autorização de retomada. Mensagens repetidas/antigas/incompatíveis não renovam evidência. Heartbeat tardio não recria conexão nem limpa suspensão.

`lastKnown` mantém somente o último modo/saídas observados, com instante/sessão/revisão, claramente separado do estado atual. Expiração torna modo/pumps/confirmed indisponíveis; não converte ausência em OFF. ACK mal correlacionado ou erro após possível transmissão também invalida a observação atual, sem apagar o histórico.

AbortSignal encerra a espera/lease lógico. **Não desfaz bytes enviados nem comprova que o comando deixou de executar no controlador.** Um transporte futuro precisa fechar/quarentenar a sessão e comprovar negociação nova antes de voltar a enviar. Não há garantia de parada física instantânea nem limite físico de parada de 2,5 s.

## D. Reconciliação determinística

| Situação | Resultado implementado | Intervenção |
| --- | --- | --- |
| Sessão compatível sem estado | AWAITING_STATE; confirmação desconhecida. | Consulta válida pode conciliar suspensão; não libera AUTO. |
| Mesma revisão, SUSPENDED/MANUAL | MATCHED_SUSPENDED; saídas são as efetivamente informadas. | Se algum pedido ficou UNKNOWN, consulta não inventa seu ACK causal. |
| AUTO/ENABLED após ACK autorizado correspondente | MATCHED_ENABLED. | Demandas continuam sujeitas ao controlador e suas travas. |
| ENABLED quando servidor deseja suspensão | UNAUTHORIZED_ENABLE; confirmação desconhecida; partidas pendentes invalidadas. | MASTER deve solicitar nova barreira; nenhuma retomada automática. |
| Controlador suspenso, servidor deseja liberação sem retomada pendente | POLICY_MISMATCH; novas partidas bloqueadas. | Reconciliar por suspensão/retomada novas e explicitamente autorizadas. |
| Revisão superior à do servidor | REVISION_MISMATCH; não adota a informação como liberação. | MASTER pode criar suspensão com revisão maior que ambas as conhecidas, sem wrap. |
| Revisão/seq/sessão antigas ou duplicadas | Descartar para confirmação e renovação da idade. | Sem replay. Após boot com revisão menor, nova barreira autorizada reconcilia o par. |
| Vencimento, heartbeat perdido, incompatibilidade | Estado atual desconhecido/indisponível. | Nova sessão compatível e evidências; AUTO exige autorização nova. |

A política persistida é intenção. Só evidência válida da sessão compatível pode confirmar a política/saídas atuais. Suspensão pode ser conciliada conservadoramente por consulta; liberação não é inferida só de consulta ou de arquivo ENABLED.

Não se executa automaticamente uma nova suspensão na placa nem uma retomada para “corrigir” divergência. O serviço invalida partidas no caminho que controla e informa o conflito. A atuação posterior exige MASTER e contrato compatível. O AUTO local do firmware v1 permanece fora dessa garantia.

## E. Reinícios e prioridade

| Cenário | Evidência exercitada / comportamento |
| --- | --- |
| Somente backend | Recria o coordenador lendo arquivo real; confirmação começa UNKNOWN; não reenvia pedidos. Consulta nova pode conciliar uma suspensão já aplicada na mesma revisão. |
| Somente simulador/controlador isolado | Nova instância inicia UNKNOWN/OFF; nova sessão não autoriza AUTO; revisão antiga não confirma estado do servidor. Nova suspensão MASTER pode conciliar revisões. |
| Controlador C++ emulado | Fixtures reconstroem o objeto controlador no programa AVR emulado, verificando saída OFF e ausência de autorização antiga. Não é reset físico nem ensaio de watchdog do sketch integrado. |
| Reinício conjunto | Política do servidor conservadora e controlador sem autorização; nenhum replay ou liberação implícita. |
| Durante suspensão/retomada aguardando ACK | SENT/ACCEPTED_PENDING recuperados como UNKNOWN; QUEUED como CANCELLED; não entram novamente na fila. |
| Política inconsistente, incompleta ou de integridade inválida | Inicialização do serviço falha fechada; não substitui arquivo por um vazio. |
| Estado antes desconhecido | Continua desconhecido até evidência nova; arquivo histórico não é evidência atual. |

Suspensão mantém a barreira lógica e invalida esperas. Autorização é consultada de novo antes do envio; despacho usa um único lease e prioriza suspensão na próxima oportunidade. Um envio já iniciado não é chamado de cancelado antes da transmissão. Em timeout, esperas da sessão são invalidadas; não há reenfileiramento automático nem liberação do AUTO.

Uma nova conexão exige sessão não reutilizada naquela instância. O adaptador de testes incrementa boot/conexão para gerar fixtures; **esses contadores não são duráveis** e não provam frescor entre resets reais ou restauração de backup. Não podem ser copiados como implementação de negociação física.

## F. Armazenamento e recuperação conservadora

Mantido o armazenamento da AUT-2C: snapshot versionado com integridade, escrita temporária exclusiva, fsync do arquivo, rename e lock de escritor único. Nenhuma migração ou acesso ao MySQL. Ensaios em diretórios temporários privados, sem alterar política real de uma instalação.

Novas verificações:

- Comando com revisão superior à revisão do snapshot é corrupção/inconsistência, mesmo com hash recalculado.
- Leitura/gravação regressiva frente ao maior número já observado pela instância é recusada.
- Desaparecimento do arquivo depois de uma revisão positiva conhecida é falha, não início de instalação nova.
- Corrupção/incompatibilidade faz o store ficar indisponível; o coordenador sinaliza degradação e bloqueia novas energizações.
- Lock residual de processo encerrado abruptamente impede novo escritor, mantendo o arquivo/histórico. Não há remoção automática nem inferência de que o PID antigo já não existe.

**Limites:** o maior número conhecido fica em RAM. Um backup antigo completo, internamente consistente e com hash válido, restaurado antes de iniciar um processo novo não pode ser identificado sem uma âncora independente durável. Não se promete antirollback entre processos. Resolver esse caso exige projeto específico de contador/registro externo com recuperação e validação, sem apagar histórico.

Continuam sem garantia absoluta: corte de energia, falha do disco/Windows, corrupção maliciosa local, diretório/ACL incorretos e restauração de snapshots completos. Hash não é assinatura; rename/fsync não provam durabilidade universal. Persistência do backend não comprova retenção da suspensão no Arduino. EEPROM, desgaste e protocolo de boot do controlador permanecem pendentes.

## G. Investigação de 32 bits

### Causa reproduzida

C++ usa `uint32_t` e `elapsed(now,before)` com subtração modular. O PumpControl JS legado usa subtração numérica comum. Com boot `0xfffff000` e avanço modular de 5.000 ms, now passa a 904: a diferença JS fica negativa, preservando indevidamente BOOT. Outros temporizadores poderiam divergir em ciclo, cooldown, gap e frescor quando alimentados com relógio uint32.

O SimulatedBoard v1 usa `Date.now() - epoch`, sem reduzir seu relógio de execução a uint32. Portanto, o ensaio não demonstra que o painel v1 falhe automaticamente aos 49,7 dias; demonstra incompatibilidade quando o motor JS recebe a mesma linha de tempo modular do Arduino. Regressão do relógio civil no v1 é um risco separado, não corrigido aqui.

### Correção isolada

O IsolatedController JS agora converte cada avanço modular válido para uma linha de tempo interna crescente, iniciada em zero no construtor. Os timestamps de sensores são convertidos pela idade modular, preservando validade/ausência. O motor existente recebe tempos consistentes sem alterar seus limites ou suas guardas. Estado desconhecido/reconexão não apagam tempos de cooldown por simples retomada.

Saltos regressivos/ambíguos de meia faixa uint32 ou mais falham fechados. A hipótese de amostragem é avanço observado menor que 2^31 ms (~24,85 dias) entre chamadas. Sem observações por uma volta completa, o relógio raw sozinho não prova quanto tempo passou; relógio do proprietário, expiração de comunicação e nova sessão continuam necessários. Não é uma correção universal para qualquer histórico temporal desconhecido.

### Evidências e limites

Paridade AVR/JS inclui boot atravessando wrap, duração máxima das três bombas, cooldown até nova partida permitida e reconstrução do objeto. O C++ operacional não mudou; seu cálculo modular já existia.

Para corrigir/alinhar o simulador operacional posteriormente: autorizar padronização do relógio em PumpControl/SimulatedBoard, testar origem e conversão de timestamps, pausas longas, saltos civis, múltiplas voltas, todos os limites e integração completa. Não promover o adaptador de testes silenciosamente ao runtime. Paridade completa do produto continua **não declarada**.

## H. Contrato v2 isolado e preservação do v1

O novo adaptador troca objetos de domínio com versão 2, sessão, revisão, sequência, perfil, modo, política, saídas e correlação de pedido. Heartbeat tem sequência própria para não renovar a validade dos sensores/estado. ACK só confirma causalmente pedido correspondente, não um botão/HTTP 200.

O adaptador suporta suspensão, retomada, manual e consulta. Não inventa uma implementação de agendamento condicionado no controlador: esse envio continua pendente e é recusado pelo adaptador. Sem parser UART, checksum novo ou serial física. Os testes v1 continuam usando o parser e checksum originais.

São necessárias antes da futura integração: negociação/capacidades no fio, contador durável de boot, tabela de razões, correlação, orçamento de todos os frames/RAM/stack e tratamento de sessão abortada. A versão v1 não recebe comando AUT-2, nem fallback setMode com significado diferente. Nenhuma importação foi adicionada ao server, DeviceLink, device-service, scheduler ou sketch operacional.

## I. Testes

Comando da suíte aplicável:

```powershell
node --test --test-concurrency=1 test/aut2-recovery.test.js test/automation-coordinator.test.js test/aut2-controller.test.js test/aut2-parity.test.js test/aut2-contract.test.js test/protocol.test.js test/auth.test.js test/phase2.test.js
```

Resultado final da execução ampla: **122 aprovados, zero falhas, zero cancelados, zero ignorados**, incluindo subtestes. São 19 testes AUT-2D novos, além dos contratos/regressões AUT-2A/B/C, protocolo, autenticação, CSRF, sockets e Fase 2. Duração reportada na execução final: aproximadamente 41,74 s.

Paridade:

```powershell
node scripts/check-aut2-controller.js
```

**3.307 snapshots C++/JS equivalentes**: 3.072 casos de boias/validade/bomba e 235 passos de cenários. Binário do harness: 25.790 bytes; não representa tamanho/SRAM do futuro sketch integrado. Executado com avr-g++ e avr8js já instalados, sem upload.

Cobertura nova: expiração independente de estado/heartbeat; ACK ausente/inválido/duplicado/tardio; prazo de aplicação; lease abortado; reinícios separados/conjuntos/durante pedidos; divergência de política/revisão; replay rejeitado; relógio regressivo; arquivo antigo/contraditório; lock residual; reprodução e correção isolada do wrap.

As primeiras verificações detectaram uma fixture com sequência de ACK já usada pelo state; foi corrigida para representar um ACK novo. A rejeição desse ACK duplicado era correta. Nenhuma expectativa de regressão anterior foi relaxada.

Não executados: hardware, porta serial real, MySQL real, Ollama real, reset físico, validação elétrica/hidráulica, testes visuais ou a suíte integral do repositório. Não foi necessária nova execução do sketch completo para provar uma mudança nele, pois nenhum arquivo de firmware recebeu mudanças nesta etapa; a paridade compila/executa os componentes C++ isolados existentes.

## J. Git, pendências e próxima aprovação

Todos os arquivos anteriores, inclusive não rastreados, foram preservados. As duas modificações rastreadas continuam sendo somente os quatro acréscimos da AUT-2B; as alterações AUT-2D estão nos quatro arquivos experimentais já não rastreados e nos três arquivos novos listados. Sem staging, commit, reset ou reescrita. Artefatos de compilação em `.data/aut2b-parity` continuam ignorados; arquivos de testes ficam em diretórios temporários próprios. Não foram reiniciados/encerrados servidor em uso, MySQL, Ollama ou programas do usuário.

AUT-2E não foi iniciada. Antes de habilitar qualquer UI, será necessário aprovar a integração backend/controlador/protocolo compatíveis; uma tela não cria essas garantias. Revisão específica ainda necessária para relógios operacionais, âncora durável/antirollback, recuperação assistida de lock e persistência do boot no controlador.

Uso de Arduino físico depende de nova autorização e validação própria; esta entrega não contém instruções de montagem ou testes elétricos. Software observa saídas lógicas e não comprova fluxo/parada mecânica. Firmware permanece NÃO VALIDADO fisicamente.

Concluída somente a recuperação isolada AUT-2D; aguardar avaliação do usuário antes de avançar.
