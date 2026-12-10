# AUT-2E — Interface demonstrativa da automação

Data: 02/12/2026. Somente apresentação e integração isoladas. SIMULAÇÃO; firmware NÃO VALIDADO fisicamente. Nenhum commit.

## A. Componentes e escopo

Criada uma pré-visualização independente em `docs/prototipos/aut2e/index.html`. **Não está no painel operacional e não executa ações de suspensão/retomada.** As interações disponíveis são selecionar um cenário ilustrativo, trocar papel ilustrativo, trocar tema e consultar exemplos de mensagens.

A apresentação reutiliza a identidade azul/ciano e os tokens de `public/ui-foundation.css`, sem alterar esse arquivo: cabeçalho, cartão de política, intenção versus confirmação, ações futuras desativadas, três saídas ilustrativas e exemplos de avisos. Nenhuma biblioteca, CDN, fonte remota, imagem gerada ou dependência foi adicionada.

A inspeção encontrou os comandos atuais em `public/maquete.js`: as três bombas usam `/api/bombas/:id`, os modos usam `/api/modo`, e a renderização acompanha estado recebido pelo socket. Esses controles, listeners e contratos permaneceram intactos. A prévia não inclui novos controles Ligar/Desligar, duração ou atalhos para rotas de comando.

Na integração futura, o estado global deve ser acomodado junto à barra de operação existente, e a apresentação por bomba deve reutilizar os três cartões atuais. Não copiar os três cartões ilustrativos para o painel como um segundo conjunto. O adaptador de dados `view()` pode ser reutilizado sem montar a estrutura completa da prévia; isso ainda exige autorização de integração.

## B. Arquivos criados

- `docs/prototipos/aut2e/index.html` — página independente com identificação permanente de prévia/simulação.
- `docs/prototipos/aut2e/preview.css` — composição responsiva em dois temas, com tokens compartilhados.
- `docs/prototipos/aut2e/presentation.js` — adaptador puro de apresentação e montagem segura do DOM.
- `docs/prototipos/aut2e/preview.js` — 16 cenários ilustrativos, tema e exemplos de mensagens; sem rede.
- `test/automation-presentation.test.js` — 15 testes novos.
- `docs/PENDENCIAS-ATIVACAO-AUTOMACAO.md` — critérios verificáveis e proposta de próxima etapa.
- Este relatório.

**Nenhum arquivo preexistente foi modificado nesta etapa.** As alterações anteriores, inclusive os arquivos não rastreados e os dois arquivos rastreados modificados na AUT-2B, foram preservadas. Sem alteração de backend, banco, permissões, firmware, protocolo, Ollama ou `.env`.

## C. Estados e contrato de apresentação

O adaptador aceita snapshots AUT-2C/D: `phase`, `desired`, `confirmed`, `mode`, `session`, `pumps` e `commands`. Não usa `lastKnown` para preencher estado atual. Não lê o protocolo serial, não inventa leituras, não autoriza usuário e não modifica o snapshot.

| Estado | Apresentação |
| --- | --- |
| AUTO/liberação confirmados e coerentes | Automação ativa, ou retomada quando há comando correspondente confirmado. |
| SUSPENSION_REQUESTED | Suspensão solicitada; intenção recebida, sem afirmar aplicação. |
| SUSPENSION_WAITING | Suspensão pendente; aguarda inibição e evidência das saídas. |
| SUSPENSION_CONFIRMED | Automação suspensa; exige estado coerente MANUAL/SUSPENDED e três saídas OFF. |
| Saída ON durante suspensão | Mostra a saída ligada e política suspensa quando os campos atuais confirmam ambas; não oculta ON nem atribui automaticamente sua causa. |
| RESUME_REQUESTED / RESUME_WAITING | Retomada solicitada/pendente, sem exibir liberação antecipada. |
| CONTROLLER_UNAVAILABLE | Comunicação indisponível; saídas sem dados. |
| STATE_UNKNOWN | Estado desconhecido; campos ausentes continuam ausentes. Evidência atual de uma saída é distinta da confirmação da política. |
| STATE_INCONSISTENT | Divergência de política/evidência, sem mensagem positiva genérica. |
| Comando REFUSED | Comando recusado; motivo genérico quando não há causa específica comprovada. |
| SUSPENSION_UNKNOWN / RESUME_UNKNOWN | Falha na confirmação; não confundir com recusa ou desligamento. |
| PERSISTENCE_UNAVAILABLE | Gravação não comprovada, sem alegar sucesso durável. |
| Controlador incompatível | Metadado ilustrativo explícito no cenário de exemplo; não deduzido do snapshot atual. |

