# Integração Arduino e monitoramento real — implementação de software

07/12/2026. **Software integrado e testado com serial virtual em memória; hardware NÃO VALIDADO.** Sem COM física, gravação, alteração elétrica, atuação, instalação, commits ou ativação AUT-2/INT-AUT-3. O `.env` real e os serviços em uso não foram alterados/reiniciados.

## 1. Resultado

Conectado o receptor MON-HW existente ao backend e à Water Experience existentes. A nova composição não substitui o controlador operacional e não implementa um segundo motor de sensores/cálculos. Reutiliza ReservoirObserver, HcSr04Monitor, ReservoirMonitoring e as conversões/preferências anteriores.

O caminho preparado é porta explicitamente solicitada pelo MASTER → identidade esperada → integridade/sessão/sequência/tempo → filtros independentes → calibração/conversões → API autenticada → apresentação atual. Amostras inválidas ou ausentes não viram zero nem simulação silenciosa. Rio permanece 50% ilustrativos/SIMULADO; referência Poço 25 L e Caixa 6 L preservada, sem criar calibração física.

Perfil físico continua bloqueado tanto no sketch como na configuração privada. Não faltam páginas/protótipos para liberar leitura: faltam os dados e as aprovações físicas enumerados na seção 6. Conexão de hardware não foi exercitada; prontidão de código não é certificado de operação física.

## 2. Arquivos desta entrega

Novos:

- `src/monitoring/observer-serial.js`: transporte receptor explícito, sem write/heartbeat, auto-open ou reconexão automática; lease privada e lock do SO.
- `src/monitoring/observer-identity.js`: anúncio v2 com campos fechados, identidade/unidades e checksum canônico.
- `src/monitoring/observer-runtime.js`: composição com receptor existente, ciclo de conexão, gate físico, tempo conservador, boot crescente, invalidação por configuração/perfil e DTO observador.
- `test/observer-runtime.test.js`: 11 testes novos, incluindo fluxo completo com sessão real e DOM atual.
- `docs/observer-hardware.example.json`: ficha explícita, bloqueada, sem pinos/medidas presumidos.
- `docs/INTEGRACAO-ARDUINO-MONITORAMENTO.md`: contrato implementado, limites, configuração futura e checklist supervisionado.
- Este relatório.
- `firmware/archive/v1-source-2026-12-07/`: cinco fontes v1 atuais e MANIFEST.json com hashes/HEAD. Não comprova o binário instalado no Uno.

Preexistentes modificados, somente neste escopo:

- `server.js`: instancia o monitor observador inerte, monta rotas existentes e encerra somente sua conexão no close da aplicação.
- `src/config.js` e `.env.example`: seleção explícita `off|hardware` e caminho de perfil privado. Nenhuma alteração do `.env` real.
- `src/routes/reservoir-routes.js`: DTO integrado/no-store e POST de conectar/desconectar exclusivo MASTER com CSRF global existente. Não há ingestão HTTP.
- `public/reservoir-monitoring.js`: apresentação com origem/idade/falhas, unidade independente, estado da conexão e seleção COM pelo MASTER no cartão existente. Sem comandos de bombas novos; tema/layout principal preservados.
- `src/monitoring/reservoir-observer.js`: mesma validação/cálculo; origem esperada explícita, margem de deriva e despacho de anúncio separado, sem I/O ou atuação.
- `firmware/monitoring-readonly/ObserverConfig.h`, `ObserverFrame.h`, `monitoring-readonly.ino`: envelopes TEST/HARDWARE separados e anúncio v2 com emittedUs/checksum; captura, filtros e proteções do bloqueio físico preservados.
- `firmware/monitoring-readonly/HardwareProfile.pending.h` e `README.md`: estado de prontidão atualizado, sem remover o erro de compilação físico ou escolher pinagem.
- `scripts/check-observer-sketch.js`: comparação byte a byte do novo anúncio C++/Node, além das amostras.
- `test/observer-backend.test.js`: uma expectativa de fronteira atualizada, explicada abaixo.

Nenhum arquivo operacional v1, PumpControl, DeviceService, simulador, banco, autenticação, permissão ou Assistente foi alterado nesta entrega. As modificações preexistentes nesses arquivos permanecem como estavam.

## 3. Testes e evidências

Regressão ampliada executada:

```powershell
node --test --test-reporter=spec --test-concurrency=1 test/observer-runtime.test.js test/reservoir-references.test.js test/observer-sketch.test.js test/observer-backend.test.js test/hc-sr04-monitor.test.js test/reservoir-observer.test.js test/reservoir-monitoring.test.js test/water-experience.test.js test/settings-ui.test.js test/ui-navigation.test.js test/int-aut2.test.js test/int-aut1-contract.test.js test/automation-presentation.test.js test/aut2-recovery.test.js test/automation-coordinator.test.js test/aut2-controller.test.js test/aut2-parity.test.js test/aut2-contract.test.js test/protocol.test.js test/auth.test.js test/phase2.test.js
```

