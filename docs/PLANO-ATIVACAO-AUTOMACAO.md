# HYDRA-S — Auditoria e plano de ativação da automação

Data: 02/12/2026. Status: **planejamento submetido à aprovação, sem implementação**.

Somente este documento é criado nesta entrega. Não altera AUT-1 nem os relatórios históricos. Exclusivamente SIMULAÇÃO; firmware NÃO VALIDADO fisicamente. Não há comandos de bomba, testes de controle, compilação, abertura/listagem de portas, upload, mudança de configuração ou commits nesta auditoria.

## 1. Conclusão e primeira entrega recomendada

Os componentes AUT-2A–E constituem uma base reutilizável, mas ainda não formam um caminho operacional compatível. Não basta importar o coordenador no servidor ou habilitar os botões da prévia. A ativação deve começar pelo contrato de comunicação, persistência e confirmação que hoje é representado por fixtures.

**Recomenda-se aprovar primeiro somente INT-AUT-1 — contrato fechado e testes isolados de compatibilidade.** Essa entrega futura não habilitará o painel, não abrirá porta física nem substituirá o firmware operacional. Deve resolver as decisões técnicas da seção 11 antes de autorizar as demais subetapas.

Ordem proposta: contratos/testes → estado durável e relógios isolados → comunicação por bytes em computador → composição do backend → todas as origens/perfis/agendamentos/histórico → apresentação integrada bloqueada e ensaios completos → ativação explícita **somente em SIMULAÇÃO**. Arduino físico é uma trilha posterior e separada.

## 2. Evidências e decisões preservadas

### 2.1 Referências lidas e limites dos resultados anteriores

Referências: `ESPECIFICACAO-AUT-1.md`, `PLANEJAMENTO-AUT-2.md`, `CONTRATO-AUT-2A.md`, relatórios AUT-2A/B/C/D/E e `PENDENCIAS-ATIVACAO-AUTOMACAO.md`. Fontes inspecionadas incluem protocolo, sketch, Control/Config, espelho/simulador JS, adaptadores isolados, coordenador/store, serviço de dispositivo, transporte/link, scheduler, rotas/servidor, contexto do Assistente e apresentação/maquete.

Os **137 testes** da AUT-2E e os **3.307 vetores** da AUT-2D são resultados históricos documentados, não nova execução nesta auditoria. As contagens entre etapas são cumulativas/selecionadas, não devem ser somadas como testes independentes. Não comprovam integração serial v2, persistência física ou funcionamento de bombas reais. A inspeção visual da AUT-2E continua pendente devido ao bloqueio de abertura do arquivo local na ferramenta; não foi repetida nem contornada aqui.

### 2.2 Invariantes D01–D08

| Decisão | Regra preservada em todas as entregas futuras |
| --- | --- |
| D01 | Suspensão global: **“Suspender automação e desligar todas”** afeta B01–B03. Manual novo autorizado pode ser solicitado depois, com travas; suspensão individual não será criada. |
| D02 | Agendamentos não iniciam em MANUAL/suspensão; ocorrências impedidas ficam identificáveis, sem execução acumulada. |
| D03 | Falha/reinício não revogam suspensão nem autorizam religamento. Retomada explícita e condições confirmadas. AUTO habilitado é a operação principal; AUTO offline autônomo continua fora do escopo aprovado. |
| D04 | Somente MASTER/CLIENTE. Operação e retomada exclusivas MASTER agora; sem novas concessões a CLIENTE. |
| D05 | Uma referência operacional confirmada para AUTO, scheduler e Assistente; seleção pessoal não altera silenciosamente o controlador. |
| D06 | Ocorrência automática condicionada a sensores/perfil/travas; sem duplicar ciclo; duração é teto. |
| D07 | Evolução mínima, versionada e testável; não confundir diretriz de projeto com autorização de implantar protocolo novo. |
| D08 | SOIL_WET preservado inclusive em `u >= wet` no MANUAL. Não criar exceção, confirmação de usuário ou alteração de limiar para contorná-lo. |

Solicitação, escrita durável, aceitação do comando, aplicação e observação de saída são fatos distintos. OFF lógico não comprova parada mecânica, vazão ou isolamento elétrico.

## 3. Estado real e bloqueadores