**Dependências identificadas:** o snapshot atual não distingue de forma suficiente controlador v1 incompatível de desconexão, nem fornece sempre o motivo específico de uma recusa. A prévia identifica incompatibilidade por uma fixture suplementar e mantém os motivos específicos como exemplos educativos rotulados. Isso não é um diagnóstico real do backend. O DTO de capacidades/razões precisará ser fechado antes da integração.

Os exemplos distinguem recomendação agronômica, SOIL_WET obrigatório, falta de água, sensor inválido, tempo máximo, comunicação, autorização, suspensão não confirmada e incompatibilidade. Não há opção para ignorar proteção nem decisão de irrigação feita na interface.

## D. Isolamento e permissões

- A página está sob docs, fora da pasta pública servida pelo Express; nenhuma rota foi criada.
- Nenhum import do novo componente foi adicionado a arthur.html, maquete.js, server.js, device-service ou scheduler.
- Os scripts não usam fetch, sdaRequest, WebSocket, XMLHttpRequest, EventSource ou eventos de comando socket.
- CSP com `connect-src 'none'`, sem formulários e sem código/recursos externos. O teste verifica a declaração; sua aplicação pelo navegador não foi validada visualmente nesta sessão.
- As ações “Suspender automação e desligar todas” e “Retomar automação” ficam **disabled** em todos os cenários e papéis. Não possuem listeners de comando.
- A seleção de papel é claramente ilustrativa. Não faz login, não cria usuário, não altera sessão/CSRF, não concede privilégio CLIENTE e não é prova de autorização MASTER.
- Estados de demonstração são identificados no topo, no componente e nas mensagens. Alterar o seletor muda somente a fixture exibida; não simula um clique operacional bem-sucedido.
- Conteúdo dinâmico usa textContent/createElement. HTML malicioso em motivo é exibido como texto.

O teste de integração local recebe snapshots reais do coordenador usando o adaptador experimental AUT-2B/D e verifica suspensão, retomada e saída manual observada. Isso ocorre **somente dentro do teste Node**, em armazenamento temporário e motor em memória. Os scripts da página não importam esse adaptador e não podem executar tais operações.

## E. Testes executados

```powershell
node --test --test-concurrency=1 test/automation-presentation.test.js test/aut2-recovery.test.js test/automation-coordinator.test.js test/aut2-controller.test.js test/aut2-parity.test.js test/aut2-contract.test.js test/protocol.test.js test/auth.test.js test/phase2.test.js
```

Resultado: **137 aprovados, zero falhas, zero cancelados, zero ignorados**, incluindo subtestes; duração reportada: aproximadamente 47,26 s. São 15 novos testes de apresentação, além das regressões AUT-2A/B/C/D, protocolo v1, autenticação, autorização, CSRF, sessões, sockets e simulador. Não é a suíte integral do repositório.

Após o tratamento conservador adicional de snapshot null e vetor de saídas malformado, a suíte de apresentação foi repetida: **15/15**, sem falhas.

Os novos testes cobrem estados pendentes/confirmados/desconhecidos, coerência de AUTO/OFF, dados ausentes, recusa/incompatibilidade, papéis sem privilégios novos, XSS, ausência de chamadas de rede em todos os cenários, ausência de duplicação, mensagens, CSP, marcação acessível e integração de snapshots isolados.

A regressão de paridade reutiliza a AUT-2D e seus **3.307 vetores AVR/JavaScript nos cenários suportados**; não houve ampliação de garantia física ou declaração de paridade completa do produto.

### Limite da validação visual

A tentativa de abrir o arquivo local no navegador foi recusada pela política da ferramenta, que não permite o protocolo file. **Não houve tentativa de contornar o bloqueio com outro navegador, servidor, protocolo ou automação alternativa.** Nenhum servidor de prévia foi iniciado. Não há capturas nem confirmação visual de layout nesta entrega.