**347 aprovados, zero falhas/cancelados/ignorados; 119,74 s.** Nessa execução havia oito testes novos. Depois foram acrescentados três casos (cancelar abertura em andamento, zero/revogação de perfil e configuração desconhecida) e refinada a validação do perfil/configuração. Verificação final direcionada:

```powershell
node --test --test-reporter=spec test/observer-runtime.test.js test/observer-backend.test.js
```

**27 aprovados, zero falhas/cancelados/ignorados; 6,57 s**, incluindo os 11 novos e 16 anteriores. A repetição final também conferiu a separação do rótulo global TEST/HARDWARE no DTO. Não somar execuções repetidas como testes distintos. Não foi executada novamente toda a suíte ampliada após esses três casos; os módulos alterados e o fluxo completo foram reexercitados na execução final. Não é a suíte integral do projeto.

| Verificação | Evidência em computador |
| --- | --- |
| Dois sensores, %/L e referências | Canal Poço e Caixa independentes; capacidades 25/6 L, filtros/conversões e preferência por conta/navegador. Calibrações de fixture são fictícias, não aplicadas ao projeto. |
| Fluxo ponta a ponta | Classe serial virtual injetada → anúncio fragmentado → amostras → backend real com DB memory/sessão/CSRF → GET → scripts atuais da Water Experience no JSDOM. TEST nunca aparece como SENSOR FÍSICO. |
| Falhas | Timeout de um não preenche o outro; fonte/versão/IDs/checksum inválidos, sessão antiga, replay, perda, reinício/reconexão, ausência/alteração de calibração, revogação do perfil e zero válido. |
| Exclusividade e cancelamento | Segundo proprietário recusado; lease mantida durante abertura pendente e liberada depois do fechamento; erro/desconexão não reconecta automaticamente. |
| Ausência de transmissão | Fake serial lança erro se write/set forem usados; caminho completo passa. Transporte expõe apenas open/close e recepção. Sketch sem parser/relés, UART RX desabilitada, GPIO/DDR supervisionados na emulação. |
| Permissões | Anônimo 401; CLIENTE consulta DTO, mas conexão/calibração e comando de bomba continuam 403; MASTER precisa CSRF. Não há endpoint de amostras. |
| Preservação | Protocolo VERSION=1, guardas/SOIL_WET/ACK/fila e AUTO legado, cinco boias/três controles, UI/configurações/navegação, autenticação/sockets, scheduler/histórico/CSV e componentes AUT/INT. |
| Sem valores falsos | Leitura ausente não vira zero; perda não recupera valor anterior; dados virtuais permanecem TEST/SIMULAÇÃO; sem calibração, distância não se transforma em nível/volume. |

A serial virtual é um objeto EventEmitter em memória com API de porta, **não** um driver COM virtual instalado no Windows. Não foram abertas portas de sistema. O teste não certifica comportamento do driver USB real.

### Compilação e emulação do sketch

Perfil TEST, alvo Uno/ATmega328P, sem upload:

- Flash: **16.084 bytes**.
- RAM estática: **1.028 bytes**.
- Pilha máxima observada: **745 bytes**; margem observada: **274 bytes** no ensaio.
- **26 + 9** amostras virtuais em boots 2/3, novo anúncio e amostras iguais ao encoder Node.
- Seis compilações negativas recusadas, incluindo perfil físico bloqueado/mistura de perfis/TEST inválido.
- Seis vetores SHA e oito verificações de falhas de boot aprovados.
- `physicalHardware=false`.

Comparação anterior MON-HW-8: flash 15.598, pilha observada 548, margem 471. O anúncio com checksum aumentou custo de flash/pilha; a RAM estática ficou igual. A margem observada passou na guarda do harness, mas não é prova de pior caso físico, de IDs finais ou de interrupções em todas as condições. Recompilar e reavaliar o perfil físico final antes de qualquer autorização.

### Ajuste de teste anterior

O teste de grafo MON-HW-5 proibia server.js de alcançar qualquer receptor observador, pois naquela etapa ele era isolado. Esse requisito deixou de corresponder ao escopo agora autorizado. Foi substituído por verificações de que o server alcança **o receptor existente**, a rota de prévia continua não montada e DeviceService/PumpControl/SimulatedBoard não importam o monitor observador. As asserções de ausência de saída no núcleo/receptor foram preservadas. Nenhum teste de travas, permissões ou comandos foi relaxado.

O runner ganhou uma asserção adicional de igualdade do anúncio, sem remover as comparações de amostras, GPIO, boot ou builds negativos.

