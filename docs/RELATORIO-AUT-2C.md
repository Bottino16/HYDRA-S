# AUT-2C — Coordenação e persistência do backend

Data: 02/12/2026. Escopo exclusivamente AUT-2C, em SIMULAÇÃO. Firmware NÃO VALIDADO fisicamente. Sem commits.

## A. Entrega e fronteira operacional

Foram criados dois serviços opt-in: coordenador de intenção/comandos e armazenamento privado da política. **Nenhum deles é instanciado pelo servidor atual.** Não há nova rota, botão, variável de ambiente, alteração do scheduler, fila v1 ou transporte serial.

O planejamento foi confrontado com AUT-1, contrato/relatório AUT-2A, implementação/relatório AUT-2B e fontes atuais. A autorização atual mantém pendentes a integração v1, protocolo novo e persistência do controlador. Por isso esta entrega prepara a coordenação com adaptadores injetados, sem fingir que o caminho operacional já suporta suspensão.

Recursos implementados: pedido de suspensão/retomada, barreira antes da fila local, cancelamento de esperas, resultado incerto de possível envio anterior, autoria interna, revalidação de autorização/estado antes do envio, registro da intenção, recuperação conservadora e contratos isolados de agendamento/controle.

## B. Arquivos criados e preservação

- `src/services/automation-coordinator.js` — serviço experimental, sem importação no servidor ativo.
- `src/services/automation-policy-store.js` — política e diário privados versionados.
- `test/automation-coordinator.test.js` — 24 testes novos.
- Este relatório.

Nenhum arquivo preexistente foi modificado nesta etapa. Os métodos aditivos em Control.h/pump-control.js e todos os documentos/testes não rastreados de etapas anteriores foram preservados. Não houve mudança de firmware, protocolo, APIs, banco, permissões, interface, Ollama, configuração real ou dependências.

## C. Coordenação, autorização e estados

O coordenador recebe explicitamente `store`, `authorize`, `transport` e relógio. Não existe adaptador serial ou integração de sessão default. Importar o módulo não cria arquivos, transportes ou timers.

`authorize(context)` deve resolver sessão/usuário vigentes no servidor. O serviço exige MASTER ativo e ID interno válido, tanto na admissão quanto antes do envio, conferindo o mesmo autor. Os testes usam referências opacas registradas em WeakMap: um objeto do navegador com `role:master` não tem valor de autorização. Futuramente, o integrador deverá associar o contexto aos mecanismos de sessão/CSRF existentes; não usar `req.body` como principal nem enfraquecer essas verificações.

| Estado exposto | Significado |
| --- | --- |
| SUSPENSION_REQUESTED / RESUME_REQUESTED | Intenção admitida, ainda em fila local. |
| SUSPENSION_WAITING / RESUME_WAITING | Envio/aceitação pendente; não prova efeito. |
| SUSPENSION_CONFIRMED | Política suspensa e três saídas OFF observadas; o resultado causal de um pedido sem ACK ainda pode continuar UNKNOWN. |
| RESUME_CONFIRMED | ACK válido/aplicado da retomada confirma AUTO/liberação; não garante bomba ON. |
| SUSPENSION_UNKNOWN / RESUME_UNKNOWN | Resultado do pedido permanece incerto, inclusive após ACK tardio. |
| STATE_UNKNOWN / STATE_INCONSISTENT | Evidência insuficiente ou política/modo divergentes. |
| CONTROLLER_UNAVAILABLE | Sem capacidade/sessão compatível para enviar AUT-2. |
| PERSISTENCE_UNAVAILABLE | Escrita não comprovada; nova energização impedida. |

Pedidos têm QUEUED, SENT, ACCEPTED_PENDING, CONFIRMED, REFUSED, CANCELLED ou UNKNOWN. Cada pedido mantém seu autor: a parada não sobrescreve quem iniciou. IDs técnicos e eventos são registrados sem nomes, e-mails, senhas, cookies ou tokens. Campos extras recebidos na solicitação não são copiados para o arquivo.

`desired` é intenção; `confirmed`, `mode` e `pumps` são observação atual em memória, nunca restaurados como estado atual de um arquivo histórico. `lastPersisted` contém a última intenção/revisão cuja gravação retornou; `persistedStateStale` sinaliza divergência ou falha. Confirmação do controlador não equivale a persistência e vice-versa.

As opções de perfil/condições/bloqueios são entradas técnicas de componentes confiáveis, como na AUT-2A; **não** autorizações ou leituras escolhidas pelo navegador. O coordenador não recalcula histerese, sensores ou proteções. A integração isolada AUT-2B demonstra SOIL_WET sendo aplicado pelo motor real, mesmo quando a admissão do coordenador não reportou bloqueio.

