# Preparação operacional Arduino — 09/12/2026

**Software preparado/testado com serial virtual. Sem COM física, upload, cargas, .env real ou commits. Perfil físico continua bloqueado.** Os 502 testes anteriores são referência histórica; não foram repetidos integralmente.

## Mudanças

- Reutilizado o único sketch `firmware/sda/sda.ino`: comandos/ACK, sensores e telemetria no mesmo loop. Não usar o sketch observador para controlar bombas.
- Preparado perfil de duas saídas físicas: B02/B03; B01 não configura o relé nem admite pedido/partida nesse perfil. Na simulação continuam três bombas. Rio segue 50% ilustrativos; B01 é explicitamente lógica/SIMULADA no painel e sua rota física é recusada sem bytes de comando.
- Seleção física exige `SIMULATE=false`, COM explícita, perfil privado tecnicamente aprovado e observador separado desativado. Sem isso, nenhum transporte operacional real é criado. Não há fallback para SimulatedBoard.
- Antes de comandos/heartbeat, backend exige anúncio `manualSafe:true` e perfil `UNO_2P_REVIEWED`. Porta usa lock do SO; callbacks de dados/erro da conexão antiga não contaminam a nova. Falha/reinício mantém estado desconhecido até dados/ACK e reconciliação MANUAL.
- Acrescentada distância bruta `caixa_mm` à telemetria v1, com checksum/envelope/comandos preservados. Distância ausente/vencida fica null. O percentual legado continua somente nas proteções internas, sem ser apresentado como calibração física verificada.
- Backend aplica a calibração existente à distância, exigindo hash da configuração revisada no perfil físico. API, Socket.io, histórico e Assistente recebem Caixa calibrada ou null. Water Experience usa o mesmo cálculo e preserva %/L; revisão alterada invalida a estimativa. Não foram alteradas regras de bombas, pinagem, banco, autenticação ou RAG.

**Sensores efetivamente suportados pelo operacional:** solo A0, DHT11 D11, cinco boias e ultrassônico legado da Caixa em A2/A1. **O segundo HC-SR04 do Poço NÃO está integrado ao operacional.** Sem pinagem/captura aprovadas, Poço permanece Sem dados; as boias não viram porcentagens. Os módulos de dois sensores do observador não foram fingidos como se executassem simultaneamente neste Uno. Integrar também a distância do Poço ainda requer alteração específica de aquisição após aprovação de pinos/recursos.

## Firmware e compilação

Destino futuro: `firmware/sda/sda.ino`, com **HYDRA_PHYSICAL_PROFILE=1** e revisão técnica de `PhysicalProfile.pending.h`. Hoje esse header contém erro de compilação obrigatório: não foi desbloqueado. O build operacional padrão de três saídas e o build **HYDRA_TWO_PUMP_TEST** são artefatos de teste, não artefatos autorizados para gravação.

Compilação/emulação do sketch operacional: **14.784 bytes flash (45%), 1.164 bytes RAM estática (56%), 884 bytes restantes para locais/pilha/heap**. Não é prova de pior caso de pilha física. Runner completo: 17 s de AVR/ADC/GPIO/UART virtuais, 16 telemetrias, quatro ACKs; distância transmitida e limpeza no timeout verificadas. Perfil de teste duas bombas também passou, inclusive D7 sem configuração de saída. Núcleo C++ específico: 15 verificações, dois cenários, sem falhas.

Compilação com `HYDRA_PHYSICAL_PROFILE=1` foi testada e **recusada pelo bloqueio técnico esperado**. Não houve upload. A futura revisão física precisa recompilar o perfil aprovado; não substituir isso por gravar o perfil de teste.

## Testes

Regressão selecionada de 108 testes: 107 passaram e um teste antigo esperava erro de desconexão para B01. Como B01 agora é deliberadamente não operacional no perfil físico, esse cenário foi direcionado à B02, preservando a expectativa 503 para bomba física desconectada. A recusa 409 de B01 é testada separadamente.

Reexecução de Fase 2 + quatro testes novos de integração: **14/14 aprovados**, zero falhas, 23,14 s. Inclui transporte SerialTransport com porta falsa, comandos B02/B03, ACK/telemetria simultâneos, fontes, calibração, UI atual em JSDOM, conversão 50%=3 L em fixture, desconexão e ausência de envio B01. Os bytes HARDWARE nesse teste são fixtures, nunca evidência de hardware real.

