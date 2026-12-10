# MON-HW-5 — Preparação final observadora

04/12/2026. **Preparação de software concluída; aquisição física NÃO concluída.** Sem abertura serial, upload, cargas, instalação, commits ou ativação de INT-AUT-3/AUT-2.

## Resultado concreto

O mesmo receptor MON-HW-4 foi reutilizado numa composição isolada de backend com entrada virtual exclusivamente receptora. O fluxo exercitado é: mensagens fragmentadas de dois sensores → integridade/sessão/tempo → núcleo MON-HW-3 → conversão MON-HW-1 → GET autenticado isolado → apresentação existente da Water Experience em modo TESTE, com preferência %/L independente. Nenhuma leitura de teste foi promovida a física.

A proposta de firmware observador, contrato das mensagens, inventário de pinos, checklist e critérios de validade estão em [CONTRATO-MON-HW-5.md](CONTRATO-MON-HW-5.md). Foi escolhida a **proposta documental de firmware**, opção autorizada no pedido. Não foi criado sketch com mapeamento inventado ou copiado o firmware de controle para fingir que seria passivo.

## Auditoria de prontidão

Lidos os quatro relatórios MON-HW, CONTRATO-INT-AUT-1 e RELATORIO-INT-AUT-2; inspecionados receptores, núcleo C++/JS, calibração, serviço/rotas/painel e firmware Uno atuais.

| Camada | Situação após esta etapa |
| --- | --- |
| Driver lógico de dois sensores | Reutilizado; 156 observações C++/JS em AVR emulado continuam aprovadas. Captura GPIO não implementada. |
| Mensagem observadora | Schema TEST 1 preservado; schema TEST 2 acrescenta atraso real de subida e limites de perfil. Não altera v1 operacional. |
| Backend | Composição RX-only virtual e rota GET isolada preparadas; não montadas em server.js. |
| Water Experience | Mesmo componente e preferências exercitados com injeção explícita TEST; caminho padrão continua o anterior. |
| Firmware observador | Proposta específica pronta; sketch/emissor/ISR e pinagem física pendentes. |
| Arduino real | Não consultado, conectado, gravado ou validado. |

O Uno/ATmega328P é o alvo do código, não confirmação da placa disponível. O sketch operacional roda automação, relés e parser, e retorna AUTO sem heartbeat. Não é base segura para uma leitura física passiva simplesmente mudando SIMULATE=false. As cinco boias e SOIL_WET continuam no caminho operacional independente, inalterado.

## Arquivos

Novos:

1. `src/monitoring/hc-sr04-monitor.js`: implementação JS MON-HW-3 movida, sem alterar decisões/filtros.
2. `src/monitoring/reservoir-observer.js`: implementação MON-HW-4 reutilizada, com schema 2, snapshot sem avanço da aquisição e idade por amostra.
3. `src/monitoring/observer-backend.js`: composição opt-in virtual, assinatura RX-only e ciclo de vida protegido contra callbacks antigos.
4. `src/routes/observer-preview-routes.js`: fábrica GET autenticada isolada, no-store, sem ingestão ou comando.
5. `test/observer-backend.test.js`: 16 testes novos de comunicação, backend, autenticação e apresentação.
6. `docs/CONTRATO-MON-HW-5.md`: contrato, proposta de firmware e checklist.
7. Este relatório.

Modificados:

- `test/support/hc-sr04-monitor.js` e `test/support/reservoir-observer.js`: reexports de compatibilidade para os testes/scripts anteriores. Não existem dois motores de aquisição nem dois receptores copiados em execução.
- `public/reservoir-monitoring.js`: opção de injeção `observerPreview` por função para harness, rotulagem TESTE, distância informativa, frescor próprio e preservação dos seletores existentes. Essa opção não é passada pela maquete ativa nem escolhida por query/body/env.
- `test/hc-sr04-monitor.test.js`: fronteira de isolamento atualizada para os dois módulos movidos a src; controle ativo permanece excluído. Novo teste de grafo comprova que server.js não alcança os componentes observadores.
- `test/reservoir-observer.test.js`: cenário de snapshot passa a exigir que uma consulta não rejeite um frame atrasado ainda válido. Justificativa: HTTP/UI não devem avançar o cursor de aquisição. Não foram alterados limites, travas ou expectativas dos testes operacionais.

## Correções e detalhes de integração

### 1. Reuso sem dependência de test no backend

