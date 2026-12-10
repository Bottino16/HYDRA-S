# Frente B — Auditoria de preparação para Arduino

23/11/2026. **Somente auditoria e planejamento. Documento sem commit nesta entrega.**

O sistema continua em SIMULAÇÃO. Firmware NÃO VALIDADO fisicamente. Nenhuma porta física foi aberta, placa detectada, firmware gravado, equipamento acionado ou configuração real alterada. Existência de código e testes virtuais não demonstra prontidão física.

## 1. Arquitetura confirmada no repositório

| Tema | Implementação constatada | Limite da evidência |
| --- | --- | --- |
| Seleção | `src/config.js`: `simulate: process.env.SIMULATE !== 'false'`. Sem variável, usa simulação; apenas a string literal `false` seleciona hardware. `.env.example` recomenda `true`. | Seleção no início do processo; não há troca administrativa em execução. Erro de digitação pode selecionar simulação, sem validação estrita desse valor. |
| Transporte | `src/services/device-service.js`: instancia `SimulatedBoard` ou `SerialTransport`, ambos ligados ao mesmo `DeviceLink`. `transportFactory` permite injeção de falso em testes. | Não há fallback automático de hardware para simulador. Não deve ser introduzido. |
| Serial | `src/serial-transport.js`, biblioteca `serialport`: `SERIAL_PORT` explícita ou `auto`, 9600 baud; repetição por `SERIAL_RECONNECT_MS`, padrão 3000 ms. | Nenhuma COM real ou driver USB foi verificado nesta auditoria. |
| Detecção | Auto aceita exatamente uma porta com vendor ID `2341`, `2a03`, `1a86` ou `10c4`. Zero/múltiplas candidatas não abrem porta. | VID não comprova identidade de HYDRA-S; outros dispositivos podem compartilhar VID. Sem seleção por número de série ou identidade persistente. |
| Reconexão | Timer tenta reconectar; erros/fechamento limpam buffer e chamam reset do link. Linha excedente é descartada até LF. | Sem estado público detalhado de descoberta/abertura/falha ou erro por motivo; exige ensaio de driver e cabo. |
| Envelope | `src/protocol.js` e `firmware/sda/Protocol.h`: JSON ASCII, versão 1, `seq`, objeto `data`, checksum aditivo de 16 bits, uma linha. | Formato fechado, sensível à ordem do envelope e bytes. Checksum detecta corrupção simples; não é autenticação criptográfica. |
| Sequência | Contadores separados por direção, comparação com rollover; boot válido com seq 0 reseta recepção/pendências no backend. | Reinício do backend sem reinício do Arduino precisa ensaio: contador de envio do backend volta a zero e placa pode rejeitar sequência antiga. |
| ACK | `src/device-link.js`: uma transmissão pendente por vez; fila de espera limitada a 16; ACK correlacionado por `data.cmd`; NACK mapeia motivos 1–12. Timeout padrão 2500 ms gera 504; reset rejeita pendências com 503. | Não há reenvio automático que garanta execução única após perda de ACK. Timeout não prova que a saída física desligou. |
| Dados vencidos | Serviço usa `DATA_STALE_SECONDS`, padrão 5 s; snapshot invalida leituras/boias/modo/alertas e retorna bombas desconhecidas. ACK não renova a idade da telemetria. | `connected` significa estado recente, não apenas COM aberta. Interface não distingue conectando de falha serial. |
| Persistência | Serviço registra leituras, eventos, acionamentos e origem simulada/física; perda de conexão encerra registros ativos como `incerta`, sem inventar término físico. | Banco e migrações não foram modificados nem testados em MySQL real nesta entrega. |

### Caminho dos comandos e autorização

`src/routes/monitoring-routes.js` conserva rotas de bombas, modo, limiares e calibração exclusivas MASTER, além da sessão/CSRF existentes. `device-service.js` serializa comandos e rejeita comandos de geração anterior quando muda a conexão; não presume funcionamento mecânico. Os controles do frontend não foram transferidos para outro caminho.

O heartbeat do serviço roda a cada 2 s nas constantes atuais, condicionado à telemetria recente. Na placa, 10 s sem comando válido em MANUAL provoca retorno ao AUTO local. Histórico, agendamento e atualização automática de limiares permanecem ativos no serviço também quando configurado para hardware.

