# MON-HW-1 — Preparação do monitoramento híbrido

Data: 04/12/2026. Somente software, interface e testes sem hardware. **SIMULAÇÃO; firmware NÃO VALIDADO fisicamente. Sem commits. INT-AUT permanece pausada; INT-AUT-3 não iniciada.**

## A. Auditoria da arquitetura

Revisados o plano de ativação, contratos/relatórios INT-AUT-1/2, AUT-1 e documentação AUT-2A–E, firmware, DeviceLink/DeviceService, PumpControl, server, telemetria, configurações e Water Experience. Fontes determinantes:

| Fonte | Situação confirmada |
| --- | --- |
| `firmware/sda/sda.ino`, `Protocol.h`, `Config.h` | Alvo UNO/ATmega328P, core AVR e drivers locais. Um ultrassônico legado para Caixa; cinco boias, três saídas, DHT e solo. Não comprova modelo dos novos sensores ou placa real disponível. |
| `telemetry()` no sketch | Envia solo/solo_bruto, temperatura, umidade do ar, caixa percentual, cinco boias, três saídas, modo e alertas. Não envia duas distâncias brutas, IDs/modelos de sensores ou calibração por reservatório. |
| `src/protocol.js` | Envelope/checksum v1, validação de estados/comandos; aceita rio/poco opcionais no backend. Esses campos opcionais não significam que o firmware atual os meça. |
| `src/simulated-board.js` | Rio/Poço/Caixa percentuais virtuais resultantes da simulação. Não são leituras de sensores físicos. |
| `src/services/device-service.js` | Escolhe simulador/serial conforme SIMULATE, mantém heartbeat/comandos/scheduler. Não é transporte exclusivamente passivo de monitoramento. |
| `src/services/settings.js` | Configuração de vazão existente, ligada a estimativa de consumo. Mantida separada do volume armazenado. |
| `public/maquete.js`, `digital-twin.js` | Cena e comandos unificados; renderização por telemetria confirmada. Novos dados complementam somente apresentação. |

O percentual legado da Caixa usa geometria provisória do firmware. **Não foi adotado como calibração confirmada dos novos sensores.** As boias continuam discretas, sem conversão para porcentagem/litros. Os novos modelos dos sensores permanecem desconhecidos; nenhuma pinagem, tensão, polaridade ou biblioteca específica foi inventada.

## B. Módulos e fronteiras

1. Modelo puro de conversão/validação e `IsolatedDistanceMonitor`: aceita somente objetos normalizados de fixtures/adaptadores confiáveis; sem serial, timer de aquisição, comandos ou API de ingestão.
2. Serviço complementar: guarda calibração técnica e produz DTO somente de monitoramento. A ponte atual usa **percentuais de SIMULAÇÃO** disponíveis no v1; raw de distância, unidade e modelo permanecem null quando desconhecidos.
3. Rotas autenticadas: consulta do monitoramento e leitura/gravação protegidas da calibração. Não há POST de amostras ou rota para atuar por uma leitura.
4. Apresentação: seção em Configurações, preferência por conta/navegador e atualização da cena/indicador da Caixa. Nenhuma mudança nos handlers das bombas.

Nenhum módulo novo importa transporte serial ou PumpControl para decidir irrigação. A INT-AUT-1/2 não foi promovida ao runtime nem usada como autorização de hardware.

## C. Arquivos

Criados:

- `src/monitoring/reservoir-model.js` — funções puras, calibração e adaptador de mensagens em memória.
- `src/services/reservoir-monitoring.js` — configuração privada e DTO de apresentação.
- `src/routes/reservoir-routes.js` — rotas adicionais com os controles existentes.
- `public/reservoir-monitoring.js` — preferências, formulário técnico e apresentação.
- `public/reservoir-monitoring.css` — adaptação visual leve, responsividade e movimento reduzido.
- `test/reservoir-monitoring.test.js` — 19 testes novos.
- Este relatório.

Modificados somente no escopo autorizado:

- `server.js`: composição do serviço/rotas complementares depois de autenticação e CSRF.
- `public/arthur.html`: inclusão do CSS/JS novos.
- `public/maquete.js`: dois pontos de conexão da apresentação, sem modificar os comandos.
- `public/digital-twin.js`: separa percentual de altura do texto em litros e sincroniza disponibilidade/comprimento de leitura.
- `public/settings-view.js`: inclui o cartão novo na reorganização responsiva, preservando os nós e rascunhos.

