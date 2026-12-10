# MON-HW-8 — Prontidão física e perfil de hardware

04/12/2026. **NÃO LIBERADO PARA GRAVAÇÃO OU ENSAIO FÍSICO.** Perfil TESTE compilável; perfil físico explicitamente bloqueado. Nenhum pino físico foi escolhido ou confirmado. Sem COM real, upload, cargas, alterações de conexão, commits ou INT-AUT-3.

## 1. Resultado objetivo

O sketch observador completo da MON-HW-7 existe e reutiliza o núcleo anterior. Seu caminho TEST foi validado em computador até o receptor MON-HW-5. Faltam identificação/conferência da montagem, aprovação de pinagem/EEPROM, contrato e proprietário USB de origem física, limites reais de tempo e calibração. A execução virtual não autoriza conexão ou gravação.

Foram revistos integralmente RELATORIO-MON-HW-6/7, monitoring-readonly.ino, README e CONTRATO-MON-HW-5; inspecionados configuração, boot, emissor, núcleo, receptor, composição/rota isoladas e serviço de apresentação. Documentos históricos descrevem o estado de sua entrega: a ausência de sketch registrada na MON-HW-6 foi resolvida na MON-HW-7, mas não a prontidão física.

## 2. Matriz de pinos e recursos

Fonte lógica: `firmware/sda/Config.h`, `sda.ino` e `firmware/monitoring-readonly/ObserverConfig.h`. A tabela não é instrução de ligação.

| Pinos/recurso | Previsto no v1 | Exigência/uso observador | Possível conflito | Confirmar na montagem |
| --- | --- | --- | --- | --- |
| D0/D1, USART/USB | Serial operacional a 9600 | UART somente TX, perfil TEST a 115200; RX desabilitado | Não há duas UARTs independentes; não compartilhar porta com DeviceService/monitor serial | Placa/ponte USB, proprietário único e efeitos de reset |
| D2/D3/D8/D9/D10 | Rio, Poço mín/máx, Caixa mín/máx | Reservados, não selecionáveis como TRIG/ECHO | Reutilização perderia associação das boias | Posição e fios das cinco boias |
| D7/D5/D4 | Relés B01/B02/B03 | Reservados; sem rotina de relé | Boot/estado elétrico não comprovados por ausência de comando | Isolamento das cargas por responsável técnico |
| D6 | Buzzer | Reservado | Não utilizar como sensor | Ocupação real |
| D11 | DHT11 esperado, PCINT0 | Reservado | Handler PCINT do observador não pode ser combinado indiscriminadamente com o DHT/v1 | Modelo/fiação do sensor e separação de imagens |
| A0 / D14 | Solo/ADC0 | Reservado | Não reutilizar nem inferir nível a partir do solo | Sensor e conexão reais |
| A2/A1 | TRIG/ECHO legado da Caixa | Dois dos quatro sinais continuam pendentes; TEST usa 16/15 para Caixa | Fiação antiga não comprova associação ao novo sensor | Confirmar sensor/destino/posição antes de aprovar |
| D12/D13 | Sem atribuição no sketch; D13 tem LED integrado no Uno | Candidatos lógicos permitidos pela validação, nenhum selecionado | Compartilhamento SPI/LED/bootloader; componentes externos desconhecidos | Ocupação física e adequação de captura |
| A3/A4/A5 | Sem atribuição no sketch | Candidatos lógicos, não disponíveis confirmados; TEST usa 17/18 para Poço | A4/A5 também são SDA/SCL, inclusive conectores duplicados | Ocupação real e ausência de barramento/dispositivo compartilhado |
| PCINT0/1/2 | V1 usa PCINT0 no DHT e PCINT1 no ECHO | Observador define os três handlers para capturar os seus dois ECHOs | Colisão de vetores se juntar sketches/bibliotecas; latência | Recursos do build e sinais reais aprovados |
| Timer0 / micros | Base de tempo do core | Mantida; micros estendido por software | Reconfigurar timer alteraria aquisição; pausas longas sem testemunha | Continuidade, jitter e reset reais |
| EEPROM 0–31 | Uso físico anterior desconhecido | Reserva observadora proposta de dois registros de boot | Pode conflitar com dados de outro firmware; não é journal AUT-2 | Inventário, autorização e política de recuperação |

O observador exige **quatro sinais distintos**, mais dispositivo/sensores identificados. Todos os valores físicos permanecem pendentes. O perfil TEST usa A3/A4 e A2/A1 apenas em GPIO virtual; não valida esses pinos na maquete. Nem comentário “livre” nem constexpr permitted() é prova de disponibilidade física.