## 2. Firmware atual

Arquivos inspecionados: `firmware/sda/Config.h`, `Control.h`, `Protocol.h`, `Sensors.h`, `sda.ino`; documentação `firmware/README.md` e `docs/PINOS-E-LIGACOES.md`.

- Alvo específico UNO R3/ATmega328P, com ADC e PCINT específicos. Isso não confirma a placa física disponível nem compatibilidade com UNO R4/Mega.
- Pinos declarados: solo A0; ECHO A1; TRIG A2; DHT D11; boias D2/D3/D8/D9/D10; relés D7/D5/D4, ativos em LOW; buzzer D6. D12/D13 livres na configuração.
- Inicialização escreve nível inativo antes de configurar relés como saída; retenção de 5 s e validações de sensores.
- Controle inicia em **AUTO**, não em espera de autorização do servidor. Após a retenção, condições válidas podem iniciar bombas pelo AUTO local.
- Perda de heartbeat em MANUAL também retorna ao AUTO local. Reconectar não constitui garantia de desarme permanente.
- Comandos JSON implementados: `heartbeat`, `setMode`, `pump`, `setThresholds`, `calibrate`.
- Mensagens de saída: `boot`, `state`, `ack` positivo/negativo. Telemetria alvo de 1 Hz, ACKs adicionais; limites de buffers TX/RX específicos da placa.
- Há ainda interpretação legada de caracteres `L`, `D`, `R` para B3, fora do envelope com sequência/checksum. Não foi removida ou modificada. Seu destino deve ser decidido antes da validação serial física.
- `state` inclui solo relativo e bruto, temperatura, umidade do ar, nível percentual da Caixa, cinco boias, três saídas, modo e máscara de alertas. **Não inclui percentuais de Rio e Poço**.
- A calibração de solo é volátil em RAM; retorna a constantes após reinício. Solo seco/molhado ADC 800/300 e geometria da Caixa 30/200 mm são provisórios.
- `pumps` e ACK informam saídas comandadas, não corrente, rotação, posição mecânica de relé ou vazão real. Falhas de contato, fio aberto e relé soldado não são completamente diagnosticáveis por software.

**Lacuna crítica:** o requisito futuro “não acionar na inicialização/reconexão/troca de modo sem autorização” não está garantido pela arquitetura atual. O backend não consegue impedir sozinho o AUTO local após reset ou perda de comunicação. Uma política de armamento diferente exigiria proposta e aprovação específicas de segurança/firmware; não pode ser prometida como simples opção visual. Até lá, ensaios de comunicação devem manter cargas fisicamente isoladas.

## 3. Interface e dependências do simulador

`public/maquete.js` e `public/digital-twin.js` recebem o mesmo `estado_sistema`; tipos inválidos, null ou conexão vencida já produzem “Sem dados”. A cena aprovada não precisa ser recriada para ler campos físicos existentes.

| Recurso | Simulador | Firmware físico atual |
| --- | --- | --- |
| Percentuais Rio/Poço | Valores virtuais calculados no simulador | Ausentes; devem continuar “Sem dados”, sem conversão de boias em porcentagem. |
| Caixa | Percentual virtual | Percentual de altura derivado do ultrassônico e geometria provisória; não equivale automaticamente a litros. |
| Solo | Evolução virtual | Escala relativa do sensor após calibração; não umidade volumétrica universal. |
| DHT e boias | Valores virtuais e injeção de falhas | Aquisição local e validade temporal; calibração/montagem não confirmadas. |
| DEMO-1/cenários/pausa | `simulationControl`, apenas SIMULAÇÃO; criação de demo exige `SimulatedBoard` | Não aplicáveis. UI depende de `session.simulate`; troca dinâmica exigiria revisão do estado da sessão e limpeza dos controles. |
| Histórico/eventos | Marca `simulado` | Serviço já marca origem física; transição deve impedir mistura ou rotulagem indevida. |
| Consumo | ESTIMATIVA por tempo e vazão configurada | Continua ESTIMATIVA; ausência de medidor de vazão. |

