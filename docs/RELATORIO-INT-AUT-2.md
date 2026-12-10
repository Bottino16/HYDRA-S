# INT-AUT-2 — Persistência e relógios isolados

Data: 04/12/2026. Escopo: exclusivamente componentes de teste em computador. **SIMULAÇÃO; firmware NÃO VALIDADO fisicamente. Sem commits, integração operacional ou avanço para INT-AUT-3.**

## 1. Resultado e fronteiras

Implementados journal redundante de suspensão/épocas, recuperação conservadora, detecção de estado antigo sob hipótese de âncora independente, composição com controlador isolado existente e verificação de relógio raw uint32 contra um relógio proprietário monotônico de fixture. Componentes JavaScript e C++ são comparados em CPU AVR emulada.

Revisados PLANO-ATIVACAO-AUTOMACAO, CONTRATO-INT-AUT-1 e RELATORIO-INT-AUT-1, incluindo seus limites de persistência, frescor, temporização e autorização. Reutilizados IsolatedController AUT-2B/D, Control/PumpControl e regressões existentes. Nenhuma guarda de irrigação foi copiada para um motor novo ou flexibilizada.

O sistema ativo continua v1, com seus comportamentos anteriores, inclusive fallback AUTO por heartbeat. **Não há suspensão AUT-2 operando no painel.** Nenhum EEPROM/flash/arquivo de política real foi gravado; não houve enumeração/abertura serial, upload, acionamento físico ou conexão com placa.

## 2. Arquivos criados

| Arquivo | Finalidade |
| --- | --- |
| `test/support/int-aut2-persistence.js` | FakeNvm, FakeIndependentAnchor, formato mínimo, recuperação, journal JS e provisionamento explícito de fixtures. |
| `test/support/int-aut2-clock.js` | Conversão validada de tempo raw/owner, incluindo pausas ambíguas e falhas permanentes da instância. |
| `test/support/int-aut2-controller.js` | Composição privada com IsolatedController existente; boot persistido antes da sessão e inibição em falha. |
| `firmware/tests/support/IntAut2Persistence.h` | Contrapartes C++ do formato, recuperação, journal com dependências falsas e relógio. Não incluído por sda.ino. |
| `firmware/tests/int_aut2_tests.cpp` | Harness AVR com NVM/âncora em RAM e mailbox virtual. |
| `scripts/check-int-aut2.js` | Compilação e comparação C++/JS; diretório temporário exclusivo removido ao concluir. |
| `test/int-aut2.test.js` | 33 testes novos de persistência, falhas, isolamento, guardas, relógios e paridade. |
| `docs/RELATORIO-INT-AUT-2.md` | Este relatório e limites da entrega. |

Todos são novos. Arquivos preexistentes, inclusive não rastreados, foram preservados. Não foram alterados package.json, configuração real, v1, firmware operacional, permissões, banco, APIs, UI ou Ollama.

## 3. Formato mínimo e identidade

Dois slots de **32 bytes**, total de **64 bytes de NVM falsa**. A âncora falsa mantém separadamente o registro esperado de 32 bytes por identidade/domínio. Esses números são dimensões do modelo, não medição ou aprovação de capacidade/endurance de uma placa.

| Offset | Conteúdo |
| --- | --- |
| 0–1 | Magic HY. |
| 2 | Schema 1 deste registro isolado. Não é versão do protocolo serial. |
| 3 | Domínio: 1 controlador; 2 backend. Ambos são fixtures SIMULATION. |
| 4–7 | Identidade técnica uint32 não zero. |
| 8–11 | Geração de gravação uint32 não zero. |
| 12–15 | Época/boot uint32 não zero. |
| 16–19 | Maior revisão de suspensão registrada, uint32. |
| 20 | Valor fixo 1: SUSPENDED. Nunca armazena ENABLED ou uma ordem de ON. |
| 21–26 | Reservados zero, validados. |
| 27–30 | FNV-1a uint32 dos bytes 0–26, apenas integridade acidental. |
| 31 | Marca de conclusão A5. |

Contadores little-endian, sem wrap. Época incrementa a cada boot do proprietário; geração a cada registro diferente. Revisão não regride. Identidade/domain/schema incompatíveis, contadores inválidos/esgotados e estado ausente não criam autorização. IDs e valores fixos dos testes são fixtures, não identificação de produção.

O namespace separa backend/controlador. Não oferece seleção de HARDWARE, nem converte registros da simulação em autorização física. Antes de uma futura implantação, identidade da instalação, namespace da fonte e processo de provisionamento precisam desenho autorizado. Não existe formatação automática ao detectar NVM vazia/corrompida.

## 4. Gravação e recuperação