## D. Fonte de verdade e persistência

`AutomationPolicyStore` exige diretório privado explícito, independente de DB_MODE e sem MySQL. Nenhuma instância foi criada no diretório de dados real; os testes usam pastas temporárias próprias. A implementação recusa o diretório público, inclusive a resolução básica de links para public.

Fonte durável de intenção: `policy.json`, schema 1, origem SIMULATION, com revisão, política desejada, comandos, eventos e ocorrências. Confirmação atual só pode vir do controlador. O documento inteiro é um snapshot consistente dessas estruturas, em vez de dois arquivos que poderiam divergir numa escrita parcial.

Procedimento de gravação:

1. Validar schema, campos essenciais e unicidade de comandos/ocorrências.
2. Serializar com hash SHA-256 para detectar corrupção acidental; o hash **não** é assinatura contra adulteração local.
3. Criar temporário exclusivo, escrever, sincronizar arquivo, fechar e substituir por rename no mesmo diretório.
4. Tentar sincronizar diretório quando a plataforma permitir; Windows pode recusar essa operação.

Um `writer.lock` exclusivo impede dois escritores coordenados. Acesso ao arquivo depende também das permissões/ACL do diretório do usuário; `mode:0600` não é promessa de ACL Windows. O serviço atual não publica esse diretório nem cria rota de download.

### Recuperação e limites reais

- Pedidos QUEUED recuperados tornam-se CANCELLED; SENT/ACCEPTED_PENDING tornam-se UNKNOWN. Não há retransmissão automática.
- Intenção ENABLED no arquivo não autoriza AUTO após reinício: passa a SUSPENDED com revisão nova. Saídas e confirmação começam desconhecidas.
- Arquivo ausente inicia política conservadora; corrompido, excessivo ou de versão incompatível impede inicializar o coordenador. Não apagar arquivo/lock para simular sucesso.
- Falha de escrita mantém barreira na memória e sinaliza estado degradado. OFF/inibição compatível ainda pode ser tentado, sem alegar persistência bem-sucedida; manual/retomada ficam bloqueados.
- Falha após rename é tratada como resultado de durabilidade incerto, mesmo que o novo arquivo esteja legível. Na recuperação, pedidos ainda não concluídos não são repetidos.
- O arquivo tem limite de 2 MiB. Não há compactação/expurgo automático; ao atingir o limite, persistência fica indisponível para novas energizações. Retenção/rotação será trabalho específico.
- Encerramento normal remove apenas o lock desta instância. Queda abrupta pode deixar lock residual: reinício falha fechado, sem remoção automática. Recuperação desse lock exige verificar o escritor anterior numa etapa posterior.

Os ensaios demonstram escrita real em arquivo, falhas injetadas e recuperação por outro processo Node. **Não demonstram durabilidade absoluta contra corte de energia, corrupção de hardware, restauração de backup ou crash do Windows.** Rename/fsync não são apresentados como garantia universal. Escritas síncronas seguem padrões já existentes do projeto; latência sob carga e eventual evolução assíncrona não foram medidas aqui.

## E. Prioridade, conflitos e repetição

Após autorização, suspensão cria a barreira local imediatamente, incrementa revisão e cancela partidas ainda não enviadas; pedidos possivelmente transmitidos ficam UNKNOWN. Solicitações automáticas em MANUAL/suspensão são recusadas. Antes do envio, autorização, sessão/revisão e estado esperado são conferidos novamente.

`flush()` reserva um único envio por instância e escolhe suspensão antes de outras esperas. Uma suspensão concorrente não interrompe bytes nem libera um segundo envio enquanto o adaptador aguarda o primeiro. Um ACK antigo não confirma nova revisão. Não existe prioridade física/serial garantida por esse mecanismo.

O adaptador futuro deve encerrar envios com ACK, erro ou timeout definido. **O coordenador não tem temporizador próprio de expiração de ACK/telemetria nesta etapa.** Um adaptador que nunca resolve pode manter o canal ocupado; a política de cancelamento/recuperação e os prazos serão validados na AUT-2D. Não aplicar o serviço diretamente sobre a fila v1 para contornar isso.

Chaves de idempotência por autor retornam o mesmo registro, sem reenviar; devem representar a mesma intenção. Na recuperação, registros terminais não voltam à fila. Sessões reutilizadas na mesma instância são recusadas. A garantia de frescor entre processos/controladores continua dependendo da negociação/persistência futura — `fresh:true` é informação do adaptador confiável de teste, não prova enviada pelo navegador.