Após o ajuste final dos rótulos/controles, integração e Water Experience foram reexecutados: **23/23 aprovados**, zero falhas, 10,05 s. Demais regressões selecionadas incluem MANUAL, SOIL_WET, fila, permissões/CSRF/sockets, monitor observador e histórico. Não somar repetições como testes distintos. Não houve nova inspeção visual no navegador; foram preservados o layout e os controles existentes, com testes DOM direcionados. `node --check` e `git diff --check` passaram (somente avisos de finais de linha).

## Configuração futura — somente após aprovação técnica

Modelo não aprovado: `docs/operational-hardware.example.json`. O mapa nele é o mapa já existente no código, **não uma confirmação da montagem**. Manter `approved=false` enquanto professor/responsável não conferir placa, conexões, sensores, relés, alimentação, boias, polaridades e calibração. O perfil privado fica fora de /public, normalmente `.data/operational-hardware.json`.

Após essa revisão e autorização separada, a configuração da execução física será:

```ini
SIMULATE=false
SERIAL_PORT=COM_PORTA_CONFERIDA
RESERVOIR_MONITOR_MODE=off
OPERATIONAL_HARDWARE_PROFILE=.data/operational-hardware.json
```

Substituir o exemplo de porta por `COM` seguido do número efetivamente conferido. Não usar `auto`. O processo abre/reconecta somente essa porta quando iniciado com perfil aprovado. Essa inicialização física não está autorizada nesta entrega; abertura USB pode reiniciar a placa.

`reservoirConfigSha256` é o SHA-256 de `JSON.stringify(configuracao)` retornada pelo serviço existente de calibração (schema, revisão e reservoirs), após conferência técnica das medidas. Não é segredo. `approved` não preenche calibração. Mudanças de calibração exigem nova revisão/hash e reinício da execução para carregar o perfil atualizado.

As constantes internas de segurança da Caixa ainda usam a geometria provisória de Config.h (30/200 mm). Elas precisam ser conferidas com medidas reais e coerência das boias antes de qualquer gravação; o hash da calibração de apresentação não muda essas constantes. A Caixa de 10 cm exige avaliação da zona mínima/posição. Não copiar os valores fictícios dos testes. Não há configuração física final pronta enquanto essas conferências faltarem.

## Inicialização e pendências

Para continuar agora **sem hardware**: manter SIMULATE=true e seguir `docs/MODO-MANUAL-TCC.md`, executando `npm start` e abrindo o login local. O .env atual não foi editado e o servidor do usuário não foi reiniciado.

Futuramente, com perfil/build/montagem aprovados, o responsável autoriza a gravação supervisionada do operacional e a configuração acima; então `npm start`, login MASTER, conferir identificação Arduino/MANUAL/saídas OFF, telemetria e somente depois ensaios explicitamente autorizados. Não executar operacional e observador na mesma COM nem tentar dois sketches simultâneos no Uno.

Faltam validar fisicamente: identificação do build, reset USB/boot, polaridades/isolamento, fontes/correntes, boias e sensores, calibração real, ACK/telemetria durante atuação, falhas/desconexão, estabilidade hidráulica e recuperação. O v1 continua sem a proteção completa de épocas/bytes antigos planejada em INT-AUT; não foi declarada a integração AUT-2/INT-AUT-3 nem persistência física avançada. MANUAL permanece conservador por padrão após reset, sem restaurar AUTO/ON. Nenhuma garantia elétrica decorre destes testes.

## Arquivos e Git

Novos: `src/services/operational-hardware.js`, `firmware/sda/PhysicalProfile.pending.h`, `docs/operational-hardware.example.json`, `firmware/tests/two_physical_tests.cpp`, `test/physical-integration.test.js` e este relatório.

Modificados neste escopo: `.env.example`, `src/config.js`, `src/device-link.js`, `src/protocol.js`, `src/serial-transport.js`, `src/services/device-service.js`, `src/services/reservoir-monitoring.js`, `server.js`, `firmware/sda/Config.h`, `Control.h`, `sda.ino`, `scripts/check-sketch.js`, `public/maquete.js`, `public/reservoir-monitoring.js`, `test/phase2.test.js` e `test/observer-runtime.test.js`. Neste último, hashes do arquivo de preservação continuam obrigatórios; Config.h atual agora pode divergir por esta revisão autorizada, além de Control.h/sda.ino. O arquivo preservado não foi alterado.

Sem staging, commit, push, reset, alteração do .env real ou exclusão de trabalho anterior. Histórico anterior de 502 testes preservado como referência, sem alegar repetição completa.