O canal legado `dados_sensores` contém conversões derivadas, não uma segunda medição. A interface atual usa `estado_sistema` para os indicadores principais. Antes de integrar hardware, revisar consumidores legados, fontes dos níveis e rótulos para não apresentar dados derivados como medições independentes.

## 4. Proposta arquitetural — ainda não implementada

Preservar `DeviceLink`, os adaptadores existentes e as rotas seguras. Acrescentar futuramente um coordenador administrativo de modo, com estados explícitos: simulação, hardware desconectado, descobrindo/conectando, conectado com telemetria válida e falha. Separar **modo solicitado**, **transporte aberto**, **telemetria recente** e **operação autorizada**.

- Padrão permanece SIMULAÇÃO até validação física; configuração de modo deve aceitar valores explícitos e válidos.
- Primeira versão preferível: configuração administrativa local e reinício controlado, em vez de troca a quente. Uma eventual tela MASTER requer aprovação de escopo e autorização/CSRF existentes, sem novos papéis.
- Seleção real deve mostrar porta, identidade conhecida, efeito de eventual reset da placa e exigir confirmação explícita. Não basta VID.
- Falha real nunca cria simulador automaticamente. A interface permanece em HARDWARE com dados indisponíveis.
- Troca futura deve bloquear novos pedidos, invalidar comandos em trânsito e impedir reaproveitamento de telemetria/ACK da geração anterior. Se não houver confirmação de parada, registrar estado físico desconhecido e impedir troca operacional presumida como segura.
- Não habilitar restauração de pedidos manuais, demonstrações ou agendamentos por reconexão. Política de AUTO, limiares e agendamentos precisa decisão explícita, sem alterar regras nesta entrega.
- Não usar a seleção MANUAL ou um botão de software como substituto de isolamento elétrico. A garantia de não partida depende da política local da placa e de meios físicos adequados.

## 5. Plano incremental proposto

### ARD-1 — Preparar comunicação real sem cargas

**Existente:** transporte serial, configuração de porta, framing, retry e reset do link.

**Arquivos candidatos:** `src/serial-transport.js`, `src/config.js`, `src/device-link.js`, testes de protocolo/Fase 2 e documentação de configuração. Nenhuma implementação agora.

**Mudanças propostas:** expor fases/erros da conexão; validar seleção explícita de modo e porta; identificar dispositivo com mais segurança; definir tratamento de reset USB/DTR e reinício do backend/contador de comando. Não recriar o adaptador.

**Testes:** porta ausente/ocupada, múltiplas candidatas, erro de abertura/escrita, fragmentação, ruído, overflow, desconexão e reabertura com porta falsa; backend reiniciado com placa virtual que mantém sequência.

**Aceitação:** nenhuma queda para simulação; nenhum comando de bomba nos cenários de descoberta/erro/reconexão; erros claros e nenhuma COM física aberta nos testes automatizados.

**Risco/dependência:** reset involuntário ao abrir porta; identificação insuficiente; sequência antiga. Ensaio real posterior exige placa exata, cabo de dados e drivers, com cargas isoladas. Decisão de política de AUTO antes de conectar cargas.

### ARD-2 — Telemetria física e origem na interface

**Existente:** snapshot comum, timeout de dados, atualização Socket.IO, histórico/eventos e validação de sensores.

**Arquivos candidatos:** `src/services/device-service.js`, apresentação de conexão em `public/auth.js`, `public/maquete.js` e `public/arthur.html`, testes de interface/dispositivo. Reutilizar SVG e campos existentes.

**Mudanças propostas:** consumir estados de conexão detalhados; manter Rio/Poço indisponíveis em hardware sem dado percentual; revisar canal legado e rótulos; separar controles de simulação e origem física inclusive após configuração/reinício. Não inventar nível nem mudar protocolo para preencher a ilustração.

**Testes:** frames físicos gravados/falsos sem Rio/Poço; zero, null, atrasos, corrupção e reconexão; mesma origem nos dois navegadores; origem correta em histórico e CSV.

**Aceitação:** nenhum dado virtual rotulado como físico; vencimento remove valores; boias continuam discretas; contagem de saídas confirmadas não implica vazão.