O contrato isolado de agendamento reserva a chave da ocorrência observada antes de decidir o impedimento. Ocorrência impedida é registrada, e uma repetição depois da retomada não provoca envio. Não há tentativa de recuperar horários não observados enquanto o servidor estava desligado. O scheduler operacional atual permanece inalterado.

## F. Compatibilidade e temporização

Capacidades v2/suspensão, sessão nova e perfil são exigidos antes de enviar qualquer pedido. Um adaptador v1 não recebe comandos novos, não recebe setMode rebatizado e não aciona fallback. O protocolo ativo continua VERSION=1, sem modificações de mensagem, checksum ou ACK.

O adaptador AUT-2B dos testes chama métodos locais, produz evidências de teste e não abre serial. Não é um protocolo pronto. Para integração futura: fechar mensagens versionadas, negociação, correlação, razões de recusa, evidência de perfil/saídas, orçamento de mensagens e contador durável do controlador.

A diferença de wrap de 32 bits da AUT-2B permanece aberta. O coordenador não compara millis do controlador com Date.now nem usa rollover para liberar política/repetir pedidos; sessões e revisões não devem fazer wrap. Isso não corrige os temporizadores do motor JS. Paridade completa, duração após wrap e reconciliação nessa janela dependem de correção/revisão autorizada separadamente. Nenhum firmware/controlador foi alterado nesta entrega.

## G. Testes e regressões

Comando de verificação final:

```powershell
node --test --test-concurrency=1 test/automation-coordinator.test.js test/aut2-controller.test.js test/aut2-parity.test.js test/aut2-contract.test.js test/protocol.test.js test/auth.test.js test/phase2.test.js
```

Resultado final: **103 testes aprovados, zero falhas, zero cancelados, zero ignorados**, incluindo subtestes; duração reportada: aproximadamente 33,94 segundos. Novos testes AUT-2C: 24. A suíte inclui AUT-2A/B, paridade AVR emulada, protocolo v1, autenticação/CSRF/sockets, scheduler e transportes falsos da Fase 2. Não inclui MySQL real, Ollama real, dispositivos físicos ou a suíte integral do repositório.

| Grupo solicitado | Evidência |
| --- | --- |
| Suspensão, retomada, estados | Intenção não confirma OFF; ACK aplicado; divergência; confirmação separada. |
| MASTER e contexto verificável | CLIENTE/contexto forjado recusados; revogação/autor reconferidos antes do envio. |
| Concorrência e cancelamento | Promises simultâneas, reserva única, espera cancelada, revisão antiga e mudança de estado antes do envio. |
| ACK perdido/atrasado/incompatível | UNKNOWN, sem reabrir resultado; versão/sessão/revisão/payload inválidos recusados. |
| Persistência e reinício | Recriação do serviço, outro processo Node, intenção ENABLED, pedido QUEUED/SENT e idempotência. |
| Falha de gravação | Antes/depois de write e rename; estado degradado sem alegar persistência; nenhuma recuperação de ON. |
| Corrupção/incompatibilidade | JSON inválido, versão desconhecida com hash válido e escritor concorrente. |
| Agendamento | Impedimento identificável e ocorrência sem replay após retomada. |
| AUT-2B | Chamada local do motor com guardas reais e recusa SOIL_WET. |
| Segurança e v1 | Sem segredos/campos extras no arquivo; ausência de imports no runtime; v1 incapaz não recebe comando. |

## H. Pendências, Git e encerramento

Não foram integrados: REST/socket/Assistente/DEMO, scheduler ativo, interface, transporte físico ou protocolo novo. Não existe suspensão AUT-2 disponível no painel. Persistência do backend não garante que o Arduino esteja suspenso após reset; essa parte continua ausente no controlador operacional.

AUT-2D deverá validar os prazos, expiração de evidência, canal bloqueado, reconciliação, falhas de processo/lock, conflitos entre persistência e placa, retomada antiga e políticas de recuperação. A evolução serial e o contador durável precisam autorização específica. AUT-2E/interface não foi iniciada. Arduino físico depende de etapa posterior autorizada e validação própria; não há instruções elétricas ou ensaio físico aqui.

Git: somente quatro arquivos novos desta AUT-2C, não rastreados. As duas modificações rastreadas da AUT-2B e todos os demais pendentes foram preservados; sem staging, commit, reset ou reescrita. O servidor em uso e os serviços locais não foram reiniciados ou encerrados. Testes usam suas próprias instâncias simuladas/arquivos temporários.

Concluir somente a AUT-2C e aguardar avaliação do usuário antes de qualquer próxima etapa.
