# Adequação à montagem real — preparação de software

## Resultado

Dois ultrassônicos integrados ao sketch operacional único `firmware/sda/sda.ino`, com aquisição alternada não bloqueante, captura por interrupção e núcleo de mediana MON-HW reutilizado. O núcleo puro passou para `firmware/sda/src/HcSr04Monitor.h`; o caminho de testes anterior permanece como wrapper. O compilador Arduino consegue incluir o núcleo no sketch sem cópia manual para produção.

As distâncias opcionais `poco_mm` e `caixa_mm` seguem na telemetria operacional v1, junto de solo, DHT, estados e ACK. Backend valida separadamente cada distância. Falha de um canal não fornece valor substituto nem apaga o outro. Dados vencidos ficam indisponíveis.

Poço e Caixa utilizam suas próprias calibrações e a preferência existente de %/L. Referências geométricas continuam 25 L e 6 L; não foram usadas como calibração útil. Sem calibração suficiente e revisão técnica, nível e litros físicos permanecem indisponíveis. Não houve mudança de layout.

O candidato de perfil agora descreve três saídas físicas e duas boias, mas permanece deliberadamente bloqueado. O controlador ainda exige cinco condições independentes de segurança: não há definição aprovada para substituir essas condições por duas boias. No ensaio específico de montagem incompleta, todas permanecem desconhecidas e comandos ON são recusados. Não foi inventada a função das boias.

Atualização do usuário: a pinagem será informada posteriormente; o monitoramento da B01 será simulado e sua capacidade pretendida é maior. O Rio permanece ilustrativo em 50%, identificado como simulado. Nenhum valor de vazão/capacidade maior foi inventado. Monitoramento simulado não comprova água na origem de uma bomba física.

## Verificações executadas

- 77 testes de regressão aprovados: protocolo, MANUAL, HTTP/ACK, emergência, permissões, histórico, interface, calibração e preferências de unidades.
- 25 testes adicionais/de regressão aprovados: canais físicos independentes, perfil bloqueado, núcleo HC-SR04 e sketch observador. Incluem 156 vetores equivalentes AVR do núcleo; não são medições físicas.
- Três execuções do sketch operacional em AVR virtual, cada uma com 17 s, 16 quadros de telemetria e quatro ACK/NACK: legado; dois ultrassônicos com condições de segurança fictícias válidas; dois ultrassônicos com condições das boias desconhecidas.
- Aquisições dos dois sensores nunca dispararam juntas no ensaio; timeout da Caixa preservou a distância válida do Poço. DHT e telemetria continuaram presentes. Sem partida antes da retenção inicial, MANUAL preservado e comando corrompido recusado.
- Compilação Uno: legado 14.832 bytes flash/1.176 RAM estática; dual com fixture válida 19.480/1.320; dual com boias desconhecidas 19.266/1.278. No dual válido sobraram 728 bytes antes da pilha; menor SP observado 1.878, margem observada aproximada de 302 bytes entre dados e pilha. Não comprova o pior caso nem substitui ensaio físico prolongado.
- O antigo teste que proibia qualquer importação do núcleo no operacional foi atualizado somente para permitir o adaptador autorizado e o núcleo puro compartilhado. As verificações de pureza e isolamento dos demais módulos continuam.
- Uma expectativa inicial de teste foi corrigida: JSON converte Infinity em null, que representa ausência permitida; valores numéricos/string inválidos continuam rejeitados.

Comandos: `node --test --test-concurrency=1 test/protocol.test.js test/manual-operation.test.js test/physical-integration.test.js test/reservoir-monitoring.test.js test/reservoir-references.test.js test/water-experience.test.js`; `node --test --test-concurrency=1 test/real-layout.test.js test/hc-sr04-monitor.test.js test/observer-sketch.test.js`; `node scripts/check-sketch.js`. Variantes virtuais usam apenas variáveis do processo `FIRMWARE_DUAL_TEST=true` e `FIRMWARE_REAL_FLOATS_TEST=true`. Nunca gravar esses builds de teste.

## Arquivos desta entrega

- Firmware: `Config.h`, `sda.ino`, `OperationalUltrasonic.h`, `PhysicalProfile.pending.h`, `src/HcSr04Monitor.h`, wrapper `firmware/tests/support/HcSr04Monitor.h`.
- Backend: `src/protocol.js`, `src/device-link.js`, `src/services/device-service.js`, `operational-hardware.js`, `reservoir-monitoring.js`.
- Interface: `public/maquete.js`, `public/reservoir-monitoring.js` (origem/indisponibilidade, sem redesign).
- Verificação: `scripts/check-sketch.js`, `scripts/check-observer-sketch.js`, `test/hc-sr04-monitor.test.js`, `test/real-layout.test.js`.
- Perfil de exemplo: `docs/operational-hardware.example.json`; este relatório.

## Bloqueios e próxima ação

1. Receber depois os pinos reais, inclusive os dois ultrassônicos, as duas boias e as três saídas de relé. O mapa antigo no código não foi confirmado como montagem atual. Os pinos virtuais de teste não são proposta de ligação.
2. Confirmar função, posição, contato/polaridade das duas boias e como comprovar origem com água para B01, sem usar o Rio simulado. Definir tecnicamente as condições que faltam para origem/destino das três bombas, preservando proteções.
3. Medir distâncias vazio/cheio, faixa útil, orientação e capacidade útil de cada reservatório; confirmar instalação do HC-SR04 na Caixa rasa e calibração do solo. Os limites geométricos legados do firmware são provisórios e não liberam o perfil físico.
4. Só após aprovação implementar o mapa/política física correspondente, compilar o build exato e validar primeiro USB/telemetria sem cargas, depois saídas sob supervisão técnica. Testar parada, ACK, desconexão, reinício e ausência de religamento inesperado antes de energizar bombas. Parada por software não substitui corte elétrico.

O perfil `UNO_3P_2F_DUAL` não é aceito pelo backend e o build físico mantém `#error` de aprovação pendente. Marcar `approved=true` não remove esses bloqueios. O perfil legado de duas bombas permanece somente por compatibilidade/regressão, não representa a montagem atual.

Não houve COM física, upload, acionamento elétrico, alteração do `.env` real, staging ou commit. Arquivos e alterações anteriores preservados. **Funcionamento físico não validado; integração física ainda não liberada.**