**Risco/dependência:** aparência de nível desenhado confundida com medição; geometria e calibração provisórias. Placa/sensores necessários só para validação física posterior.

### ARD-3 — Caminho de comando e confirmação, sem cargas

**Existente:** sessão, CSRF, autorização MASTER, fila, ACK/NACK, rejeição temporal, limite de duração e feedback de estado.

**Arquivos candidatos:** `src/device-link.js`, `src/services/device-service.js`, testes de protocolo/API; controladores/rotas apenas se lacuna demonstrada. Firmware somente em proposta separada, sem autorização nesta frente.

**Mudanças propostas:** fechar lacunas demonstradas por ensaios de sequência, ACK perdido, comando aceito mas resposta perdida, boot durante pedido e política administrativa de armamento. Decidir o suporte legado `L/D/R` e a política de AUTO. Não modificar travas nem implementar L-2 implicitamente.

**Testes:** um comando por clique; ausência de reenvio de acionamento; ACK antigo não confirma geração nova; falha antes/depois de escrita; NACK; timeout; troca solicitada durante fila e agendamento; todas as permissões atuais preservadas.

**Aceitação:** UI distingue solicitado, aguardando, confirmado, bloqueado e desconhecido; falha não presume desligamento físico; critérios de não partida documentados e satisfeitos no ambiente de teste antes de permitir cargas.

**Risco/dependência:** AUTO local atual impede garantia absoluta de desarme só pelo backend. LEDs/entradas de relé sem bombas apenas em ensaio supervisionado autorizado, com política previamente resolvida.

### ARD-4 — Plano e ensaios físicos supervisionados posteriores

**Existente:** `docs/PINOS-E-LIGACOES.md`, `docs/TESTE-FISICO-FASE-1.md`, `scripts/serial-bench.js`; não executar o bench nesta auditoria.

**Documentos candidatos:** roteiro existente, matriz de evidências, resultados e calibração. Código só se os resultados justificarem proposta aprovada.

**Sequência futura:** conferir placa/pinos/polaridades e isolamento; observar LEDs/saídas sem cargas; manipular sensores/boias um por vez; verificar boot/reconexão/perda de comunicação; somente após aprovação, bombas em recipiente pequeno com supervisão; por último maquete completa.

**Testes automatizados:** reexecutar protocolo, controle e emulação disponíveis antes de cada ensaio. Não substituem observação física.

**Aceitação:** evidências de todas as travas, ausência de partidas inesperadas, leitura/calibração documentadas, ACK e estado observados, atuação de segurança física disponível. Interromper e desenergizar diante de partida inesperada, fiação aquecida, vazamento, funcionamento a seco ou divergência entre saída e equipamento. A parada por software não substitui desconexão elétrica.

**Dependências/riscos:** placa disponível e confirmada; sensores, relés, bombas, fonte e corrente de partida verificados pelo responsável; cabos/aterramento/proteções adequados; calibração de solo e reservatório; eventual vazão medida para estimativas. Sem isso não declarar pronto para operação real.

## 6. Testes nesta auditoria e limites

`node --test --test-concurrency=1 test/protocol.test.js test/phase2.test.js`: **21 aprovados, zero falhas**, em 15,40 s. O teste serial usa uma classe `Port` falsa; testes de aplicação usam memória e simulação. Nenhuma porta real foi enumerada ou aberta.

Existem ainda testes C++ e scripts de compilação/emulação AVR (`firmware/tests`, `scripts/check-firmware.js`, `scripts/check-sketch.js`). Foram inspecionados, mas **não reexecutados nesta auditoria**. Aprovações históricas não foram tratadas como novos resultados.

Não foram validados: modelo/versão da placa física, firmware efetivamente instalado, drivers, integridade do cabo, abertura real de COM, efeito real de DTR, corrente, relés, polaridades, calibração, geometria, falhas elétricas ou resposta das bombas. Não há declaração de prontidão física.

Próximo passo proposto: aprovar ARD-1 apenas para estados/configuração/testes com portas falsas, incluindo decisão sobre o impedimento de partida local. Nenhuma integração física ou mudança de firmware deve começar automaticamente.