| ID | Evidência confirmada na inspeção estática | Consequência / trabalho restante |
| --- | --- | --- |
| B01 | `src/protocol.js` e `firmware/sda/Protocol.h` aceitam v1; `sda.ino` ainda trata L/D/R legados | Não há parser/negociação serial AUT-2. Comandos legados precisam ser recusados no novo caminho, sem alterar o v1 agora. |
| B02 | Control.h começa AUTO e retorna a AUTO por perda de heartbeat; wrappers AUT-2 ficam fora do sketch | Bloqueio só no servidor não garante suspensão local. Incorporar a política nova em versão futura validada em computador. |
| B03 | `Aut2Control.h`/adaptador JS recebem boot/conexão das fixtures; `aut2-transport.js` reinicia contador em memória | Sem frescor durável entre resets reais. `fresh:true` não é uma prova de negociação no fio. |
| B04 | `automation-policy-store.js` exige `source: SIMULATION`, guarda histórico/política juntos, limita arquivo a 2 MiB e usa lock exclusivo | Não transportar o arquivo implicitamente para HARDWARE; decidir identidade/escopo, retenção e recuperação de lock. |
| B05 | `highestRevision` é memória do processo; hash verifica consistência do arquivo | Backup antigo completo válido pode ser aceito em processo novo. Precisa âncora independente ou limitação explicitamente assumida e bloqueante para a garantia correspondente. |
| B06 | `automation-coordinator.js` não é instanciado em `device-service.js`/server | Não há um único coordenador para REST, socket, DEMO, scheduler e ações humanas do chat no runtime. |
| B07 | `request()`/`flush()` fazem `persist()` síncrono; store faz write/fsync/rename antes de concluir essas chamadas | Falha retornada é tratada, mas uma escrita travada pode atrasar despacho e event loop. Prioridade sob disco lento/travado ainda não foi demonstrada. |
| B08 | Coordenador usa confirmação de aplicação de 5 s; controlador permite espera por capacidade/gap; `receive()` conclui pedido por ACK correlacionado, não por state genérico | Fechar resultado de aplicação tardia, prazo de espera e cancelamento local. Não aumentar timeout cegamente nem interpretar telemetria como ACK perdido. |
| B09 | `aut2-transport.js` só chama métodos locais e lança erro para `schedule` | Ainda faltam bytes/parsing, negociação, perfil efetivo e agendamento condicionado no controlador. |
| B10 | Scheduler ativo não consulta suspensão/MANUAL; `runScheduled()` entra em MANUAL e aplica limiares | Diverge de D02/D06. Usar ocorrência automática condicionada, sem mudança de modo oculta. |
| B11 | AUTO pega perfil do primeiro MASTER ativo; scheduler pode aplicar outro; Assistente usa perfil pessoal | Falta fonte operacional de verdade e confirmação dos parâmetros/revisão aplicados. |
| B12 | O tempo modular foi corrigido em `test/support/aut2-controller.js`; SimulatedBoard usa `Date.now()-epoch` e PumpControl legado usa subtração comum | Não promover código de teste nem declarar alinhamento do runtime sem testes de relógio, sensor, ciclo e pausa. |
| B13 | Eventos do coordenador ficam no arquivo privado; histórico ativo usa OperationalStore e `io.emit` | Faltam ponte de eventos, deduplicação, autoria de parada/retomada e correlação sem fabricar origem. |
| B14 | AUT-2E fica em docs, sem rede, botões disabled; motivo/capacidade específicos em parte são fixtures | Falta DTO de apresentação; não copiar fixture como estado real, nem duplicar os três cartões existentes. |

Também há diferenças de representação a fechar: IDs hex de backend versus números compactos do candidato serial; referência curta de perfil versus parâmetros reais; reserva de contadores terminais nos wrappers; estado da política separado do resultado do último pedido. São lacunas de integração, não novas funcionalidades aprovadas automaticamente.

## 4. Evolução mínima do protocolo — proposta, não formato final

### 4.1 Negociação e compatibilidade

Recomenda-se um contrato v2 explícito, com leitura inicial passiva e anúncio seguro de versão/capacidades pelo controlador v2, iniciado inibido. Não enviar sondas de comando AUT-2 a um dispositivo identificado apenas como v1. Após anúncio validado, negociar sessão sem capacidade de liberar AUTO. VID/porta USB não comprovam identidade ou suporte.

Capacidades mínimas propostas: suspensão global local, boot inibido, sessão nova verificável, revisão de política, referência de perfil confirmável, confirmação de aplicação, expiração de pedidos e consulta sem atuação. Agendamento condicionado deve ser capacidade explícita; não inferi-la de suporte a manual.

Anúncio, negociação, consulta, heartbeat e aplicação de perfil não podem funcionar como retomada. A sessão só fica apta a receber novos pedidos após conciliação. O backend deve manter o modo efetivamente conectado e a origem SIMULAÇÃO/HARDWARE; nunca criar dados simulados como fallback de desconexão real.

| Backend / controlador | Comportamento futuro esperado |
| --- | --- |
| v1 / v1 | Baseline atual, sem garantia AUT-2; manter enquanto o novo fluxo estiver desabilitado. |
| Novo / v1 | Diagnóstico/leituras legadas podem ser mantidos no perfil legado; nenhuma atuação AUT-2. Com política AUT-2 ativa, bloquear rota de retorno a comandos v1. |
| v1 / v2 | Controlador novo não aceita atuação por mensagens antigas/L/D/R; permanece inibido/incompatível. Não implantar esse par como reversão. |
| Novo / v2 completo compatível | Reconciliar sessão, política, perfil e validade; só então admitir ações autorizadas. |
| Versão/capacidade ausente, desconhecida ou corrompida | Estado indisponível/incompatível; nenhum fallback de sucesso. |

Compatibilidade significa coexistência controlada e rejeição segura, não prometer que v1 terá suspensão persistente por uma tradução de setMode.

### 4.2 Famílias de mensagens necessárias

Nomes abaixo são conceituais, não novos comandos implementados:

| Família | Conteúdo/evidência mínima a fechar na INT-AUT-1 |
| --- | --- |
| BOOT/CAPABILITIES | Versão, identificação técnica da instalação/dispositivo, boot/sessão, capacidades e motivo de boot/inibição conhecido. Sem dados pessoais. |
| NEGOTIATE/QUERY | Identificação da conexão, compatibilidade e consulta do estado sem remover inibição. |
| HEARTBEAT | Sessão e sequência próprias; renova comunicação, não idade de sensor nem autorização de retomada. |
| SUSPEND_ALL | Pedido correlacionado/revisão nova; inibir AUTO, invalidar partidas locais e solicitar OFF das três. Não exigir sensores bons para desejar OFF. |
| RESUME_AUTO | Autorização do servidor, sessão e revisão atuais, perfil confirmado; só resultado aplicado libera a representação de AUTO. |
| MANUAL_OUTPUT | Alvo, ON/OFF, duração limitada, sessão/revisão, identidade compacta do pedido e validade. Não contorna nenhuma guarda. |
| PROFILE_APPLY/RESULT | Referência/revisão e limiares efetivos; parâmetros confirmados, sem ID curto com colisão silenciosa. |
| AUTOMATIC_OCCURRENCE | B3 em AUTO elegível, perfil operacional e duração máxima; sem duplicação, extensão de ciclo ou janela permanente de permissão. |
| ACK_ACCEPTED/NACK | Pedido correspondente e motivo determinístico; aceitação pendente diferente de aplicação. |
| RESULT_APPLIED/EXPIRED/CANCELLED | Resultado final correlacionado, inclusive após espera por recurso; saída/modo/política observados e revisão vigente. |
| STATE | Saídas, política, modo, perfil, sensores/validade/idade e razões disponíveis; não atribuir causalidade de comando sem campo correspondente. |

O RESULT pode ser uma fase de ACK ou evento separado; INT-AUT-1 deve escolher uma única representação e suas regras de perda/repetição. State sem ID de resultado só confirma observação. Nenhuma mensagem precisa transportar nome de usuário, senha, cookie ou token de sessão web.

### 4.3 Correlação, sequência, prioridade e prazos

- Definir espaços distintos de sequência de transmissão, ID do pedido, revisão da política, revisão do perfil e boot/conexão. Não misturar contador de telemetria com autorização de comando.
- Mapear o ID do backend ao ID compacto do fio por sessão, sem truncamento/collisionamento. Reenvio nunca cria ON ou retomada novos silenciosamente.
- Sessão/revisão antigas não concluem operação atual. ACK duplicado não repete efeito/evento nem renova validade do sensor. Consulta não apaga resultado UNKNOWN de um pedido sem confirmação causal.
- Fechar idempotência por autor + intenção normalizada: mesma chave/dados retorna registro; mesma chave com payload diferente deve ser erro explícito, não aparente sucesso do pedido novo.
- Reservar caminho de inibição no esgotamento de contadores, preservando a regra já ensaiada de não consumir o último valor para energização. Sem wrap de autorização; manutenção/reconciliação conservadoras antes de reutilizar época.
- Separar prazo de ACK, espera por capacidade, confirmação de aplicação, idade do estado e deadline do ciclo. 5 s de aplicação não é automaticamente adequado a toda espera admitida pelo controlador; 30 s de cooldown e ciclos atuais de até 120 s não devem ser alterados para caber no timeout.
- Escolher espera local finita ou recusa explícita por capacidade, com expiração confirmável. Não deixar uma partida aguardando sobreviver a uma sessão/permissão antiga e iniciar depois de o backend considerá-la incerta.
- Parada vence pedidos comprovadamente não transmitidos; não intercalar frames e não afirmar cancelamento de bytes já enviados. Um lease AbortSignal não é parada física. Revisar prioridade também no TX/controlador e no watchdog, medindo os tempos em software.
- Reavaliar persistência para que a tentativa prioritária de inibição não fique dependente de um fsync potencialmente travado. Intenção em RAM, durabilidade e resultado local continuam separados; nenhuma proposta remove autenticação nem promete transação atômica entre disco e placa.

### 4.4 Tamanho, integridade e provas

Manter o v1 intocado até aprovação da versão nova. O v2 deve ter esquema fechado/canônico, rejeição de campos/valores inválidos, limites de linha/buffer, sequência e mecanismo de detecção de corrupção cobrindo versão e conteúdo. Checksum simples não é autenticação criptográfica; o canal futuro pressupõe backend/porta locais confiáveis, não exposição pública.

Limites atuais em Config.h: RX 192, TX 360; backend v1 MAX_LINE 512; 9600 baud. Não aumentar esses limites automaticamente. Os 117/120 bytes de fixtures AUT-2A cobrem dois exemplos compactos, não todos os frames. O parser ativo espera data como objeto; arrays compactos do candidato exigem parser novo explícito, não apenas trocar o número da versão.

Antes de aprovar codecs: calcular bytes máximos incluindo envelope, checksum, LF/NUL e strings; validar quadros de sensor/capacidades e fragmentação, caso necessária. Medir flash/SRAM/stack do sketch completo com a nova camada. Os números históricos do sketch v1 (14.150 bytes de programa e 1.124 de globais) e o binário de testes de 25.790 bytes não demonstram orçamento livre do futuro firmware integrado.

Provas futuras: codec Node/C++ cruzado, mensagens corrompidas/fragmentadas/concatenadas, overflow, sequências duplicadas/antigas, boot no meio do frame, ACK/NACK/RESULT perdidos, abort/reabertura, silêncio, carga de telemetria e par v1/v2. Inicialmente somente transporte de bytes virtual e CPU emulada, sem enumeração serial real.

## 5. Persistência no controlador e proteção contra rollback