Não foram alterados firmware operacional, protocolo, DeviceLink, DeviceService, PumpControl, SimulatedBoard, autenticação, permissões operacionais, banco, Ollama ou componentes INT-AUT. As alterações preexistentes permanecem separadas das mudanças desta entrega.

## D. Cálculos de nível e litros

Orientação inicialmente suportada: sensor acima da superfície, medição vertical para baixo. Outras orientações não são inferidas; precisam adaptador/calibração específicos posteriormente.

```text
distância_mm = distância recebida × fator explícito da unidade (mm/cm/m)
altura útil estimada = distância_vazio − distância_mm
nível de enchimento (%) = 100 × altura útil estimada / (distância_vazio − distância_cheio)
```

Requisitos para percentual físico: associação/modelo informados, orientação confirmada, extremos e faixa de medição válidos. Vazio deve estar mais distante que cheio, e os extremos devem caber na faixa. Não há valores padrão de calibração. Ausência, valor não numérico, leitura fora da faixa ou fora dos extremos gera indisponibilidade, **sem clamp para um valor plausível**. Zero verdadeiro continua distinguível de null.

Para seção transversal constante, com capacidade útil e altura útil calibradas:

```text
volume estimado (L) = capacidade útil × altura útil estimada / altura útil calibrada
```

A altura útil informada deve coincidir com o intervalo vertical vazio–cheio desta orientação. Não usar a fórmula para recipientes irregulares.

Para geometria por pontos: tabela de pares `heightMm`/`litres`, estritamente crescentes, começando em (0,0) e terminando na altura/capacidade úteis declaradas. Interpolação linear apenas entre pontos, sem extrapolação. A porcentagem é de **altura/enchimento**, não necessariamente de volume.

Sem capacidade/altura/método/pontos suficientes: `litres=null`, com “Volume indisponível — calibração necessária”. Volume armazenado é sempre **ESTIMATIVA**, separado do consumo estimado pelas vazões. Dados de testes usam modelos e medidas fictícios explicitamente identificados; não foram gravados como configuração real.

## E. Configurações e persistência

| Recurso | Implementação |
| --- | --- |
| Unidade Poço/Caixa | Independente: % ou L; localStorage `hydra.reservoir.units.<id>` por conta e navegador. Não sincroniza preferência entre dispositivos. |
| Calibração técnica | Exclusiva MASTER para leitura e escrita, pela autorização existente; CLIENTE não recebe os parâmetros técnicos nem pode salvá-los. |
| Campos | Sensor/modelo, orientação, distâncias vazio/cheio e faixa, capacidade, altura útil, método e pontos opcionais. Todos começam ausentes, sem presumir hardware. |
| Rascunho | Mensagem de alterações não salvas; navegação/telemetria/resize não recriam campos; preferência visual não marca calibração como salva. Aviso de saída e confirmação para descartar. |
| Salvamento | Confirmação explícita; validação no backend, CSRF, revisão para conflito entre sessões, feedback de erro; campos preservados em falha. |
| Persistência | Arquivo `reservoir-monitoring.json` irmão do SETTINGS_FILE, normalmente `.data/reservoir-monitoring.json`. Criado somente quando MASTER salva. Não modifica arquivo de vazões ou política AUT-2. |

Arquivo privado, schema/revisão próprios, temporário exclusivo + fsync do arquivo + rename; sem migração MySQL. O caminho público é recusado; `.data/reservoir-monitoring.json` foi confirmado como ignorado pelo Git. Arquivo inválido é preservado e deixa a nova configuração indisponível, sem derrubar o restante do painel. O serviço não grava configuração automaticamente na inicialização.

Esse arquivo é configuração complementar para processo único, não o journal de segurança AUT-2 e não possui garantia antirollback/lock distribuído ou durabilidade física absoluta. Windows/ACL, falhas do disco e writers externos precisam avaliação específica antes de expandir o uso. Preferências visuais nunca mudam os dados brutos, as boias ou a automação.

Rotas novas:

- GET `/api/reservatorios`: leitura autenticada, sem atuação.
- GET `/api/reservatorios/configuracao`: MASTER.
- PUT `/api/reservatorios/configuracao`: MASTER + sessão/CSRF existentes.

Não existe endpoint para o cliente web enviar uma suposta leitura física, mudar o endpoint do sensor ou comandar bombas por volume.

## F. Water Experience

Rio: 50% fixos apenas na apresentação, rótulo SIMULADO/ilustrativo, onda discreta e opção de movimento reduzido. No DTO, `illustrative=true`, `valid=false` para explicitar que não é uma leitura validada. Sua representação fica visível mesmo sem controlador; isso não comprova água disponível. O estado lógico original do Rio/boia permanece inalterado no simulador/controlador.

Poço e Caixa: percentual ou litros conforme preferência, origem SIMULAÇÃO, atualização recebida, estado da calibração/conexão e estados vazios. Indicador principal da Caixa acompanha a unidade. Números grandes usam formatação compacta quando necessário. A altura desenhada utiliza o percentual separado do texto: **10 L não é interpretado como 10%**.

A cena, animações existentes, cinco indicadores de boia e três cartões operacionais foram preservados. Não há controle duplicado. Solo/Plantação continua em escala relativa do sensor, nunca em litros.

Dados ausentes, inválidos ou vencidos limpam a apresentação; a leitura não vira 0. Última atualização acompanha o dado recebido pelo servidor, não é um timestamp físico inventado do Arduino. Simulação nunca é rotulada como medição física.

O layout usa os tokens existentes para os dois temas, duas colunas de campos em espaço suficiente e uma coluna em telas pequenas. Verificação por DOM/CSS não substitui pintura real em navegador: avaliação visual nos dois temas continua pendente, sem capturas nesta entrega.

## G. Testes e resultados

Suíte ampliada executada:

```powershell
node --test --test-reporter=spec --test-concurrency=1 test/reservoir-monitoring.test.js test/water-experience.test.js test/settings-ui.test.js test/ui-navigation.test.js test/int-aut2.test.js test/int-aut1-contract.test.js test/automation-presentation.test.js test/aut2-recovery.test.js test/automation-coordinator.test.js test/aut2-controller.test.js test/aut2-parity.test.js test/aut2-contract.test.js test/protocol.test.js test/auth.test.js test/phase2.test.js
```

**273 aprovados, zero falhas/cancelados/ignorados**, incluindo subtestes; duração reportada: **57,97 s**. Não é a suíte integral do projeto. Inclui os 19 novos, regressões da cena/configurações/navegação, protocolo, simulação, autenticação/CSRF/permissões/sockets e componentes AUT/INT-AUT.

Após o fechamento da exclusividade MASTER para GET da calibração e os ajustes finais de feedback/validade, os **19 testes MON-HW-1 foram reexecutados e aprovados**, incluindo a recusa 403 para CLIENTE. Não somar execuções repetidas como testes distintos.

| Verificação | Evidência |
| --- | --- |
| Percentual, unidades, zero, ausência e faixa | Funções puras com extremos/meio, distâncias inválidas e calibração ausente/inválida. |
| Litros/capacidades/geometrias | Seção constante e tabela irregular; alturas percentuais não equivalem automaticamente a volume percentual. |
| Independência dos sensores | Amostra do Poço não preenche Caixa; associação/fonte/sessão/seq verificadas. |
| Ruído e falhas | Status UNSTABLE, raw inválido, fora da faixa, timestamps ausentes/futuros/vencidos; não retorna valor plausível. |
| Reconexão/reinício | Limpa amostras e exige sessão nova; regressão de relógio invalida observação. |
| Interface | Rio 50% SIMULADO; %/L independentes; dados vazios; rascunhos/segurança do DOM; nenhum POST de comando. |
| Permissões | Anônimo 401; CLIENTE 403 na calibração e operação de bombas; MASTER precisa CSRF e revisão atual. |
| Responsividade estrutural | 360/390/768/1024/1440/1920: reorganização do cartão conserva nós/rascunho/listeners. CSS possui empilhamento, limites e movimento reduzido. |
| Preservação | v1 continua VERSION=1; guardas/boias/AUTO-MANUAL e INT-AUT anteriores passam sem mudanças em seus testes. |

