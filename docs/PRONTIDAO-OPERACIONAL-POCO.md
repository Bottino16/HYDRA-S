# Prontidão operacional e sensor do Poço — 09/12/2026

**Bloqueio confirmado:** não há TRIG/ECHO do Poço aprovados. A3/A4 pertencem exclusivamente ao perfil TEST do observador; não são autorização física. Não foi alterada a aquisição operacional nem escolhido pino. O segundo ultrassônico continua NÃO integrado ao sda.ino; não foi declarada prontidão completa dos dois sensores.

Revisados somente relatório anterior, configurações/sketch operacional, configuração/núcleo reutilizável do observador, perfil do backend e testes direcionados. Único arquivo novo desta entrega: este registro curto. Sem alteração de código operacional, pinagem, .env, portas, firmware gravado ou commits.

## Verificações realizadas agora

- `node --test --test-reporter=spec --test-concurrency=1 test/physical-integration.test.js test/manual-operation.test.js test/protocol.test.js`: **30 aprovados, zero falhas**, 14,04 s. Fluxo atual serial virtual → comandos B02/B03 → ACK/telemetria → API/DOM, proteções e MANUAL conservador preservados. Não comprova o Poço físico.
- `$env:FIRMWARE_TWO_PUMP_TEST='true'; node scripts/check-sketch.js`: compilação Uno aprovada; **14.784 bytes flash, 1.164 bytes RAM estática, 884 bytes disponíveis para locais/pilha/heap**. Emulação: 17 s, 16 telemetrias, quatro ACKs, 17 verificações, sem hardware. B01 não configura saída nesse perfil.
- Essa memória/temporização corresponde ao operacional ATUAL, com um ultrassônico. Não é medição do firmware futuro com dois canais, nem limite de pior caso da pilha/latência física. Nova integração exigirá recompilação e ensaio de aquisição intercalada/ACK sob carga; não se aprova interferência física por emulação.

## Dados e aprovações indispensáveis

1. **Poço:** pino TRIG e pino ECHO aprovados pelo responsável técnico, com registro das conexões atuais. Confirmar também se a Caixa mantém A2/TRIG e A1/ECHO. Não atribuir pinos apenas por parecerem livres: há DHT em PCINT0 e ECHO legado em PCINT1.
2. Conferência da placa Uno/ATmega328P, variante elétrica/ficha de cada HC-SR04, associação dos canais, alimentação e compatibilidade de sinais.
3. Revisão de cinco boias/polaridades e saídas B02/B03; B01/Rio permanecem ilustrativos e nunca substituem entradas físicas de proteção.
4. Por recipiente: orientação/posição, distâncias medidas de vazio/cheio, faixa válida, capacidade útil e geometria. As referências 25 L/6 L não são calibração. Avaliar especialmente zona mínima da Caixa de 10 cm.
5. Conferir geometria provisória usada nas proteções locais da Caixa (30/200 mm) contra a montagem e boias. Calibração do painel não corrige essas constantes automaticamente.
6. Depois da integração do Poço: mapa/build finais coerentes entre firmware e perfil privado, compilação/emulação aprovadas, revisão do professor e autorização separada de gravação/validação. Manter `PhysicalProfile.pending.h` e `approved=false` até lá.

## Sequência curta da próxima etapa

1. Fornecer o mapa aprovado acima; integrar aquisição do Poço reutilizando o núcleo existente, com canais intercalados, timeout/mediana e sem duplicar ISRs do DHT/Caixa. Completar campo de distância do Poço, validação/cálculo e apresentação; leituras ausentes continuam null. **Este trabalho ainda falta.**
2. Compilar e emular o firmware único com os dois canais e comandos, medindo memória/temporização antes de liberar qualquer artefato físico.
3. Responsável revisar montagem e isolamento das cargas; só após nova autorização identificar/preservar o programa instalado e gravar o build aprovado. Observador e operacional não executam juntos no Uno.
4. Configuração futura: `SIMULATE=false`, `SERIAL_PORT=COM<número conferido>`, `RESERVOIR_MONITOR_MODE=off`, `OPERATIONAL_HARDWARE_PROFILE=.data/operational-hardware.json`. Exige perfil privado aprovado e revisão/hash da calibração; não aplicar agora.
5. Sob supervisão, iniciar `npm start`, entrar no login local como MASTER e confirmar build, MANUAL/OFF, sensores independentes, erros explícitos, ACK e telemetria contínua inicialmente sem cargas de potência energizadas. Ensaios de atuação só com autorização própria. Falha não autoriza AUTO nem fallback simulado.

Enquanto isso, manter SIMULATE=true e usar o roteiro MODO-MANUAL-TCC.md. Os 502 testes anteriores permanecem referência histórica, não foram repetidos. Nenhum funcionamento físico foi validado.