Os programas são imagens distintas: gravar futuramente o observador substituirá a aplicação na placa. Durante essa imagem não há leitura operacional das cinco boias nem automação de bombas. Preservar o v1 no repositório não significa que ele execute simultaneamente no Uno. Por isso o ensaio requer cargas isoladas, sem depender das travas de software do programa que não estará rodando.

## 3. Três perfis distintos e bloqueio preparado

| Perfil | Estado atual |
| --- | --- |
| TESTE, `MON_TEST_PROFILE=1` | Compila e executa em emulação, IDs TEST, fonte TEST; provisionamento apenas da EEPROM virtual nos ensaios. Não autorizado para gravação. |
| Hardware real, `MON_HARDWARE_PROFILE` | **Bloqueado em compilação** pelo novo `HardwareProfile.pending.h`, mesmo se algumas macros forem preenchidas. Nenhuma configuração física ou origem real habilitada. |
| Operacional v1, `firmware/sda` | Preservado, sem alteração; continua o programa de controle existente, NÃO VALIDADO fisicamente. |

O header pending lista, sem valores: MON_POCO_TRIG/ECHO, MON_CAIXA_TRIG/ECHO, MON_DEVICE_ID, MON_POCO_ID, MON_CAIXA_ID, reserva/provisionamento EEPROM e requisitos de origem/tempo físicos. MON_PROVISION_EMPTY_BOOT físico continua não autorizado. Calibração permanece no backend, não nesse header.

ObserverConfig agora recusa explicitamente qualquer compilação sem TEST=1, seleção física, mistura TEST+HARDWARE e TEST=0. Não basta informar números para obter um perfil físico. Essa barreira não impede alguém de gravar outro binário; a aprovação e inspeção continuam indispensáveis. Não há instrução nesta entrega para remover a barreira.

## 4. HC-SR04: compatibilidade e limitações

O núcleo é logicamente compatível com trigger/echo HC-SR04: pulso bruto em µs, cálculo nominal em mm, canais independentes, mediana de três amostras, faixa e estabilidade. Os módulos disponíveis foram identificados visualmente; fabricante/revisão, requisitos elétricos/ambientais e comportamento real continuam desconhecidos.

A [ficha de referência ElecFreaks HC-SR04](https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf) informa faixa nominal de 2–400 cm e recomenda ciclo superior a 60 ms. Não é confirmação das variantes presentes nem promessa de precisão sobre água. Se a superfície em cheio estiver na zona não mensurável, o recipiente/montagem pode ser incompatível; não aplicar clamp para 100% ou inventar margem.

O observador usa timeout de 30 ms, intervalo mínimo total de 100 ms entre partidas e pelo menos 70 ms de silêncio após janela. Leituras são alternadas; isso reduz sobreposição intencional, mas não comprova ausência de interferência acústica. Paredes, inclinação, ondulação, obstáculos e condições ambientais precisam avaliação supervisionada. A dispersão de 10 mm é parâmetro experimental do filtro, não tolerância física aprovada.

NO_READING/WARMING/TIMEOUT/OUT_OF_RANGE/UNSTABLE/STALE/EDGE_ORDER/CLOCK_UNCERTAIN não geram nível válido. Timeout não comprova, sozinho, sensor eletricamente desconectado. Overflow/ordem de eco inadequada resultam em indisponibilidade; não inventar causa ou valor plausível.

## 5. Memória, temporização e reinícios

Referência do artefato TEST da MON-HW-7: 15598 bytes de flash, 1028 bytes de RAM estática, saldo de 1020 bytes; stack máxima observada 548 bytes e margem observada 471 bytes. Esses números são do teste executado em AVR emulado, não prova de pior caso, bootloader ou hardware. O resultado da repetição atual está registrado no fechamento.

TX possui 512 bytes. A fila de eco tem oito posições, sete utilizáveis pela convenção head/tail. Há batch local, estado SHA-256, formatos numéricos e chamadas de biblioteca na pilha. O buffer TX é reutilizado no hash para evitar o pico que causou corrupção na primeira versão MON-HW-7. Não há heap/String, mas isso não elimina risco de stack. IDs/mapa/core/flags alterados exigem novo orçamento.

Aquisição é por estados; SHA/formatação têm custo limitado e são executados entre janelas, sem simultaneidade de aquisição. A EEPROM tem esperas limitadas no boot, não uma inicialização totalmente não bloqueante. TX é escoado sem flush bloqueante; se atrasar, novas aquisições aguardam, podendo vencer dados. Não aumentar timeout para esconder esse vencimento.