A primeira execução detectou uma atualização assíncrona tentando renderizar após fechamento do DOM de teste. Corrigido o ciclo de vida da apresentação. O teste de fonte também verificou que limpar uma leitura não pode apagar a proteção contra replay; a amostra agora é invalidada preservando a sequência conhecida. Nenhum teste anterior foi relaxado ou reescrito para obter aprovação.

Testes existentes criam servidores locais efêmeros e dados temporários próprios em DB_MODE=memory. O teste legado de fallback MySQL usa porta 1 indisponível; não houve migração/escrita no banco real. As compilações das regressões são harnesses de CPU AVR emulada, não gravação de firmware ou validação física. Ollama real não foi carregado.

## H. Contrato futuro de leitura real

`IsolatedDistanceMonitor` recebe objetos normalizados com `reservoirId`, `sensorId`, `model`, `raw`, `distance`, `unit`, `sampledAt`, `source`, `session`, `sequence`, `valid`, `status`.

- Fontes SIMULATION e HARDWARE são explícitas e independentes do valor numérico.
- `sampledAt` representa tempo de aquisição normalizado pelo proprietário; não comparar diretamente millis remoto com Date.now. A tradução de relógio/idade física ainda exige projeto.
- Associação/modelo precisam corresponder à configuração. Unidades suportadas mm/cm/m são explícitas, nunca inferidas do número.
- Sessão nova limpa amostras; mensagens antigas/repetidas não atualizam validade. Fonte errada invalida a observação afetada sem aceitar replay posterior.
- Amostra válida segue para a função pura; status inválido/instável ou leitura vencida não gera percentual/litros.

É um contrato em memória, **não serialização de protocolo**, não heartbeat e não controlador. Os objetos HARDWARE usados em testes são fixtures rotuladas, não prova de sensor real conectado. O DTO ativo usa apenas o simulador; em modo legado físico, os percentuais novos ficam indisponíveis com motivo PHYSICAL_ADAPTER_PENDING. Não se reutiliza o percentual legado da Caixa como se fosse a distância dos sensores novos.

## I. Dependências do modelo dos sensores

Confirmar posteriormente: modelo/interface real, grandeza e unidade brutas, alcance, região inválida, orientação suportada, comportamento com superfície/ruído, disponibilidade de dados e requisitos de aquisição. Nenhuma escolha de sensor ou driver foi feita. Filtro/mediana específicos, estabilidade física e taxa de aquisição seguem pendentes; nesta etapa, o adaptador rejeita instabilidade explicitamente reportada e valores fora da faixa.

## J. Dependências de calibração física

Vazio/cheio, orientação e posição, faixa útil, altura/capacidade reais e, se necessário, curva altura-volume. Sem esses dados, nenhum percentual físico ou volume real está validado. Calibração configurada na tela é um registro, não certificação de montagem ou sensor. Testes físicos e procedimentos elétricos não foram realizados nem fornecidos.

## K. O que falta no Arduino

O código atual é específico do UNO/ATmega328P e usa core/toolchain AVR, com drivers locais. A placa disponível e o firmware gravado não foram consultados. O novo monitoramento de duas distâncias exige firmware/campos novos, identificação de canais e análise de recursos/framing. **Essas mudanças não foram implementadas**, pois v1 e firmware operacional precisam permanecer intactos.

Uma autorização futura de leitura deverá definir transporte exclusivamente observador e firmware compatível com saídas inibidas no ensaio. Não basta mudar SIMULATE=false: o serviço atual possui heartbeat, filas, scheduler e AUTO local, logo não equivale a conexão passiva. Esta entrega não fornece instrução para abrir a porta, conectar ou gravar a placa.

Leitura, calibração e atuação física são aprovações distintas. Preparação e validação futuras precisam supervisão apropriada, adulto responsável e profissional qualificado. Não se assume que software de parada substitua uma medida física de segurança.

## L. INT-AUT e boias

INT-AUT-1/2 continuam isoladas e com regressões aprovadas. Nenhuma persistência/negociação nova foi ativada. O arquivo de calibração não satisfaz requisitos de boot/antirollback da automação, nem fornece autoridade para retomada.