### 5.1 Persistir proibição, não restaurar autorização de ON

Recomenda-se manter a direção da AUT-2A: boot sempre inibido/OFF lógico; pedidos e autorização de atuação em RAM são descartados. Persistir o necessário para identidade/frescor, integridade e rastreabilidade não autoriza restaurar ENABLED ou repetir manual automaticamente.

| Alternativa | Benefício / risco | Recomendação |
| --- | --- | --- |
| Somente RAM e boot sempre bloqueado | Preserva inibição após novo boot, mas não prova sessão inédita contra replay completo após reset. | Insuficiente como garantia integral de frescor. Não anunciar persistência física. |
| Boot/época durável mínima + boot bloqueado + conciliação com backend | Evita depender de gravar ENABLED ou de manter a sessão anterior. Precisa gravação íntegra, limites e validação de não reutilização. | Preferida para fechar INT-AUT-1/2, conforme contrato AUT-2A. |
| Registro durável de política completa/revisões/perfil | Melhora auditoria local, mas aumenta escrita/espaço e complexidade de consistência. Não resolve rollback malicioso sozinho. | Só acrescentar campos necessários demonstrados; nunca restaurar atuação por esse registro. |

Formato futuro deve incluir schema, identidade/época, contador/revisão que fizer sentido, verificação de integridade e marca de conclusão. Estratégia candidata: registros redundantes/journal pequeno com escrita verificada, recuperação de registro anterior íntegro e bloqueio se não for possível provar validade. Não escolher valores zero ou “plausíveis” como autorização após corrupção.

Gravação do identificador de boot precisa estar concluída/verificada antes de aceitar sessão de atuação. Não gravar EEPROM a cada heartbeat, telemetria ou tick. Quantificar espaço, frequência de reset, desgaste e comportamento de escrita interrompida a partir da placa/chip definitivos e documentação oficial antes de aprovar o layout. Esta auditoria não verificou capacidade/endurance de uma placa física e não fornece procedimento de programação elétrica.

### 5.2 Verdade distribuída e divergências

- Backend privado: intenção, autor, revisão, ocorrência e histórico; não prova saída atual.
- Controlador: inibição aplicada, modo, perfil e saídas lógicas atuais; não prova mecânica/vazão.
- Reconciliação: mesma instalação/dispositivo, fonte, época, perfil e evidência recente. Em divergência, bloquear novas partidas e informar desconhecido; nunca escolher o estado que “libera mais”.
- Backend reiniciado não restaura AUTO de arquivo ENABLED; controlador reiniciado não restaura pedido anterior. Política perdida/corrompida não é política liberada.
- Consulta pode demonstrar inibição/saídas atuais; liberação exige retomada MASTER nova e resultado aplicado. Não ressuscitar um comando causal cujo resultado ficou UNKNOWN.

### 5.3 Antirollback: delimitar o que se consegue provar

Dois slots/checksum detectam certas escritas incompletas; não demonstram resistência à restauração de uma imagem antiga completa. Hash/HMAC não fornecem, por si só, prova de que aquela é a revisão mais nova. Dois arquivos restaurados pelo mesmo backup também não são âncoras independentes.

Proposta para avaliação: separar o estado restaurável do maior identificador durável confiável da instalação/dispositivo e definir o processo autorizado de recuperação de backup. Pode exigir âncora independente não restaurada junto do estado, com identidade e monotonicidade verificáveis. Local, custo, disponibilidade e ameaça coberta precisam aprovação; não pressupor serviço pago ou hardware confiável já existente.

Sem essa âncora, documentar honestamente a limitação de detecção. Boot bloqueado, sessão inédita comprovada e retomada humana reduzem risco de religamento automático, mas não devem ser renomeados como antirollback completo. Qualquer exceção para apresentação apenas simulada exige aprovação explícita de seu alcance, sem reutilizá-la como liberação de Arduino.

Nenhum dado novo de persistência ou migração é criado aqui. Se a fonte mudar de SIMULATION para HARDWARE no futuro, projetar identidade/namespace/schema próprios e migração revisável; nunca reutilizar automaticamente a política da maquete virtual para autorizar uma placa.

## 6. Mapa de integração restante

| Camada | Reutilizar | Conectar/ajustar futuramente |
| --- | --- | --- |
| Núcleo/simulador | Control/PumpControl e wrappers ensaiados | Extrair de test/support para componente de produção aprovado; uma única implementação de guardas por linguagem; preservar física do SimulatedBoard e proveniência dos níveis. |
| Bytes/link/transporte | Estrutura de serial, reset, fila limitada e testes de DeviceLink | Adaptador versionado, negociação e lease; não instanciar dois links escrevendo na mesma porta; separar boot/capacidade de porta aberta. |
| Coordenador | AutomationCoordinator e regras de admissão/reconciliação | Composição única em device-service; dono do tick/heartbeat/flush; encerramento/timeout, perfil e estados; isolar a parada de I/O bloqueante. |
| Persistência | PolicyStore e OccurrenceJournal | Fonte privada por instalação/fonte; um escritor, rotação/limite de 2 MiB, integridade, recuperação de lock e compatibilidade de schema. Sem apagar diário para desbloquear. |
| REST/socket/manual/DEMO | Sessões, csrf, master e caminhos já existentes | Mesmo contexto verificável e barreira; revalidar ao despachar; impedir chamadas diretas v1 quando AUT-2 estiver selecionada. DEMO não pode restaurar uma partida após suspensão. |
| Scheduler | Reserva de ocorrência e prevenção de duplicidade | D02/D06 no coordenador e no controlador; sem prepareManual implícito, sem replay de ocorrências impedidas ou perdidas. |
| Perfil/Assistente | CRUD e contexto sanitizado existentes | Referência operacional confirmada para todos; perfil pessoal apresentado separadamente; IA não recebe dados pessoais nem executa decisões. |
| Eventos/histórico | OperationalStore, eventos ao vivo e ações atuais | ID estável de evento, autoria de início/parada/retomada separada, correlação, outbox/deduplicação e recuperação sem repetir efeito para “corrigir” histórico. Não marcar origem desconhecida como auto por ausência de contexto. |
| Interface | maquete.js e view AUT-2E, tokens e cartões premium atuais | Um estado global junto à barra existente; três cartões únicos; DTO sanitizado com capacidades/razões/idade; recusa do último pedido não pode ocultar a política/saída atual. |

