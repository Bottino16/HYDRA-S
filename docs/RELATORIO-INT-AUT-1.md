# Relatório INT-AUT-1 — Contratos e compatibilidade

Data: 02/12/2026. Concluída somente a entrega de contratos/modelos/testes isolados. **Sem ativação operacional, sem commits. SIMULAÇÃO; firmware NÃO VALIDADO fisicamente.**

## A. Contratos definidos e fronteiras

Contrato complementar: `docs/CONTRATO-INT-AUT-1.md`. Referências obrigatórias revisadas: plano de ativação, pendências, AUT-1, planejamento AUT-2, contrato AUT-2A e relatórios AUT-2A–E. Inspecionados os codecs/link/transporte v1, Config/Control/sketch, SimulatedBoard, wrappers C++/JS, adaptador local e coordenador/store isolados.

O modelo executável novo representa **somente o contrato de integração**: negociação, capacidades, correlação, revisões, estados de pedido, evidência e prazos. Complementa a AUT-2A sem substituir aquele modelo, os motores ou o coordenador. Não faz cálculo agronômico, I/O, acesso a APIs ou atuação. Não é importado pelo sistema ativo.

Diferenças formais fechadas nesta entrega:

- ACK aceito é diferente de RESULT aplicado, STATE observado e confirmação de persistência.
- Revisão solicitada e `confirmedRevision` são campos diferentes. Saída conhecida anterior não comprova nova suspensão.
- Negociação exige anúncio e resposta consistentes, fonte/dispositivo esperados e pré-condições de frescor confiáveis.
- Retomada exige ação MASTER, sessão/revisão/perfil vigentes e resultado causal; consulta não autoriza AUTO.
- Especificação de mensagens antigas, prazos independentes, falhas, prioridade e requisitos antirollback.

Os formatos finais por bytes, tabela compacta v2, recursos do firmware completo e durabilidade continuam **pendentes**, não foram artificialmente aprovados. D01–D08 preservadas, sem suspensão individual ou exceção a SOIL_WET.

## B. Arquivos

Criados exclusivamente nesta entrega:

1. `docs/CONTRATO-INT-AUT-1.md` — contrato semântico, matriz, mensagens, temporização, persistência futura, limites e preparação Arduino.
2. `test/support/int-aut1-contract.js` — modelo/validador puro com dependências técnicas injetadas, sem imports operacionais ou rede.
3. `test/int-aut1-contract.test.js` — 45 testes determinísticos novos, incluindo isolamento/v1.
4. `docs/RELATORIO-INT-AUT-1.md` — este relatório.

Nenhum arquivo preexistente foi alterado. Os 300 arquivos rastreados/não rastreados presentes no manifesto inicial foram comparados por SHA-256 ao final; preservação conferida separadamente da comparação com HEAD, pois já havia alterações de outras etapas.

## C. Matriz v1/v2

| Par | Regra do futuro fluxo AUT-2 |
| --- | --- |
| Atual v1 / atual v1 | Baseline mantido; não oferece suspensão AUT-2. |
| Backend futuro / somente v1 | Legado identificado; atuação AUT-2 negada, sem tradução para setMode. |
| Backend v1 / controlador futuro | Controlador novo deverá rejeitar atuação legada e manter inibição. Requisito, não firmware implementado. |
| Futuro / futuro compatível | Negociar e reconciliar antes de admitir atuação autorizada. |
| Desconhecido, incompatível, silêncio ou negociação incompleta | Não habilitar AUT-2 nem presumir dados/estado confirmados. |

Essa matriz é exercitada semanticamente com mensagens simuladas. **Não representa interoperabilidade serial demonstrada com dispositivo v1/v2.**

## D. Negociação de capacidades

HELLO → negociação vinculada à época/sessão → RECONCILING → STATE recente coerente. Nenhuma dessas etapas libera AUTO. O contrato lista oito capacidades obrigatórias e uma opcional (`conditionalSchedule`); suporte a manual não implica suporte a agendamento condicionado.

Validador recusa campos extras/ausentes, tipos errados, capacidades repetidas/desconhecidas e política/modo contraditórios. Identidade USB/porta não serve como prova de compatibilidade. O modelo não cria parser UART ou canal físico.

## E. Correlação e confirmações

Chave: identidade/origem do canal + backendEpoch + session (boot/conexão) + command + revision. Perfil e efeito lógico também precisam corresponder ao pedido.

Estados recebidos/admitidos/TRANSMITTING/SENT/ACCEPTED_PENDING/CONFIRMED/REFUSED/CANCELLED/UNKNOWN são distintos. ACK positivo não atualiza saída. RESULT aplicado válido pode confirmar mesmo se o ACK de aceitação se perdeu; nenhuma confirmação tardia reabre pedido terminal. STATE posterior observa o presente sem fabricar o sucesso causal de um pedido incerto.