As cinco boias e suas proteções permanecem exatamente no caminho operacional existente. Nível/litros estimados não liberam bomba ou substituem SOIL_WET, origem/destino, sensores, cooldown, gap, duração, capacidade ou ACK.

Uma divergência futura entre boia e distância deve ser apresentada como divergência a verificar, sem inventar qual sensor falhou e sem usar a leitura mais conveniente para liberar uma saída. Relação entre altura da boia e curva de distância requer calibração real; não deduzir um limite universal percentual. A contradição máxima ativa/mínima inativa continua tratada pelas proteções existentes.

Rio e B01: o desenho lógico original Rio → Poço → Caixa → Plantação permanece, com três bombas lógicas. A maquete pretendida agora não tem sensor/bomba física no Rio; isso não autoriza remover B01 ou suas proteções silenciosamente. Rio 50% é somente ilustração; alertas e estados lógicos do simulador podem divergir dessa ilustração e continuam disponíveis.

## M. Evidências e limitações

Os módulos novos não importam serial, não chamam device.command e não acessam rotas de bombas/modo. A interface só usa GET de monitoramento e PUT de calibração; não envia comandos físicos. Os hashes dos arquivos operacionais/contratos anteriores são conferidos separadamente das cinco edições autorizadas de integração/apresentação.

Não alterados `.env`, lógica de bombas, boias, firmware, protocolo, dados reais de usuários, MySQL, Ollama ou serviços em uso. Não houve nova instalação. Configurações fictícias dos testes ficam em memória ou diretórios temporários e não foram instaladas como calibração do projeto.

Pendente: sensores identificados, geometria e calibração real, driver/telemetria autorizados, ruído físico, alinhamento de relógios, inspeção visual/contraste/toque real e validação supervisionada. Testes JSDOM não comprovam pintura responsiva nem funcionamento físico.

## N. Git e avaliação manual

Sem staging, commits, reset, publicação ou reescrita. O diff rastreado contém também os acréscimos preexistentes em Control.h/PumpControl da AUT-2B; eles não foram feitos nesta entrega. Arquivos AUT/INT e demais não rastreados foram preservados.

Conferência final SHA-256: dos 312 arquivos preexistentes, 307 permaneceram idênticos, cinco receberam somente as alterações autorizadas listadas na seção C e nenhum está ausente. Sete arquivos novos desta entrega. Firmware, motores, protocolo, serviços operacionais e contratos/testes AUT/INT preexistentes ficaram idênticos ao início. git diff --check sem erros de whitespace; apenas avisos de normalização CRLF/LF. Arquivos JavaScript novos e server.js passaram na conferência de sintaxe. A última repetição direcionada concluiu 19/19, sem falhas, em 10,19 s.

Para avaliar, mantenha a configuração de desenvolvimento em **SIMULATE=true**, sem Arduino. Reinicie somente seu backend pelo método habitual (`npm start`) quando desejar carregar os arquivos novos; o servidor em uso não foi reiniciado automaticamente nesta entrega. Entre com sua conta existente e abra Visão Geral/Configurações.

1. Confira Rio 50% SIMULADO, sem controles duplicados, e os níveis virtuais de Poço/Caixa.
2. Escolha L para um reservatório. Sem capacidade/calibração suficiente, deve aparecer a mensagem de volume indisponível; o outro mantém sua unidade.
3. Na conta MASTER, expanda calibração: campos inicialmente vazios. Não invente parâmetros de hardware para testar. Fixtures devem ficar nos testes automatizados.
4. Edite um rascunho sem salvar, navegue entre seções, altere a unidade e redimensione. O rascunho e o aviso devem permanecer. Recarregar calibração pede confirmação para descartar.
5. Na conta CLIENTE, confirme preferências visuais disponíveis e parâmetros técnicos/ações de calibração indisponíveis.
6. Use somente os cenários simulados já existentes para observar ausência/falhas. Não conecte hardware nem altere SIMULATE para testar esta etapa.
7. Inspecione 360/390/768/1024/1440/1920, dois temas, Tab/Shift+Tab, zoom e movimento reduzido. Sem cortes, texto sobreposto ou perda de foco. Essa inspeção visual permanece pendente de avaliação humana.

Concluída somente MON-HW-1. Aguardar avaliação antes de qualquer integração física ou retomada da INT-AUT.