O DTO futuro deve distinguir modo/política/saídas, pedido/resultado, versão/capacidades, comunicação, idade/origem da evidência, referência operacional e razão comprovada. Não transmitir todo o diário privado ou o principal de autorização ao navegador. Recomendação agronômica fica separada de guarda obrigatória.

Para o novo fluxo, recomenda-se manual ON somente após suspensão reconciliada. Enquanto AUTO estiver habilitado, a interrupção claramente global deve ser a ação de suspensão aprovada; não fazer um “Desligar B3” desligar três saídas silenciosamente nem deixar AUTO religá-la sem aviso. O tratamento visual dos botões existentes no novo modo precisa aprovação na INT-AUT-6; o modo v1 atual permanece inalterado nesta auditoria.

## 7. Temporização e equivalência

O C++ atual já usa subtração modular uint32. O JS legado usa números comuns; no teste com boot `0xfffff000` e now 904 após 5.000 ms, interpreta diferença negativa. A correção AUT-2D converte tempo raw e idade dos sensores para linha interna crescente no adaptador isolado; não mudou PumpControl/SimulatedBoard operacionais.

SimulatedBoard usa `Date.now()-epoch`, não millis truncado a uint32. Não se conclui que o painel atual falhe automaticamente aos 49,7 dias. Relógio civil regressivo e pausas do processo são problemas adicionais; relógio monotônico local deve reger deadlines, sem comparar diretamente com millis remoto.

O adaptador isolado pressupõe avanços observados menores que meia faixa uint32 (~24,85 dias); uma volta inteira sem observação não é detectável só pelo raw. Sessão, heartbeat e relógio do proprietário precisam invalidar esse histórico. Sem evidência de continuidade, voltar a UNKNOWN, não ajustar um timestamp para parecer recente.

Falta para o runtime: aprovar a fronteira de conversão, preservar idade real de cada sensor, rever calibração/pausas/boot/rollover e testar ciclo, cooldown, gap, simultaneidade, heartbeat, deadline de agendamento e histórico em todas as origens. Não alterar thresholds/durações para obter paridade. Atualizar o C++ apenas se uma necessidade for demonstrada e autorizada separadamente; nenhuma mudança de firmware é feita aqui.

## 8. Subetapas propostas — nenhuma está autorizada por este plano

Cada etapa tem revisão própria. Conclusão de uma não autoriza iniciar a seguinte. Arquivos novos abaixo são candidatos, não arquivos criados nesta auditoria.

### INT-AUT-1 — Fechar contratos e testes de compatibilidade (primeira recomendada)

| Item | Entrega futura proposta |
| --- | --- |
| Objetivo | Transformar as abstrações em contrato inequívoco antes de alterar qualquer runtime. |
| Arquivos | Novos contratos/fixtures sob docs/test; leitura dos codecs, wrappers, coordenador/store e apresentação existentes. |
| Alterações planejadas | Esquemas/capacidades, IDs/revisões, ACK versus RESULT, filas/deadlines, perfil, falhas, persistência/antirollback e matriz de versões. Modelos/testes puros isolados. |
| Dependências | D01–D08; revisão das decisões técnicas da seção 11 e dos bloqueadores B01–B14. |
| Testes | Fixtures canônicas cruzadas, invalidez/duplicação, tamanho máximo, modelos de boot/fila/contador esgotado e idempotência com payload divergente; sem comandos operacionais. |
| Aceitação | Nenhum fresh/auth/perfil de fixture tratado como garantia real; todos os estados/resultados/prazos documentados; cenários impossíveis ficam pendentes, não aprovados artificialmente. |
| Riscos | Contrato exceder buffers, prometer exatamente uma execução em falha distribuída ou ocultar dependência de armazenamento confiável. |
| Reversão | Revisar/remover somente artefatos isolados dessa entrega, preservando contratos anteriores como baseline; runtime intocado. |
| Aprovação adicional | Aprovação específica para INT-AUT-1; escolhas de persistência/antirollback e protocolo são revisadas antes da INT-AUT-2/3. |

### INT-AUT-2 — Política durável e relógios nos núcleos isolados