Reavaliar antes do hardware: tempestade de bordas/FIFO cheio; ECHO preso; latência ISR/USB/serialização; identificadores no maior comprimento; falhas/cortes de EEPROM; reset por USB; pausas e wrap de micros; deriva de clocks independentes e saturação de sequência. A amostra não ganha frescor só porque chegou ao computador. Uma pausa de volta completa do contador não tem prova externa de continuidade.

No observador, o watchdog herdado é desarmado; o v1 permanece inalterado. Falha que paralise emissão deve virar vencimento no receptor, nunca estado normal presumido. Reset invalida filtros e exige época/sessão nova. Os registros observadores não oferecem antirollback absoluto se as duas cópias antigas forem restauradas juntas.

A [documentação oficial do Uno](https://store.arduino.cc/products/arduino-uno-rev3) descreve reset associado a DTR. Abrir uma porta USB pode ter efeitos e precisa revisão da placa/ponte/driver reais. Nenhuma porta foi aberta; não foram sugeridas alterações para desabilitar reset.

## 6. Caminho para exibir nível real

O fluxo desejado permanece Arduino → recepção observadora dedicada → validação → calibração MON-HW-1 → Water Experience, sem ligação com comandos v1. Está exercitado apenas com fonte TEST e âncora de tempo confiável de fixture.

Compatibilidade de bytes das amostras schema 2 foi demonstrada em computador. O anúncio HYDRA_MON_INFO não tem checksum próprio e não comprova identidade; o receptor de amostras o rejeita como leitura. SHA-256 das amostras detecta corrupção, não autentica dispositivo. O proprietário físico ainda precisa distinguir anúncio/amostra, conferir build/identidade/sessão, manter idade confiável e garantir proprietário único da porta, sem heartbeat ou comandos operacionais.

ObserverBackend só aceita VIRTUAL_RX_ONLY; receptor e preview só admitem TEST. A nova rota não está montada em server.js. Não trocar apenas TEST por HARDWARE, não remover guards nem reutilizar DeviceService para “leitura passiva”. Isso ainda exige implementação/autorização posterior na composição existente, não nova arquitetura.

Rio deve permanecer 50% SIMULADO/ilustrativo. Poço/Caixa só terão apresentação física após validação da origem/tempo e calibração. Distâncias brutas usadas no ensaio devem estar claramente marcadas como não calibradas, sem representar nível real; porcentagem exige referências válidas e litros exige também capacidade/geometria. Fonte e revisão da calibração precisam acompanhar o cálculo; mudar associação/calibração deve invalidar ou recalcular explicitamente. %/L por reservatório continua preferência visual independente. Nenhum desses dados confirma bombas físicas ou substitui boias/SOIL_WET.

## 7. Dados a fornecer e inspeção técnica

**Você pode informar a partir de registros existentes, sem alterar/energizar a montagem:**

- [ ] Revisão/modelo da placa e ponte USB, se identificáveis; registro do firmware atualmente presente, se houver.
- [ ] Marcações/fabricante/variante dos dois módulos e ficha correspondente; associação desejada Sensor 1=Poço, Sensor 2=Caixa.
- [ ] Registro/desenho/fotos já disponíveis das conexões atuais, marcando o que é desconhecido.
- [ ] Por reservatório: forma e dimensões internas, capacidade útil e origem da medida, posição/orientação do sensor, referências de vazio/cheio e obstáculos/tampa. Não improvisar medições com montagem energizada.

**Professor/responsável técnico deve conferir e registrar:**

- [ ] Pinos efetivamente ocupados, compartilhamentos e correspondência do mapa com a montagem.
- [ ] Variante, faixa útil e requisitos elétricos/ambientais dos sensores; viabilidade em recipientes rasos.
- [ ] Instalação/alimentação, isolamento de cargas e efeitos de boot/reset; não depender apenas do software.
- [ ] Plano de memória EEPROM, firmware de recuperação, compatibilidade USB e condições/tolerâncias do ensaio.
- [ ] Referências de calibração e curva altura-volume, se irregular, com evidência suficiente para os cálculos.

## 8. Portões antes de qualquer gravação

Todos continuam pendentes de evidência física/autorização; esta lista não autoriza executá-los:

1. Placa/sensores identificados, pinagem real conferida e quatro sinais aprovados pelo responsável.
2. Firmware observador revisado, sem comandos, perfil físico completo e build reproduzível/identificado, com novo orçamento. Não gravar o perfil TEST ou artefatos temporários.
3. Reserva/provisionamento/recuperação EEPROM e método de comprovação de época/idade aprovados.
4. Cargas de bombas e relés de potência isoladas, instalação/alimentação e reset revisados por responsável técnico; adulto responsável e professor/profissional presentes.
5. Compatibilidade de mensagens demonstrada com o perfil final, origem física reconhecida somente por proprietário autorizado; nenhum transmissor operacional compartilhando a COM.
6. Plano de recuperação do firmware original comprovado antes de sobrescrever a aplicação: identificar qual firmware está realmente na placa, preservar fonte/configuração/versões/artefato confiável e seus hashes. O v1 do repositório não prova ser o binário instalado. Sem cópia/reconstrução confiável, não gravar.
7. Plano de preservação da EEPROM/dados separado do programa; restaurar firmware não implica restaurar EEPROM, nem autoriza apagar política/journal para contornar falha. O retorno ao v1 pode restabelecer AUTO: recuperação também exige cargas isoladas e supervisão, sem comandos de restauração nesta etapa.
8. Critérios de interrupção combinados: identidade/build divergente, reset inesperado, perda de sessão, leitura impossível/instável, corrupção repetida, idade não comprovada, efeito operacional ou condição elétrica insegura. Interromper o ensaio e chamar o responsável; não testar acionamentos para “confirmar”.

Posteriormente, observar cada sensor separadamente e depois os dois, em referências conhecidas, com erros explícitos, sem dados inventados, sem retorno inesperado de leitura antiga. O protocolo/tolerância/duração do ensaio devem ser aprovados antes; não se fixou precisão física universal nesta auditoria.

## 9. Testes, arquivos e Git

Alterados somente ObserverConfig.h e README do observador, runner de compilação e sua expectativa de builds negativos. Criado HardwareProfile.pending.h e este relatório. O teste anterior de três compilações negativas permanece; foram acrescentados perfil físico, mistura de perfis e TEST=0, totalizando seis. Não houve mudança de aquisição, emissor, filtros, identidade ou valores operacionais.

Execução selecionada: **165 testes aprovados**, zero falhas/cancelados/ignorados, **39,95 s**. Inclui sketch completo/compilações negativas, backend/painel isolados, MON-HW-1–7, INT-AUT-1/2 e v1. São testes existentes com asserções adicionais, não 165 testes novos nem a suíte integral de 330. Não há validação física implícita.

```powershell
node --test --test-reporter=spec --test-concurrency=1 test/observer-sketch.test.js test/hc-sr04-monitor.test.js test/reservoir-observer.test.js test/observer-backend.test.js test/reservoir-monitoring.test.js test/int-aut1-contract.test.js test/int-aut2.test.js test/protocol.test.js
```

O runner compila/inspeciona/emula somente no computador e usa seus diretórios temporários próprios. A pasta bloqueada `%TEMP%/hydra-mon7-build` não foi acessada nem removida. Não há novos programas, portas físicas, upload, acionamentos ou uso de Ollama/MySQL real. Nenhum serviço em uso foi encerrado.

## 10. Próximo passo mínimo

**Reunir as identificações, o registro da fiação e as medidas, e obter a conferência do professor/responsável técnico.** Depois, aprovar uma revisão única do mapa/perfil, EEPROM, contrato/proprietário físico e plano de recuperação. Só então considerar nova autorização de gravação/validação supervisionada. Não há necessidade de outro modelo de sensores ou arquitetura paralela.

Até lá: perfil físico bloqueado, operação em SIMULAÇÃO, firmware físico NÃO VALIDADO, INT-AUT-3 pausada e suspensão global nova desativada. Aguardar aprovação.

## Fechamento da verificação

Repetição do runner completo: TEST compilado com **15598 bytes de flash, 1028 bytes de RAM estática, 548 bytes de stack máxima observada e 471 bytes de margem observada**, sem alteração das medidas MON-HW-7. Seis builds negativos foram recusados pelos motivos esperados; 27+10 amostras em duas execuções virtuais, boots 2/3, seis vetores SHA e oito verificações de boot passaram. physicalHardware=false. Essa repetição registra as métricas, não aumenta a contagem de testes distintos.

Estado final do Git: manifesto de **347 arquivos preexistentes**, dos quais **343 idênticos por SHA-256 e quatro alterados** exclusivamente nesta etapa: ObserverConfig.h, README.md do observador, scripts/check-observer-sketch.js e test/observer-sketch.test.js. **Dois novos**: HardwareProfile.pending.h e este relatório. Zero arquivos ausentes. Todas as modificações/não rastreados anteriores fora desse escopo foram preservados, inclusive firmware operacional v1, backend e frontend. Sem staging, commits, reset ou publicação.

node --check passou nos dois JavaScript tocados. git diff --check sem erros de whitespace, somente avisos preexistentes de finais de linha. Nenhuma tentativa de remover a pasta temporária bloqueada da MON-HW-7 foi realizada.