JSDOM verifica DOM/comportamento, não mede layout ou pintura. CSS contém grades de 3/2/1 regiões conforme largura, minmax com mínimo zero, controles de pelo menos 44 px, quebra de texto e temas por tokens. Isso é implementação responsiva, **não validação visual** nas larguras solicitadas.

Acessibilidade preparada: labels nativos, skip-link, foco visível herdado, botões com descrição de indisponibilidade, regiões de estado, texto de estado além da cor e ausência de animação pesada. Fluxo real por teclado, anúncio por leitor de tela e contraste/renderização continuam para inspeção manual.

Não executados: hardware, serial física, MySQL real, Ollama real, testes físicos e validação visual no navegador. A suspensão não é considerada operacional porque um componente foi renderizado.

## F. Roteiro manual de avaliação

1. Abra `docs/prototipos/aut2e/index.html` no navegador local pelo Explorador. Não é necessário iniciar o HYDRA-S, alterar `.env` ou autenticar. Preserve as restrições do navegador; se impedir scripts locais, registre a limitação, sem desativar segurança.
2. Confirme o aviso permanente PRÉ-VISUALIZAÇÃO/SIMULAÇÃO e os dois botões futuros indisponíveis.
3. Percorra os 16 cenários, especialmente pedido/pendência/falha, e confirme que não aparecem como conclusão. Em ausência de dados, veja “Sem dados”, sem substituir por OFF.
4. Verifique o cenário de saída ligada durante suspensão: ele não deve esconder ON nem dizer que a política automática foi liberada.
5. Selecione CLIENTE e depois MASTER ilustrativos; nenhum comando pode ser habilitado em nenhum dos dois.
6. Consulte as mensagens: recomendação agronômica deve continuar diferente do bloqueio SOIL_WET obrigatório.
7. Alterne tema claro/escuro. Teste zoom 200%, Tab/Shift+Tab, seleção por teclado e visibilidade do foco. Ações disabled não devem capturar navegação.
8. Inspecione 360, 390, 768, 1024, 1440 e 1920 px: sem scroll horizontal, texto cortado ou sobreposição. No celular, cartões devem empilhar; nos menores desktops/tablets, as ações ficam abaixo do estado.
9. Se desejar conferir tráfego, os seletores não devem criar requisições após carregar os arquivos locais. Não há API/socket configurado.

O painel operacional atual deve continuar sendo avaliado separadamente com suas contas/permissões existentes. Nenhuma nova seção AUT-2E foi colocada nele.

## G. Pendências críticas e próxima etapa

Consulte `PENDENCIAS-ATIVACAO-AUTOMACAO.md`, que contém evidência atual, lacunas e critérios para: protocolo/capacidades, boot durável, antirollback, heartbeat/reinícios, relógios, confirmações, perfil operacional, agendamento, motivos/DTO, autorização, testes completos, validação visual e reversão segura.

Próxima proposta: **INT-AUT-1, fechamento do contrato de integração**, ainda sem habilitar comandos no painel. Deverá fechar negociação/versionamento, política durável no controlador, antirollback, relógios e estratégia de reversão, com orçamento de recursos e critérios de teste explícitos. A implementação/ativação dessas dependências exige aprovação separada; não foi iniciada.

Continuam indisponíveis no runtime: nova suspensão, retomada AUT-2 e coordenação nova por REST/socket/scheduler/DEMO/Assistente. A correção temporal permanece isolada. Interface pronta para avaliação não elimina os bloqueios técnicos.

## H. Git e encerramento

Sete arquivos novos desta etapa, todos não rastreados; nenhuma alteração em arquivos anteriores. Permanecem as duas modificações rastreadas da AUT-2B e os demais arquivos não rastreados preexistentes. Não houve staging, commit, reset, publicação ou reescrita de histórico.

Servidor em uso, MySQL, Ollama e processos do usuário não foram reiniciados/encerrados. Não houve alteração em dados reais de usuários ou política operacional. Testes de integração criam suas próprias instâncias simuladas e diretórios temporários.

Concluída somente a AUT-2E demonstrativa. Aguardar avaliação do usuário. O sistema permanece em SIMULAÇÃO e o firmware NÃO VALIDADO fisicamente.