| Item | Entrega futura proposta |
| --- | --- |
| Objetivo | Provar boot inibido, frescor e temporização sem placa. |
| Arquivos | Wrappers C++/JS, test/support, scripts de emulação, nova interface de NVM falsa; futuros módulos de núcleo fora de test apenas se aprovados. |
| Alterações planejadas | Registro mínimo de boot/identidade/integridade, recuperação conservadora e limites; consolidar conversão de relógio sem duplicar guardas. Ainda sem sketch operacional substituído. |
| Dependências | Contrato INT-AUT-1 aprovado e layout/ameaça de persistência definidos. |
| Testes | Corte em cada etapa de escrita simulada, dado antigo/corrompido, reset/ambiguidade, esgotamento, múltiplos wraps nas linhas suportadas e matriz de sensores/guardas; paridade C++/JS. |
| Aceitação | Nenhum reset/heartbeat reaproveita autorização; nenhuma guarda relaxada; capacidades de armazenamento e limitações verificáveis; recurso não suportado impede atuação. |
| Riscos | Desgaste/custo de NVM, falsa proteção contra backup, mudança de tempo que encurte ou prolongue ciclo indevidamente. |
| Reversão | Manter versões isoladas anteriores e fixtures; sem upload, sem conversão do estado real; nenhum rollback rotulado como fisicamente seguro. |
| Aprovação adicional | Código de persistência/controlador e extração de módulos exigem autorização; implementação física/eletrônica segue fora. |

### INT-AUT-3 — Codecs v2 e comunicação por bytes em computador

| Item | Entrega futura proposta |
| --- | --- |
| Objetivo | Demonstrar o contrato no fio virtual, não apenas em chamadas de método. |
| Arquivos | Novos codecs/link v2 e testes, Protocol.h/sketch em cópia ou variante isolada autorizada, serial-transport via porta falsa, scripts de emulação. |
| Alterações planejadas | Parser fechado, anúncio/negociação, ACK/RESULT, fila e consulta, capacidades/identidade/perfil e inibição; bloquear legado na variante v2. |
| Dependências | INT-AUT-1/2 aprovadas; orçamento de quadros e memória. |
| Testes | UART emulada, chunks, framing/checksum, filas concorrentes, silêncio/overflow/reboot, v1/v2 e todas as perdas/duplicações; medir latência em software e recursos. |
| Aceitação | Bytes Node/C++ interoperáveis; v1 não recebe atuação AUT-2; lease encerrado não volta a enviar; estado/ACK não rejuvenescem sensores; agendamento condicionado implementado ou capacidade recusada. |
| Riscos | RAM/stack, incompatibilidade de parser, reabertura reutilizando fila, ACK pendente sem conclusão. |
| Reversão | Remover seleção da variante de teste e manter par baseline; sem force push, troca física de firmware ou fallback automático para operar v1. |
| Aprovação adicional | Autorizar a variante v2 isolada; substituição do sketch operacional e porta física precisam aprovação posterior. |

### INT-AUT-4 — Composição do backend, persistência e autorização

| Item | Entrega futura proposta |
| --- | --- |
| Objetivo | Um único caminho controlado para comandos, ainda em aplicação de teste sem UI ativa. |
| Arquivos | automation-coordinator/store, device-service, device-link/adaptador v2, server/rotas/controladores em composição de teste, eventos/OperationalStore e novos testes. |
| Alterações planejadas | Resolver de sessão/usuário no servidor, tick/heartbeat/flush com ciclo de vida, fontes/identidades privadas, escrita que não paralise a tentativa de inibição, histórico/autoria/deduplicação e logs sanitizados. |
| Dependências | INT-AUT-3 e estratégia durável aprovada; revisões de schema/API se necessárias. |
| Testes | MASTER/CLIENTE, sessão/CSRF/revogação entre fila e envio, dois escritores, disco lento/travado/corrompido, reinícios, outbox, fonte errada e todas as entradas manuais/legadas. |
| Aceitação | Nenhum principal vem do body; nenhum transporte escreve fora do coordenador no modo novo; sem claim de persistência/OFF antecipados; teste memory funciona sem MySQL. |
| Riscos | Duas filas/coordenadores, bloqueio de event loop, publicação de diário privado, migração silenciosa e mistura SIMULATION/HARDWARE. |
| Reversão | Desativar composição nova, preservar arquivo/journal e identidades; runtime incompatível não reabre energização. Nenhuma remoção de política para liberar acesso. |
| Aprovação adicional | Autorizar alterações de APIs/composição/persistência; migração de banco, se indispensável, exige proposta explícita, nunca implícita nesta etapa. |

### INT-AUT-5 — Perfil operacional, scheduler, DEMO e todas as origens

| Item | Entrega futura proposta |
| --- | --- |
| Objetivo | Cumprir D02/D05/D06 sem uma origem alternativa contornar suspensão. |
| Arquivos | scheduler, device-service, irrigation-demo, stores de ocorrência/ações, contexto do Assistente, aplicação/DTO de perfil e testes. |
| Alterações planejadas | Uma referência operacional confirmada; ocorrência automática finita sem trocar para MANUAL; invalidar intenção da DEMO em suspensão; ação humana do chat passa pelo mesmo caminho, sem execução autônoma da IA. |
| Dependências | INT-AUT-4; comando condicionado e confirmação de perfil no v2; revisão de origem/autoria/eventos. |
| Testes | Reinício perto do horário, reserva/impedimento/repetição, B3 ocupada, divergência de perfil, edição durante ciclo, dois usuários, DEMO em andamento e perdendo comunicação. |
| Aceitação | Ocorrência impedida não reaparece; duração é teto; seleção pessoal não muda instalação; suspensão não é limpa por sensor, fim de ciclo ou DEMO; IA não recebe dados pessoais. |
| Riscos | Duplicidade entre diários, aplicação de perfil no meio do ciclo, origem inventada por contexto ausente, alteração indevida de permissões. |
| Reversão | Desativar origem nova sem executar ocorrências acumuladas; preservar reservas/eventos; não voltar ao scheduler legado para contornar a política ativa. |
| Aprovação adicional | Integrações específicas e qualquer campo/alteração estrutural precisam autorização; CRUD/permissões individuais continuam fora do escopo. |