1. Validar a instância, o registro corrente, os dois slots e a âncora independente.
2. Conferir que ninguém alterou a reserva desde a abertura. A âncora falsa usa compare-and-swap atômico no modelo.
3. Reservar o registro novo primeiro na âncora, com geração/época/revisão correspondentes.
4. Invalidar a marca do slot alternativo, gravar os 31 bytes iniciais e escrever a marca final por último: **33 escritas simuladas por atualização**.
5. Ler de volta e exigir exatamente um slot íntegro que corresponda byte a byte à âncora. Só então atualizar o snapshot da instância/retornar sucesso.

Boot precisa concluir essa sequência antes de expor uma sessão. Uma falha deixa a instância indisponível para nova autorização. Como a reserva vem antes do slot, um corte posterior pode deixar âncora mais nova que a NVM: isso é **bloqueio deliberado**, não tentativa automática de voltar à política antiga.

Recuperação aceita o slot atual íntegro quando o slot anterior está danificado. Se o slot apontado pela âncora estiver danificado, não rebaixa para o antigo. Cópias idênticas ambíguas e registros íntegros que contradigam a âncora (geração, época ou revisão superior, ou mesmo número com outro conteúdo) são recusados.

Se a gravação terminou mas seu retorno se perdeu, o próximo boot encontra o registro novo e incrementa novamente: não reutiliza a época já consumida. Se a gravação não terminou, a recuperação fica bloqueada. A entrega **não implementa reparo/provisionamento assistido após essa falha**; uma futura recuperação deverá ser explícita, preservar provas e nunca zerar a política para liberar.

NVM/âncora indisponíveis, readback divergente, escrita perdida, writer concorrente ou rollback detectado inibem a fixture. Não há tarefa de produção, fsync ou teste de latência física; os objetos em RAM não podem demonstrar comportamento do disco/Windows ou queda elétrica real.

## 5. Persistência da suspensão e reinícios

`PersistentControllerFixture` encapsula o controlador isolado anterior, sem expor o seu motor. Seu construtor cria saídas lógicas OFF/UNKNOWN e reserva/verifica uma nova época antes de permitir conexão. Cada conexão recebe link crescente dentro do boot. O piso de revisão persistido é aplicado à inibição local após reconciliação de fixture, sem restaurar demanda antiga.

Suspender primeiro aplica a inibição na memória do controlador isolado; depois registra a revisão. Se o registro falhar, desconecta/inibe o componente e lança erro: não retorna confirmação de persistência. Leitura/verificação da política também acontece nas próximas operações; uma restauração detectada numa instância viva não é ignorada.

Retomada fica somente na RAM da execução atual e segue autorização/perfil/guardas do wrapper existente. O registro durável continua SUSPENDED. Reconstruir a instância nunca restaura ENABLED, pedidos manuais ou AUTO de um snapshot antigo. Novo pedido manual após suspensão conciliada continua possível, com todas as guardas existentes.

O domínio backend também recebe época nova no journal isolado; sua conversão para a época do modelo INT-AUT-1 foi testada sem restaurar ENABLED. **Não é integração com AutomationPolicyStore/AutomationCoordinator ou recuperação completa do processo operacional.** Os testes de recuperação anteriores continuam exercitando esses serviços sem alteração.

Nenhum heartbeat, tick ou repetição idempotente da mesma revisão grava NVM. Isso limita escritas no modelo. Não é cálculo de vida útil de EEPROM. Frequência real de boots/suspensões, falhas, armazenamento da âncora e endurance do componente escolhido continuam pendentes de verificação antes de definir layout físico.

## 6. Antirollback: garantia condicional e controle negativo

| Cenário | Resultado demonstrado |
| --- | --- |
| Restaurar só NVM/política antiga e manter âncora independente atual | Rejeitado após nova instância, mesmo com registro antigo íntegro. |
| Alterar revisão e recalcular checksum | Rejeitado se divergir da âncora íntegra. |
| Restaurar só âncora antiga, com registro mais novo ainda na NVM | Divergência detectada. |
| Corromper cópia atual, restando cópia antiga íntegra | Bloqueado; sem fallback para liberar. |
| Restaurar simultaneamente NVM **e** âncora para um par antigo coerente | **Não detectável por estes registros.** Teste negativo demonstra a limitação; boot continua inibido, mas não há prova de frescor absoluto. |

Não foi criado armazenamento real para a âncora. `FakeIndependentAnchor` fornece, apenas no computador, identidade, comparação e atualização atômica que sobreviveriam à recriação do journal enquanto esse objeto independente é preservado. Não é prova de que alguma âncora equivalente exista no notebook/Arduino.

FNV não é autenticação; a comparação com o registro esperado inteiro impede aceitar alterações divergentes sob a hipótese da âncora confiável, mas não protege contra um agente que controle ambos os armazenamentos. Processos reais, backups conjuntos, adulteração local, atomicidade/durabilidade e esgotamento do armazenamento independente exigem outra validação.

