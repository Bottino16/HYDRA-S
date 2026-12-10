# Observador Uno — MON-HW-7

Sketch separado de `firmware/sda`. **Não gravar: pinagem e montagem físicas pendentes; firmware NÃO VALIDADO fisicamente.**

Reproduzir compilação e ensaios somente em computador, na raiz do projeto:

```powershell
node --test --test-reporter=spec test/observer-sketch.test.js
```

O runner usa o Arduino CLI/core AVR já instalados, compila para `arduino:avr:uno` em pasta temporária, executa AVR/EEPROM/UART/GPIO virtuais e remove os artefatos. Não enumera/abre portas, não instala ferramentas e não faz upload. Reutiliza o header `firmware/tests/support/HcSr04Monitor.h`; não distribuir esta pasta sem esse núcleo.

## Configuração

Sem `MON_TEST_PROFILE`, a compilação exige os quatro sinais e três IDs definidos explicitamente. Não existe pinagem física padrão. `ObserverConfig.h` recusa colisões, pinos reservados do v1, IDs duplicados/inválidos e alvo diferente de ATmega328P/16 MHz.

MON-HW-8: além dos campos obrigatórios, a compilação fora de `MON_TEST_PROFILE=1` está agora **explicitamente bloqueada**. Selecionar `MON_HARDWARE_PROFILE` inclui `HardwareProfile.pending.h`, que interrompe a compilação mesmo se algumas macros forem preenchidas. TEST+HARDWARE e TEST=0 também são recusados. O arquivo pending registra os campos faltantes, sem escolher pinos ou provisionar EEPROM. Nenhum perfil incompleto está pronto para gravação; retirar a barreira exige revisão e autorização futuras, não uma instrução desta entrega.

**Somente na emulação**, o perfil TEST usa Poço TRIG=17/ECHO=18 e Caixa TRIG=16/ECHO=15. Isso não aprova A3/A4 nem outra conexão na maquete. D0/D1, D2–D11 e A0 estão reservados; nenhum relé é configurado pelo observador. Os quatro sinais devem ser distintos. Recursos/ISR da montagem ainda precisam revisão.

O perfil TEST identifica dispositivo/sensores como MON_TEST/P_TEST/C_TEST e permite provisionamento inicial de EEPROM **virtual** apagada. Não utilizar esse artefato na placa. Fora do perfil TEST, provisionamento fica desabilitado; sem journal válido o sketch não inicia aquisição nem transmissão. As macros de identificação não são prova de autenticidade.

## Fluxo e contrato

Atualização de integração em 07/12/2026: anúncio INFO v2 com emittedUs e checksum, namespaces TEST/HARDWARE separados e receptor dedicado preparado no backend. Perfil físico continua bloqueado. O guia atualizado e seus limites estão em `docs/INTEGRACAO-ARDUINO-MONITORAMENTO.md`; descrições abaixo de preparação anterior não significam aprovação de hardware. Nenhuma COM foi aberta nesta implementação.

- Aquisição TRIG por estado, ECHO por PCINT com fila limitada; dois canais alternados, timeout de 30 ms e silêncio mínimo da MON-HW-3. Uma janela por vez, no máximo dez partidas/s.
- Núcleo C++ existente valida faixa/mediana/ruído e calcula distância nominal em mm. Não calcula porcentagem/litros nem possui dimensões dos recipientes.
- UART somente TX, RX desabilitado após inicialização. Sem parser, ACK, modos, políticas, heartbeat operacional ou lógica de bombas.
- Anúncio `HYDRA_MON_INFO` v2 identifica build/boot/canais/emittedUs e inclui SHA-256; detecta corrupção, mas não autentica o dispositivo. O runtime o trata como identidade esperada, não como amostra/ACK. A idade física depende dos limites de transporte/deriva revisados, não da âncora perfeita do harness.
- Amostras `HYDRA_MON_TEST`/schema 2/source TEST são compatíveis com MON-HW-5, com `startedUs`, `pulseUs`, `riseDelayUs`, IDs, boot, sessão, seq e SHA-256. Pulsos inválidos permanecem inválidos; timeout publica os campos de eco nulos. O backend deriva qualidade/distância/%/L sem adicionar campos ao schema aprovado.
- Perfil TEST compila e transmite TEST. Perfil HARDWARE possui envelope preparado, mas continua impedido de compilar por HardwareProfile.pending.h. Nenhum campo sozinho torna a origem física confiável; pinagem, variante, USB, tempo e calibração exigem revisão e autorização futura.

## Época e limites

`BootEpoch.h` mantém dois registros observadores de 16 bytes nos endereços EEPROM 0–31. Essa reserva **precisa aprovação antes de qualquer uso físico**; não é alocação aprovada nem journal de política INT-AUT. Nenhuma EEPROM física foi tocada nesta entrega.

O contador avança antes de anunciar a sessão. Registros inválidos/iguais/incoerentes/esgotados ou readback divergente impedem início. Um corte que deixe uma cópia inválida exige recuperação supervisionada futura; não há reparo automático. Restaurar as duas cópias antigas coerentes pode repetir uma época: sem âncora independente não há antirollback absoluto. Não usar essa época como autorização operacional.

Não há String, malloc ou fila de retransmissão ilimitada. SHA-256 usa estado limitado e o próprio TX como material temporário. A serialização tem custo limitado medido em emulação e ocorre entre aquisições; não é uma tarefa de tempo real validada. Escrita de boot em EEPROM é uma etapa limitada da inicialização. A extensão de micros pressupõe observação contínua; pausas de voltas completas não têm prova externa de continuidade.

Ensaio futuro exige nova autorização, responsável adulto/profissional qualificado e revisão de isolamento das cargas, boot/reset USB, mapa, EEPROM, clocks e calibração. Ausência de comandos de relé não torna a montagem automaticamente segura. Não realizar testes com água/eletricidade nesta etapa.