### INT-AUT-6 — UI integrada bloqueada e validação completa em simulação

| Item | Entrega futura proposta |
| --- | --- |
| Objetivo | Mostrar dados e estados reais do caminho novo antes de liberar comandos ao usuário. |
| Arquivos | maquete.js/arthur.html e CSS compartilhado mínimo, adaptador AUT-2E, DTO/eventos, testes de navegador/integração; não copiar fixtures para public como telemetria. |
| Alterações planejadas | Estado global junto à barra atual, mesmos três cartões/durações/controles, razões e idade; UI nova inicialmente somente leitura/indisponível, ligada a simulador v2 real. Separar aviso de recusa do estado global. |
| Dependências | INT-AUT-4/5 e DTO fechado; gate do backend deve negar atuação nova até aprovação. |
| Testes | Percurso HTTP/socket→coordenador→bytes→simulador/CPU→ACK/RESULT→UI; dois navegadores; falhas em cada ponto; nenhum listener duplicado; dois temas, teclado, zoom e larguras 360–1920. |
| Aceitação | Sem controles duplicados; pedido não vira sucesso; ON conhecido não é escondido; CLIENTE sem novos poderes; inspeção visual real feita ou pendência bloqueando aprovação visual, sem contornar ferramenta. |
| Riscos | Toggle só no frontend, dados de fixture aparentando reais, recusa antiga escondendo política atual, ativação acidental por botão antigo. |
| Reversão | Retirar UI nova e manter backend gate fechado/política preservada; layout premium e telas anteriores recuperáveis sem reescrever commits. |
| Aprovação adicional | Autorizar integração visual mínima e critérios de botão AUTO/MANUAL; botões de comando novos permanecem bloqueados até INT-AUT-7. |

### INT-AUT-7 — Ativação controlada somente em SIMULAÇÃO

| Item | Entrega futura proposta |
| --- | --- |
| Objetivo | Habilitar o fluxo completo local e explicitamente aprovado, sem Arduino. |
| Arquivos | Config/composição/rotas/gate e UI mínima já entregues; documentação, testes de aceitação e reversão. |
| Alterações planejadas | Seleção explícita do par compatível de simulação; ativação MASTER do novo fluxo apenas após checklist; boot/reconexão continuam inibidos até retomada confirmada. |
| Dependências | Todas as provas/checklist da seção 9; decisões de risco aprovadas; sem bloqueador crítico aberto para a garantia anunciada. |
| Testes | Ensaio de aceitação em aplicação simulada, parada com carga de pedidos, falha do disco/link/backend, retomada/recusa, scheduler/DEMO e observação conjunta de dois clientes. |
| Aceitação | Nenhum religamento inesperado nos ensaios; autorização/travas intactas; fonte SIMULAÇÃO sempre clara; tempos medidos publicados como software, não físicos; rollback ensaiado. |
| Riscos | Confundir ativação virtual com autorização de hardware; copiar política virtual para placa; v1 usado como fallback operacional. |
| Reversão | Primeiro fechar novas admissões, preservar suspensão/intenção e registros; voltar somente a par/estado compatíveis ou ficar indisponível. Nunca apagar política nem religar AUTO para testar reversão. |
| Aprovação adicional | **Aprovação final explícita de ativação**, com diff/resultados/configuração revisáveis; não coberta pela aprovação de INT-AUT-1–6. |

Os passos são entregas propostas e não commits autorizados. Ao implementar futuramente, cada uma deve fornecer diff, resultados, limitações, arquivos e reversão antes de pedir autorização da seguinte.

## 9. Checklist para liberar suspensão no sistema simulado

Nenhum item abaixo está marcado como concluído por este plano:

1. Contrato fechado de capacidades, sessões, revisões, perfil e confirmação de aplicação; buffers/memória medidos.
2. Simulador e controlador emulado usam o mesmo contrato, sem tradução enganosa para v1; todos os caminhos legados identificados e impedidos no modo AUT-2.
3. Boot/perda/retomada e expiração local provados, incluindo pedidos aguardando capacidade; nenhuma autorização antiga após reset/reabertura.
4. Persistência da política recuperável inclusive em memory, writer único, limites/retensão/lock definidos e degradação visível; alcance do antirollback aprovado.
5. Interrupção prioritária não depende de perfil/sensor saudável ou de gravação concluída, preservando autorização humana; bytes em trânsito e efeito incerto são tratados explicitamente.
6. Manual novo durante suspensão e retomada MASTER passam por todas as travas, inclusive SOIL_WET, duração, fonte/destino, sensores, cooldown, gap e simultaneidade.
7. Perfil único e agendamento condicionado; nenhum replay, duplicidade ou partida de DEMO/socket/Assistente fora do coordenador.
8. Evidência recente e motivos comprovados no DTO; nenhum dado ausente vira zero/OFF; política e saída são eixos distintos.
9. Testes de integração, falhas, múltiplos clientes e visual/a11y pertinentes passam, sem substituir teste real por mock equivalente na declaração.
10. Reversão validada mantendo a proibição de religamento; nenhuma combinação incompatível autoriza atuação.
11. Aprovação final do usuário para ativação em SIMULAÇÃO; ausência explícita de autorização física.