Mapeamento de ID interno textual ao contador compacto é especificado sem truncamento ou colisões; nenhum ID do coordenador foi mudado. Idempotência exige autor, autorização vigente e intenção idênticos. Mudança de payload com mesma chave é erro.

## F. Revisões, reinícios, mensagens antigas e antirollback

Épocas/sessões antigas, sequência repetida e revisão menor não concluem pedido nem renovam evidência. Revisão inesperadamente maior gera divergência, não autorização. Reinício invalida observação/fila e não restaura ENABLED ou ON.

O modelo recebe âncora/revisão conhecida e prova de boot como **fatos abstratos de teste**. Não os produz, não os grava e não confia em flags do cliente. Sem prova, fica FRESHNESS_UNPROVEN. A recusa de backup menor que uma âncora confiável está especificada, mas implementação/durabilidade da âncora não foram feitas.

Persistência mínima de boot, verificação, esgotamento e proteção contra escrita interrompida pertencem à INT-AUT-2. Restauração completa de backup antigo não é detectável apenas por hash/checksum/duas cópias; fonte independente e ameaça coberta precisam revisão. Recuperação de divergência persistente exige caminho autorizado posterior, não apagar ou zerar política para desbloquear.

## G. Prazos e falhas

Baseline somente do modelo: negociação 5 s; reconciliação 5 s; fila 5 s; transmissão 1 s; ACK 2,5 s; aplicação 5 s; STATE 5 s; heartbeat 10 s. Não houve mudança de configuração ou de temporizadores existentes.

Fila vence antes de transmissão: CANCELLED. Transmissão/ACK/aplicação incertos: UNKNOWN, sem OFF presumido. STATE vencido: null nas saídas atuais. Heartbeat e ACK não rejuvenescem sensores/estado. Relógio regressivo falha conservadoramente.

Espera local deverá expirar ou ser recusada sem alterar cooldown/gap/ciclos. A expiração local ainda não está implementada no controlador; testar um prazo do observador não comprova que uma intenção remota expirou.

Prioridade de suspensão e independência de fsync estão contratadas, **não demonstradas sob disco bloqueado/transmissão real**. Os eventos transmit/transmitted são fatos simulados, não implementação de fila serial. Não há promessa de tempo físico total de desligamento.

## H. Testes executados

Execução final, após os ajustes do modelo e das fixtures:

```powershell
node --test --test-reporter=spec --test-concurrency=1 test/int-aut1-contract.test.js test/automation-presentation.test.js test/aut2-recovery.test.js test/automation-coordinator.test.js test/aut2-controller.test.js test/aut2-parity.test.js test/aut2-contract.test.js test/protocol.test.js test/auth.test.js test/phase2.test.js
```

**182 testes aprovados, zero falhas, zero cancelados, zero ignorados.** Duração reportada: **39,44 s**. Inclui subtestes: 45 novos INT-AUT-1 + as regressões selecionadas anteriores. Não é a suíte integral do repositório, nem 182 provas de integração v2.

Execução individual final do novo arquivo: **45/45**, aproximadamente 0,26 s. Uma execução ampla intermediária tinha 180 testes, antes dos dois cenários adicionais; não somar as execuções como testes diferentes.

| Cenários exigidos | Evidência |
| --- | --- |
| Negociação compatível/incompatível, v1, silêncio, falha/incompletude | Testes novos de HELLO/capacidades/NEGOTIATED/legacy/deadlines. |
| ACK válido/duplicado/atrasado/de outra sessão | Aceitação sem aplicação, prazo não renovado, terminal não reaberto, correlação integral. |
| Revisão antiga/suspensão solicitada/confirmada | Descarte sem frescor; saída ON continua conhecida até RESULT; confirmedRevision distinto do alvo. |
| Retomada sem autorização/estado ENABLED sem resultado | Recusa MASTER/CLIENTE, saídas/perfil/condições, nenhuma liberação por telemetria isolada. |
| Reconexão/comando antigo/reinício na negociação | Novo link/boot/época; pedidos antigos UNKNOWN e resultados antigos ignorados. |
| Estado vencido/divergência | Saídas null, não OFF; heartbeat e STATE têm prazos independentes; revisão superior não libera. |
| Fila, transmissão, ACK e aplicação | Inícios distintos; espera longa antes do ACK não usa o prazo de aplicação errado. |
| Mensagens inválidas | Esquema fechado, tipos/ranges, nulidade, contradições, sequência/identidade inválidas. |
| Proteções e v1 | Guardas consumidas no contrato + regressão dos wrappers/motores existentes; v1 VERSION=1, fixture de checksum e regressões de protocolo/link. |