Assim, a etapa prova **o algoritmo isolado sob uma dependência explícita**, não antirollback completo do produto. A fonte real da âncora e sua política de restauração/recuperação continuam decisão técnica pendente. Não foram escolhidos serviço pago, hardware adicional ou alteração do ambiente para simular essa garantia.

## 7. Relógios C++/JavaScript

O adaptador AUT-2D já transforma avanços raw uint32 em tempo crescente para o motor JS e converte idade de sensores. Essa implementação preexistente não foi alterada. O clock novo acrescenta, na composição isolada, uma testemunha de continuidade pelo relógio monotônico do proprietário.

Domínio comum dos testes: raw uint32; owner inteiro monotônico em milissegundos de 0 a 2^53−1; avanço observado **menor que 2^31 ms** por amostra. Para esta fixture, ambos os relógios representam exatamente o mesmo passo em ms. Diferença raw modular precisa coincidir com o avanço owner. Relógio inválido/regressivo, divergência, meia faixa ou pausa de volta inteira invalidam permanentemente a instância.

São comprovados: wrap próximo de FFFFFFFF, progresso através de seis voltas observadas em passos válidos, regressão, limite de meia faixa, perda de uma volta completa e valores owner grandes. C++ e JavaScript concordam nos 36 vetores de relógio novos. A composição com o wrapper existente exercita máximo de ciclo e cooldown das três bombas atravessando wrap, preservando limites.

Uma pausa de uma volta completa não pode parecer intervalo zero apenas porque raw ficou igual: owner revela a ausência de observação. O componente fica inibido, exige reconstrução/reconciliação e não corrige o timestamp para parecer recente. Leituras null/vencidas continuam inválidas; heartbeat/persistência não rejuvenescem sensores.

**Limites:** clocks reais independentes têm deriva/jitter e amostragem, portanto a igualdade exata desta fixture não é algoritmo pronto para dois relógios de hardware. A fronteira de amostragem/tolerância precisa ser projetada e testada antes de integração. Não foram alterados PumpControl, SimulatedBoard, Config, relógios civis/operacionais ou firmware. Não se declara equivalência universal para pausas não observadas ou qualquer linha do tempo, nem que o painel v1 falhe automaticamente a cada 49,7 dias.

## 8. Testes e evidências

Os testes novos cobrem:

- Todos os 256 erros de um bit em registro e validação de schema/identidade/domínio.
- Cortes antes de cada uma das 33 escritas de atualização e conclusão completa; interrupção em cada byte do provisionamento explícito.
- Recriação do journal/controlador, suspensão retida, época inédita e retorno perdido após commit.
- Slots corrompidos/ambíguos, backup antigo, checksum recalculado, âncora indisponível e controle negativo de restauração conjunta.
- Conflito entre escritores, readback, escrita perdida e limites dos contadores.
- Inibição em falha, ausência de escrita por heartbeat/tick, guardas SOIL_WET/sensor/origem/duração.
- Ciclos/cooldown atravessando wrap, sensor ausente/vencido, relógio owner e paridade em AVR emulado.
- Ausência de imports dos componentes novos no runtime, VERSION ativo 1 e regressões anteriores.

Comando de execução ampla:

```powershell
node --test --test-reporter=spec --test-concurrency=1 test/int-aut2.test.js test/int-aut1-contract.test.js test/automation-presentation.test.js test/aut2-recovery.test.js test/automation-coordinator.test.js test/aut2-controller.test.js test/aut2-parity.test.js test/aut2-contract.test.js test/protocol.test.js test/auth.test.js test/phase2.test.js
```

Resultado final: **215 testes aprovados, zero falhas, zero cancelados e zero ignorados**, incluindo subtestes; duração **37,42 s**. São 33 testes novos INT-AUT-2 e as 182 regressões selecionadas da entrega anterior. A suíte selecionada inclui autenticação/CSRF/permissões/sockets, contratos, controlador/simulador, recuperação/store, apresentação, histórico/CSV e scheduler. Não é a suíte integral do repositório. Testes existentes usam memória/transportes falsos e diretórios temporários; o fallback MySQL de regressão usa explicitamente porta 1 indisponível, sem escrita/migração no MySQL da instalação.

Paridade nova: **458 vetores**, sendo 274 de formato/recuperação, 148 snapshots da sequência de journal/NVM/âncora e 36 de relógio. As 148 observações correspondem a 37 casos com quatro snapshots cada; não representam 148 cortes físicos. As falhas de escrita são operações de RAM interrompidas, não eventos elétricos.