## 10. Preparação futura para Arduino — evidências e requisitos, sem execução

| Categoria | O que existe / falta | Condição para avançar |
| --- | --- | --- |
| Já exercitado em software, conforme relatórios | Contratos puros, guardas/boias, componentes C++/JS, falhas/reinícios isolados, arquivos temporários e apresentação JSDOM | Preservar esses testes; resultados não são comprovação de hardware nem de ponta a ponta v2. |
| Ainda necessário em software | Codecs completos por bytes, NVM falsa com falhas, memória/stack do sketch novo, origem de perfil, scheduler/DEMO, clocks, antirollback, UI e rollback completos | Gates INT-AUT-1–7 e relatório de cobertura real. |
| Depende de comunicação com placa, em autorização posterior | Modelo/revisão da placa e firmware compatíveis, porta/driver/identidade, reset ao abrir porta, negociação/telemetria/ACK/RESULT reais e perda/reconexão | Um plano específico deve começar pela comunicação sem autorizar atuação; só depois de aprovação, com perfil de teste que impeça comandos de saída. Esta auditoria não enumerou portas nem confirmou placa conectada. |
| Exige validação física supervisionada posterior | Correspondência entre saída lógica e comportamento físico, sensores reais/calibração, limites práticos e medidas de segurança do conjunto | Avaliação e acompanhamento de adulto responsável e profissional qualificado, com autorização própria e critérios de interrupção definidos por eles; nenhum roteiro elétrico/acionamento é fornecido aqui. |

O alvo de compilação atual é UNO/ATmega328P, com drivers específicos; isso não confirma a placa que estará disponível. Antes de propor validação física, revisar a documentação técnica de hardware, firmware/identidade, recursos e limites, bem como as diferenças entre nível informado, boias discretas e umidade relativa. Não inventar percentuais físicos de rio/poço a partir das boias.

A comunicação real e a atuação real são aprovações separadas. Não alterar SIMULATE, instalar/gravar firmware, abrir porta ou solicitar bomba para “ver se funciona” durante o planejamento. Parada por software não substitui uma medida física de segurança apropriada. Nenhum teste emulado concede liberação física.

## 11. Decisões técnicas que exigem aprovação adicional

As decisões funcionais D01–D08 não são reabertas. Estas são escolhas de implementação pendentes:

| Escolha | Recomendação para INT-AUT-1 | Aprovação pendente |
| --- | --- | --- |
| Negociação/frames/capacidades | v2 explícito, anúncio seguro e confirmação em fases; v1 sem atuação AUT-2 | Sim; bytes/IDs/RESULT/tabela de motivos ainda precisam fechamento. |
| Persistência no controlador | Boot sempre inibido + época durável mínima verificada, sem restaurar ENABLED | Sim; layout, recursos, desgaste e falhas antes de codificar/promover ao sketch. |
| Antirollback | Delimitar ameaça e âncora independente; sem prometer detecção com hash/slots apenas | Sim; solução/custo/limitação e seu efeito sobre ativação virtual e física. |
| Espera por recurso/deadlines | Espera finita e resultado correlacionado ou recusa explícita; não alterar guardas para caber em 5 s | Sim; valores finais baseados em testes, inclusive cancelamento local. |
| Armazenamento/I/O/histórico | Identidade por instalação/fonte, parada não bloqueada por fsync, outbox/retensão e lock assistido | Sim; schema/migrações, se houver, precisam proposta separada. |
| Relógios | Levar a solução isolada ao runtime só após provar fronteira de tempo/sensores | Sim; nenhuma mudança de firmware operacional nesta auditoria. |
| UX dos controles existentes no modo novo | Um controle global explícito para interromper AUTO; manual depois de suspensão, mantendo três cartões únicos | Sim; integração visual e gate backend antes de habilitar qualquer ação. |
| Ativação / Arduino | Primeiro somente simulação compatível, depois comunicação e validação supervisionada em aprovações distintas | Sim, em cada liberação. |

## 12. Verificação desta auditoria e entrega

Foi feita inspeção estática de arquivos e do Git. Nenhuma suíte, motor, adaptador, modelo Ollama, acesso ao banco ou comando de bomba foi executado. Os resultados numéricos citados vêm dos relatórios anteriores. Esta entrega não cria novos testes aprovados.

Somente `docs/PLANO-ATIVACAO-AUTOMACAO.md` é acrescentado. Um manifesto de hashes de arquivos de código/documentação preexistentes foi registrado para conferir preservação após a escrita. Git já tinha duas modificações rastreadas da AUT-2B e vários arquivos não rastreados de etapas anteriores; não foram incluídos, revertidos ou sobrescritos por este plano.

Sem commits ou mudança de serviços/configuração. Aguardar aprovação **somente da INT-AUT-1** antes de iniciar qualquer implementação proposta. Firmware continua NÃO VALIDADO fisicamente.
