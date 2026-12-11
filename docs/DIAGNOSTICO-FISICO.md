# Primeiro ensaio de sensores — aguardando autorização física

Perfil do sketch integrado `firmware/sda/sda.ino`: **HYDRA_PHYSICAL_DIAGNOSTIC**, identidade serial **UNO_SENSOR_DIAG_V3**. Não é o perfil virtual HYDRA_CANDIDATE_TEST e não libera o perfil operacional.

- Pinagem informada: relés D11/D12/D13; boias máximas D2/D3, LOW informado; Poço D4/D5; Caixa D6/D7; DHT D9; solo A0.
- D11/D12/D13 permanecem entradas sem pull-up no diagnóstico. Isso NÃO garante OFF de um módulo externo: bombas e módulo de relés devem estar fisicamente isolados das fontes e dos sinais da placa. Nenhum pino de buzzer foi atribuído.
- Somente MANUAL. Comandos de bomba, AUTO e alterações são recusados. ACK de diagnóstico não confirma estado físico das bombas. O perfil operacional continua bloqueado.
- Telemetria: distância independente em mm, máximas com debounce, DHT e solo bruto. Não publica % de solo ou de água com calibrações provisórias. A ausência de calibração não vira zero.
- Boias máximas não substituem presença de água na origem, limites mínimos ou as demais proteções. Contato aberto pode ser nível não atingido OU falha de cabo; esse circuito não distingue as causas.

Compilação/verificação SEM upload: `FIRMWARE_DIAGNOSTIC=true node scripts/check-sketch.js` (definir a variável apenas no processo PowerShell). Artefatos em `.data/firmware-diagnostic-build/`. Não usar os binários virtuais/candidatos para gravar a placa.

O receptor `src/monitoring/physical-diagnostic.js` valida identidade, checksum, sequência, reinício e vencimento; não abre porta, não transmite nem aciona. A saída prepara o monitor existente para %/L independentes, mediante calibração revisada; capacidades de referência 25 L/6 L não preenchem calibração. O modo local HYDRA_DIAGNOSTIC=true integra esse receptor ao painel com bombas bloqueadas e estado físico desconhecido. Não abre porta ao iniciar: a conexão exige login MASTER, CSRF, porta explícita e confirmação pelo formulário existente de monitoramento. Não envia heartbeat ou bytes de comando. Firmware V1/V2 não é aceito nesse modo atualizado.

Antes de qualquer gravação ou abertura da COM11: desligar fontes externas e USB, isolar integralmente bombas e relés, conferir alimentação/conexões dos sensores com responsável técnico, reconectar apenas USB e sensores sob supervisão e autorizar explicitamente a operação seguinte. Não confiar no programa desconhecido que está atualmente gravado.

Após upload autorizado, o primeiro teste será de recepção somente leitura a 115200 baud: verificar boot UNO_SENSOR_DIAG_V3; alterar a distância de um sensor por vez; manipular uma boia por vez; observar DHT e solo bruto; desconectar/reconectar somente com alimentação removida e orientação técnica. Leituras inválidas devem virar null, sem reaproveitar a anterior. A confirmação de relés ativos LOW fica para ensaio elétrico separado, inicialmente sem bombas energizadas.

Pendências operacionais: comprovar água na origem B01 sem Rio simulado; definir proteções de nível mínimo/máximo e falhas das duas boias; aferir faixa/distâncias vazio e cheio, capacidade útil e calibração do solo. Nenhum resultado em emulação comprova funcionamento físico.

## Painel local preparado — não iniciado nesta entrega

Após autorização de gravação do V2 e confirmação do isolamento, iniciar o backend com variáveis SOMENTE do processo: HYDRA_DIAGNOSTIC=true, SIMULATE=false, HOST=127.0.0.1, HYDRA_NGROK=false, RESERVOIR_MONITOR_MODE=off, APP_ORIGIN=http://localhost:3000, COOKIE_SECURE=false. Não alterar o .env real. As credenciais seguras existentes continuam obrigatórias.

Entrar como MASTER em http://localhost:3000/login.html. Em Configurações → Monitoramento dos Reservatórios → Conexão de diagnóstico físico, informar COM11 e conectar somente após autorização específica para abrir a porta. O painel mostra DHT, boias máximas, distâncias recebidas e solo bruto. Sem calibração, não calcula porcentagens/litros nem percentual de solo. O novo divisor resistivo crescente ainda precisa de calibração; os limites antigos não são aplicados à leitura diagnóstica.

DIAGNOSTIC_CALIBRATION_SHA256 é opcional e permanece ausente até revisão explícita da configuração calibrada. Alterar a configuração invalida uma revisão anterior. O seletor %/L individual já existente é preservado. Nenhuma calibração física foi inventada.

**D13 é bloqueador para energização:** LED integrado/bootloader Optiboot podem pulsar esse pino antes de setup(), inclusive durante reset USB. O firmware não controla esse intervalo. Não foi alterado o bootloader nem comprovado o comportamento elétrico desta placa. Relés e bombas devem continuar fisicamente isolados; liberação exige revisão elétrica/medição supervisionada e proteção adequada. A emulação executa o sketch, não o bootloader físico.

## Aquisição preparada com bibliotecas

V3 usa Adafruit DHT 1.4.7 (DHT11) e pulseIn(HIGH, 30000) alternado entre reservatórios; o perfil legado conserva seus drivers e 9600 baud. O envelope HYDRA-S v1/checksum/sequência permanece. A identidade V3 anuncia baud=115200, exigido pelo receptor e transporte de diagnóstico. O arquivo fornecido hydra_s_painel.html confirma Web Serial a 115200 e JSON, mas não contém o sketch Arduino: não foi possível comparar o .ino exato. A adaptação segue os métodos descritos pelo usuário, não uma cópia integral do ensaio.

ECHO já HIGH antes do trigger é recusado, mas entrada flutuante ainda pode criar pulsos plausíveis. Confirmar polarização elétrica adequada dos ECHOs e testar sensor desconectado antes de confiar nas leituras. Não existe detecção infalível de presença apenas por plausibilidade de pulsos.

DHT e pulseIn têm trechos bloqueantes; por isso a nova aquisição foi habilitada somente no diagnóstico sem saídas. Não libera a operação física das bombas. O novo divisor resistivo de solo é reportado bruto; nenhuma calibração descendente anterior é aplicada a ele. D13/reset, água na origem B01 e calibrações continuam pendentes.

Na adaptação, a pilha da biblioteca DHT sobrepunha variáveis no primeiro ensaio. Foram reduzidos somente os buffers do diagnóstico (RX128/TX256) e instanciados apenas dois debouncers. O teste AVR verifica margem observada de pelo menos 128 bytes e capacidade dos quadros. Esses ensaios não equivalem a validação física.