As primeiras execuções encontraram duas fixtures novas incorretas: RESULT herdava um campo exclusivo de STATE e o valor esperado do checksum v1 estava errado. Corrigidas somente as fixtures novas; nenhum teste antigo ou regra ativa foi relaxado. Depois foram acrescentados os testes de revisão confirmada e alteração de perfil antes do despacho.

Regressões incluem paridade C++/JS em CPU AVR emulada, AUT-2A–E, autenticação/CSRF/sessões/permissões, sockets, simulação, scheduler, histórico/CSV e apresentação em JSDOM. A compilação de harness existente gera artefatos ignorados sob `.data/aut2b-parity`; testes de store usam diretórios temporários. Não houve upload, enumeração serial ou comunicação com placa.

O teste existente chamado “fallback real quando MySQL não responde” usa explicitamente porta 1 indisponível para exercitar recuperação; não configura, migra ou escreve no MySQL da instalação. Aplicações de teste usam memória, serviços falsos e portas locais efêmeras; servidor em uso não foi reiniciado/encerrado. Nenhuma chamada ao Ollama foi necessária.

**Não executados/não aprovados nesta etapa:** bytes completos v2, framing/checksum v2, interoperabilidade Node/C++ de mensagens novas, SRAM/stack do sketch integrado, persistência/EEPROM, antirollback efetivo entre restaurações, prioridade sob I/O travado, expiração remota, hardware ou validação física. Nenhuma tela foi modificada; não houve validação visual nova.

## I. Preservação do v1

- Nenhum import INT-AUT-1 em src/public/server/firmware operacional, conferido pelo teste.
- VERSION ativo continua 1, com fixture byte a byte de heartbeat/checksum original e regressões de corrupção/duplicidade/ACK/fila/timeout.
- Guardas e constantes ativas não foram alteradas. SOIL_WET permanece; não foram alterados firmware, protocolo, permissões, `.env`, APIs, banco ou UI.
- O fallback AUTO por heartbeat do baseline v1 continua passando. Isso comprova preservação, **não** a nova suspensão duradoura.
- Manifesto de hashes compara arquivos preexistentes, inclusive os não rastreados, independentemente de HEAD.

## J. Dependências para INT-AUT-2

Depende de **nova autorização**: implementar/testar persistência mínima e relógios nos componentes isolados, com NVM falsa, escrita interrompida, corrupção, contador esgotado, reset, restauração e identidade da instalação. Definir origem da âncora e limites da garantia; nenhuma flag de fixture pode ser promovida como prova real. Preservar Control/PumpControl como fonte das guardas.

INT-AUT-2 não foi iniciada. Bytes, integração do servidor/painel e ativação continuam em subetapas posteriores. Decisões de layout de armazenamento, recursos reais e eventual alternativa antirollback permanecem para revisão, sem mudança implícita de escopo.

## K. Arduino e riscos pendentes

Alvo do firmware/build confirmado no repositório: UNO R3/ATmega328P, core Arduino AVR, toolchain AVR e drivers locais do sketch. Modelo/revisão real da placa montada e firmware instalado não foram verificados. Sem instalação, gravação, acionamento ou instruções elétricas.

Riscos bloqueantes: ausência de boot/época duráveis comprovados, codec novo completo, expiração local, confirmação real de perfil/resultado, reconciliação com todas as origens, orçamento de recursos e prova de prioridade. A montagem física não elimina esses bloqueadores.

Validação supervisionada futura exige aprovação própria, adulto responsável e profissional qualificado, revisão de documentação/compatibilidade e medidas de segurança. Comunicação sem atuação e ensaios físicos são etapas distintas. Software/emulação não comprova relés, fonte, sensores, vazão ou parada mecânica. Firmware continua NÃO VALIDADO fisicamente.

## L. Git e encerramento

Sem staging, commits, reset, publicação ou reescrita. Permanecem as duas modificações rastreadas preexistentes: `firmware/sda/Control.h` e `src/pump-control.js`, duas linhas aditivas em cada, da AUT-2B. Permanecem todos os arquivos não rastreados anteriores. Somente os quatro arquivos INT-AUT-1 acima foram acrescentados.

`git diff --check` não apontou erro de whitespace; há o aviso preexistente de normalização CRLF/LF em pump-control.js. O diff rastreado continua com quatro linhas adicionadas das etapas anteriores, não desta entrega.

Para revisar sem atuação: ler CONTRATO-INT-AUT-1 e executar apenas o teste novo com `node --test test/int-aut1-contract.test.js`. Ele não sobe servidor, não cria política real, não conecta serviços nem abre portas. Não tentar habilitar botões para avaliar este contrato.

Concluída somente a INT-AUT-1. Aguardar avaliação e aprovação antes de INT-AUT-2 ou qualquer integração operacional.