O runner compila somente `firmware/tests/int_aut2_tests.cpp` com o toolchain AVR já instalado e executa com avr8js. Não instala ferramentas, não chama upload e não inclui os novos headers no sketch operacional. Seu diretório temporário é removido em finally. A regressão AUT-2B/D continua com o harness isolado preexistente.

Tamanho reportado do harness novo: **7.020 bytes de binário de teste completo**, não orçamento do sketch futuro. SRAM/stack/worst case do firmware integrado e endurance física não foram aprovados nesta etapa.

## 9. Preservação e Git

Não houve alteração de arquivos anteriores: os **304 arquivos** rastreados/não rastreados do manifesto inicial permaneceram idênticos por comparação SHA-256 ao final; nenhum ausente e somente os oito arquivos desta entrega acrescentados. As duas modificações rastreadas preexistentes continuam em `firmware/sda/Control.h` e `src/pump-control.js`, com duas linhas aditivas cada da AUT-2B. Nenhum desses acréscimos foi feito nesta entrega.

Sem staging, commits, reset, reescrita ou publicação. Sem alteração de `.env`, serviços em uso, banco, permissões, v1, UI ou Assistente. Nenhuma comunicação com Arduino ou atuador físico. Mudanças somente nos oito arquivos novos listados acima.

## 10. Limitações e pendências

1. NVM e âncora são falsas; falta armazenamento físico/durável real, sua fonte confiável, atomicidade e processo de recuperação autorizado. Não usar flags de fixture como prova de boot/antirollback na implantação.
2. Reserva avançada seguida de corte bloqueia a recuperação automática. Reparação assistida está pendente, sem apagar histórico nem autorizar AUTO por formatação.
3. Falha simultânea/restauração dos dois armazenamentos não tem frescor comprovável. Garantia absoluta de antirollback não é declarada.
4. Layout real, desgaste, SRAM/stack, disponibilidade da âncora e diferenças do hardware precisam avaliação posterior; não foram inferidos da capacidade de compilar um harness.
5. C++/JS são equivalentes nos vetores exercitados. Journals ainda não foram compostos com a totalidade do sketch/controlador C++ e dos serviços de produção. Nenhum driver EEPROM foi escrito.
6. Clock owner/raw usa passo exato de fixture; falta projeto da fronteira de relógios/amostragem real, inclusive pausas do processo e deriva.
7. Expiração local de pedidos em espera, negociação/capacidades por bytes, todos os frames, ACK/RESULT no fio e integração do coordenador/UI permanecem posteriores. Não foi iniciada INT-AUT-3.
8. Não há garantia física de inibição/parada ou de sensores, relés e hidráulica. Firmware NÃO VALIDADO fisicamente.

## 11. Próxima prioridade indicada pelo usuário: MON-HW-1

Registrada como prioridade pretendida, **não iniciada/autorizada por esta entrega**. O escopo a preparar será monitoramento do Poço e Caixa por sensores de distância, escolha de exibição percentual/litros e Rio explicitamente simulado.

Antes de implementar: auditar quais distâncias existem de fato no firmware/telemetria, confirmar sensores/modelo/posicionamento previstos e verificar contratos v1 sem presumir sensor percentual nas boias. Litros dependem de geometria/capacidade e calibração verificadas; não converter porcentagem em volume inventado. É necessário distinguir leitura física, cálculo/calibração, simulação e indisponibilidade por reservatório. Qualquer mudança de pinos, protocolo, firmware ou hardware exigirá escopo/aprovação próprios, preservando guardas e validação supervisionada separada.

Não há alteração de MON-HW-1 nesta etapa. A continuidade será escolhida pelo usuário, sem avançar automaticamente para INT-AUT-3.

## 12. Fechamento da verificação

Execução ampla final: 215/215 em 37,42 s. Paridade nova: 458/458 vetores; physicalHardware=false. A execução intermediária de 214 testes ocorreu antes do cenário adicional de âncora antiga; não somar as duas execuções como testes distintos.

JavaScript dos cinco arquivos novos passou em node --check. git diff --check sem erros; apenas o aviso preexistente de normalização CRLF/LF em pump-control.js. O diff rastreado continua mostrando somente quatro linhas aditivas preexistentes; arquivos desta entrega seguem não rastreados, sem staging/commit.

Nenhuma prévia ou serviço do projeto foi iniciado/encerrado para esta entrega. Servidores locais efêmeros são apenas os das regressões existentes, encerrados pelos próprios testes. Não foram modificados segredos, configuração ou dados persistentes do usuário. Os modelos de persistência novos operam exclusivamente em memória.

Concluída a implementação isolada INT-AUT-2 com as limitações expressas acima. Não há aprovação de funcionamento físico, antirollback real completo ou ativação operacional. Aguardar avaliação do usuário; MON-HW-1 registrada como próxima prioridade pretendida, sem avanço automático para ela ou para INT-AUT-3.