Núcleo e receptor foram movidos para src/monitoring, mantendo reexports nos caminhos anteriores. O núcleo JS mudou somente o caminho do import do modelo. C++ operacional e de teste não receberam mudanças. Os novos módulos continuam fora do grafo de imports ativo.

### 2. Temporização do ECHO

O schema 1 reconstruía a subida sempre em startedUs+100. Isso é fixture, não captura real. O schema 2 acrescenta riseDelayUs, validado com pulseUs contra o timeout e incluído no checksum. Timeout exige ambos os dados de eco nulos. IDs têm até 16 caracteres e boot/sequence são uint32 sem wrap. A compatibilidade antiga é explícita, não tradução para protocolo de bombas.

### 3. Consultar não altera aquisição

Antes, snapshot avançava o núcleo e podia recusar um frame com aquisição anterior à consulta, mesmo ainda recente. Agora uma cópia do núcleo verifica o vencimento para apresentação, preservando o cursor real. O relógio monotônico do proprietário, sequência e ordem de aquisições continuam obrigatórios. Frames realmente antigos, futuros ou fora de ordem continuam recusados.

### 4. Observação independente da operação

ObserverBackend aceita somente interface virtual fechada kind/subscribe; não possui porta, open, write, heartbeat ou command. Construtor não assina nada automaticamente. Eventos connect/data/disconnect/error ficam em memória. Detach invalida callbacks de gerações anteriores, limpa recepção e não permite que um callback antigo derrube a sessão nova.

A fábrica de rota exige middleware de autenticação e req.user reconhecido, disponibiliza somente GET e não é montada no servidor. O teste HTTP delega a verificação ao /api/me da aplicação atual em memória: login, cookie, MASTER/CLIENTE, logout e bloqueio operacional de CLIENTE usam os mecanismos existentes. Não foi criada autenticação alternativa de produção.

### 5. Apresentação existente

Prévia somente aceita mode/source TEST e physical=false. Os mesmos nós do Digital Twin recebem valores, com rótulo TESTE · sem leitura física. Rio continua 50% SIMULADO e ilustrativo. Uma distância filtrada pode ser informativa sem calibração; percentual requer calibração e litros requerem também parâmetros volumétricos. Volume continua ESTIMATIVA de água armazenada.

Preferências continuam no mesmo armazenamento por conta/navegador, independentes para Poço/Caixa. Não se altera o significado do percentual de altura ao escolher litros. Campos de calibração ficam sem gravação no harness. O caminho normal, sem observerPreview, mantém rotas e autorização anteriores. A prévia não deduz o estado operacional/boias a partir dos sensores observadores.

Idade da amostra vem do domínio monotônico do receptor e o navegador soma o tempo desde o início da solicitação, incluindo atraso de entrega. Receber uma resposta HTTP tardia não rejuvenesce o sensor. Não se converte micros remoto em hora civil.

## Testes e evidências

Execução final selecionada: **328 aprovados; zero falhas, cancelados ou ignorados**, duração **66,94 s**. Inclui os 312 anteriores selecionados e 16 novos; não é a suíte integral do projeto.

```powershell
node --test --test-reporter=spec --test-concurrency=1 test/observer-backend.test.js test/reservoir-observer.test.js test/hc-sr04-monitor.test.js test/reservoir-monitoring.test.js test/water-experience.test.js test/settings-ui.test.js test/ui-navigation.test.js test/int-aut2.test.js test/int-aut1-contract.test.js test/automation-presentation.test.js test/aut2-recovery.test.js test/automation-coordinator.test.js test/aut2-controller.test.js test/aut2-parity.test.js test/aut2-contract.test.js test/protocol.test.js test/auth.test.js test/phase2.test.js
```

Cobertura nova: inicialização sem conexão; interface virtual sem open/write; dois canais e subida variável; perfil/tamanho de frame; temporização/fonte inválidas; timeout e faixa; snapshot sem efeito de aquisição; perda/erro/reinício/reconexão; calibração/capacidade ausentes; callback antigo; sessão HTTP real e no-store; ausência de ingestão; CLIENTE sem permissão operacional nova; logout; distância/%/L no componente real; fonte física recusada; atraso no navegador; grafo ativo isolado.

A paridade MON-HW-3 executada nas regressões continua em 156 observações, sete grupos, physicalHardware=false. O harness C++ compila para ATmega328P, mas não implementa o encoder schema 2. Não declarar interoperabilidade por bytes Arduino/Node com base nesse teste.