`node --check` passou nos JavaScript de produção/teste/runner tocados; `git diff --check` sem erro de whitespace, apenas avisos de normalização de finais de linha. Os testes usam memória/diretórios temporários; o fallback MySQL legado usa porta 1 indisponível. Sem migração/escrita no MySQL real, Ollama ou ensaios de IA.

## 4. Limites importantes

O perfil físico continua **não compilável** até aprovação. HARDWARE está preparado no codec, transporte e apresentação, mas não foi provado com placa ou instalação. A sessão física não será aberta automaticamente nem para “testar”.

Checksum não autentica hardware. A comprovação de idade depende de atraso/deriva conservadores verificados e do relógio monotônico; não se pode provar latência arbitrária apenas ouvindo um anúncio inicial. Boot persistido reduz replay de épocas já observadas, mas restauração conjunta de arquivo/EEPROM antiga não possui antirollback absoluto. Leia as hipóteses no guia.

Falha de configuração, lease residual, driver pendente, identidade incompatível, limite temporal ou calibração não confirmada devem permanecer indisponíveis para revisão, sem contornar bloqueios. O fechamento de uma abertura nativa pendente aguarda o driver; seu tempo de resposta real é pendência de validação Windows/USB.

Não foram feitas capturas ou inspeção visual pintada em navegador nesta entrega. JSDOM verificou valores/estados/controles reais e regressões de layout existentes; isso não equivale à avaliação visual em 360px/tablet/desktop. Nenhum servidor do usuário foi iniciado ou interrompido para obter uma prévia.

## 5. AUTO/MANUAL e programa preservado

O Uno só executa um sketch de aplicação: instalar o observador futuramente substituirá o programa operacional. As cinco boias e proteções v1 não rodam simultaneamente nele. Fonte preservada em `firmware/archive/v1-source-2026-12-07`, mas o programa efetivamente instalado e a EEPROM ainda precisam identificação/preservação supervisionadas.

Regra desejada documentada: MANUAL suspenso até retomada explícita MASTER; heartbeat/reset não autorizam AUTO. V1 ainda inicia AUTO e retorna AUTO após perda de heartbeat (~10 s). AUT-2/INT-AUT isolados não foram ativados; faltam negociação/bytes, persistência/âncora e relógios reais, integração do coordenador/agendamentos/perfil/UI e testes de reconciliação. SOIL_WET permanece. Não declarar nova suspensão funcionando.

## 6. Impedimentos físicos restantes e próxima ação mínima

1. Professor/responsável confirmar placa/USB, variantes dos sensores, conexões e quatro sinais; aprovar condições elétricas, reset e cargas isoladas.
2. Registrar vazio/cheio, orientação e faixa útil medidas, especialmente zona mínima da Caixa de 10 cm; aferir capacidade útil/geometria. Referências 25/6 L não bastam.
3. Aprovar identidade/build, EEPROM/provisionamento/recuperação, limites de tempo e revisão da calibração; então revisar o perfil físico e recompilar.
4. Autorizar separadamente validação supervisionada sem cargas energizadas, com registro de identidade, tráfego, leituras independentes, falhas/reconexão e critérios de interrupção.

Procedimento proposto para revisão do professor está no guia. Não há autorização para executá-lo nesta entrega. Não conectar, gravar ou acionar por consequência deste relatório.

Avaliação de software pelo usuário, sem hardware: iniciar o backend pela rotina habitual em SIMULAÇÃO, conferir Configurações → Monitoramento, referências/unidades independentes, indicação de monitor observador desativado e abertura bloqueada. Não copiar valores das fixtures para a calibração. Para repetir o fluxo de serial virtual, executar apenas o comando de teste direcionado acima; ele cria e encerra instâncias próprias em memória.

## 7. Preservação e Git

Manifesto inicial: **352 arquivos** rastreados/não rastreados. Comparação SHA-256: **339 preexistentes idênticos, 13 alterados no escopo listado, zero removidos**. Acrescentados **13 arquivos**, incluindo guia, relatório, ficha, módulos/teste e seis arquivos do arquivo de preservação. Total final: 365. Firmware operacional v1 e todas as alterações anteriores fora do escopo foram preservados byte a byte.

Branch existente `master`; HEAD preservado `387c2bf67289b7049785bfd02d9d1c16cf2e381a`. Sem staging, commits, reset, push ou reescrita. O status continua contendo alterações anteriores e novos arquivos desta entrega. `.env`, perfil privado, boot e leases em `.data` estão cobertos pelo `.gitignore`. A pasta temporária bloqueada de etapas anteriores não foi acessada/removida.

Concluída a integração de software com as limitações explícitas acima. Aguardar aprovação; não avançar para gravação, hardware, bombas ou INT-AUT-3.