JavaScript novo/alterado passou em node --check. git diff --check sem erros; somente avisos preexistentes de finais de linha. As primeiras verificações identificaram um teste antigo que proibia o nome do núcleo em qualquer arquivo src; atualizado para a nova localização isolada e acrescentada verificação transitiva de imports do servidor. Nenhum teste operacional foi reduzido para obter aprovação.

Testes usam JSDOM, fontes virtuais, servidores locais efêmeros, DB_MODE=memory e diretórios temporários. O fallback legado de MySQL usa porta indisponível do próprio teste; não foram modificados dados MySQL reais. Não houve upload, enumeração/abertura serial, instalação de porta virtual no Windows, leitura do Ollama ou atuação física. Os dispositivos virtuais são objetos em memória, não COM físicas.

## Limitações e pendências práticas

1. Firmware observador é proposta. Faltam driver GPIO/ISR, emissor C++ e seu orçamento integrado. Mapa do segundo sensor não foi presumido.
2. CHECKSUM não autentica origem. O receptor recusa HARDWARE; identidade/build, anúncio, boot durável e procedência real continuam bloqueadores da promoção de origem.
3. Âncora temporal exata é injetada nos testes. Ainda faltam limites medidos de latência, deriva, buffering USB e estratégia de reconexão física. Não há antirollback físico/garantia após restaurar toda a memória.
4. Abertura USB pode reiniciar a placa; consultar a [documentação oficial do Uno Rev3](https://store.arduino.cc/products/arduino-uno-rev3). A existência de canal sem write não elimina efeitos do USB/reset. Não houve tentativa de desabilitar esse mecanismo.
5. Não há adaptador de COM real nesta entrega nem montagem da nova rota em server.js. A apresentação TEST só é ativada explicitamente pelo harness. Não há novo botão de operação no painel ou alteração de .env.
6. Schema detalhado não deve ser enviado automaticamente no baud operacional 9600. Contrato inclui candidato dedicado, limites de emissão e orçamento a comprovar no Uno; nenhuma configuração real foi alterada.
7. Faltam fabricante/variante, geometria, capacidades e distâncias calibradas. Recipientes rasos podem ser incompatíveis com a zona útil. As boias permanecem independentes.
8. Não houve inspeção visual pintada em navegador nem capturas novas. Testes JSDOM verificaram o componente/DOM e unidades; regressões preservam estrutura/cascata, mas não equivalem a validar toque/layout real.

## Avaliação e próxima aprovação

Para repetir a preparação virtual sem hardware: `node --test --test-reporter=spec test/observer-backend.test.js`. Não é necessário iniciar o servidor normal, alterar .env ou conectar uma placa. A rota isolada só existe nos testes; não há novo endereço de produção para abrir no navegador.

Preencher o checklist do contrato antes da próxima etapa. A sequência proposta é: confirmar montagem/medidas e aprovar mapa; implementar/buildar emissor/captura e validar bytes/recursos em computador; aprovar transporte USB exclusivamente observador e sua identidade/tempo; somente então autorizar ensaio supervisionado, inicialmente sem bombas energizadas, com adulto responsável e profissional qualificado. Depois das evidências, autorizar montagem da fonte física no backend/painel. Não há procedimento de energização ou upload nesta entrega.

Distância recebida não é automaticamente uma leitura física válida; percentual/litros exigem adicionalmente calibração documentada. Não declarar os sensores ou o firmware validados por regressões simuladas. INT-AUT-3 e ativação AUT-2 permanecem pendentes de autorização.

## Git e preservação

Manifesto inicial: **329 arquivos preexistentes** rastreados ou não rastreados. Destes, 324 permaneceram idênticos por SHA-256 e cinco receberam somente as alterações desta entrega listadas acima; nenhum removido. Sete arquivos novos. O arquivo public/reservoir-monitoring.js já era não rastreado e sua edição não aparece em git diff comum; foi conferida pelo manifesto.

As sete modificações rastreadas de etapas anteriores em Control.h, arthur.html, digital-twin.js, maquete.js, settings-view.js, server.js e pump-control.js permaneceram idênticas ao início desta etapa. Também preservados documentos/contratos anteriores, firmware/protocolo operacionais, configurações reais e demais não rastreados. Sem git add, commits, reset, publicação ou encerramento de serviços em uso.

MON-HW-5 encerrada em software isolado. Aguardar aprovação; aquisição física e funcionamento de bombas NÃO VALIDADOS.
