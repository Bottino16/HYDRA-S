# Integração observadora Arduino → Water Experience

07/12/2026. Implementação de software; **nenhuma porta física aberta, gravação ou atuação autorizada**. O firmware operacional continua NÃO VALIDADO fisicamente. INT-AUT-3 pausada; suspensão AUT-2 não ativada.

## Fluxo implementado

```text
Sketch observador separado (dois ultrassônicos, somente TX)
  → porta explicitamente solicitada pelo MASTER
  → ObserverSerial (recepção, lease exclusiva + lock do SO)
  → anúncio INFO v2 / identidade esperada / época crescente
  → ReservoirObserver existente (amostras v2, SHA-256, sequência, idade)
  → núcleo HC-SR04 existente (canais, mediana, ruído, timeout)
  → conversões e calibração MON-HW-1
  → GET /api/reservatorios autenticado, sem cache
  → Water Experience existente, preferências %/L independentes
```

Não há rota HTTP de ingestão de medições. O navegador não escolhe IDs, origem, endpoint, limites temporais ou calibração aprovada por parâmetros de conexão. O receptor não chama DeviceService, filas operacionais, heartbeat, comandos ou relés. As três bombas e cinco boias do painel continuam **SIMULADAS**, inclusive quando o monitoramento físico for selecionado. Distâncias não são entradas de autorização de bombas.

## Configuração preparada, mas não aplicada

O `.env` real não foi alterado. `.env.example` acrescenta somente:

```ini
RESERVOIR_MONITOR_MODE=off
OBSERVER_PROFILE_FILE=.data/observer-hardware.json
```

`off` preserva os níveis virtuais atuais. A futura seleção explícita `hardware` mantém `SIMULATE=true` para o controlador operacional: não usar `SIMULATE=false` para este ensaio, pois esse caminho v1 envia comandos/heartbeat. Mesmo com `hardware`, nenhuma COM abre ao iniciar. Seleção física sem perfil aprovado mostra ausência de dados, sem fallback silencioso.

O modelo privado é `docs/observer-hardware.example.json`: permanece **approved=false**, sem pinagem, identidades ou medidas inventadas. Não é um perfil físico pronto. Após revisão técnica e autorização futura, uma cópia privada poderá registrar:

- identidade da placa/build e associação de cada sensor;
- quatro sinais explicitamente aprovados, variante elétrica, isolamento das cargas e reserva EEPROM;
- limite conservador de atraso do transporte e deriva do relógio, efetivamente verificados;
- revisão da instalação/faixa mínima e hash SHA-256 da configuração completa de calibração, por reservatório.

O hash usado é `digest(monitor.get())`, exportado por `observer-runtime.js`; inclui schema/revisão e calibração validada pelo serviço. Não é senha. Não há botão web para aprovar instalação ou preencher esse perfil silenciosamente. Editar a calibração invalida a conexão/estimativas até revisão e reconexão; nenhuma medida armazenada é alterada pelo receptor.

## Conexão e estados

No cartão existente Configurações → Monitoramento dos Reservatórios, o MASTER tem campo COM explícito e ações Conectar/Desconectar. Sessão, autorização MASTER e CSRF são os existentes. CLIENTE consulta a apresentação e escolhe unidade, sem novos privilégios. O botão de conectar fica bloqueado se o modo/perfil não estiver pronto.

Estados: desconectado, conectando, aguardando identidade, aguardando amostras, conectado, comunicação perdida e falha. Uma identidade válida sozinha não produz nível: cada canal precisa formar sua mediana e passar pela calibração. Não existe reconexão automática. Abrir USB pode reiniciar o Uno; a confirmação explícita alerta sobre isso.

COM é normalizada, sem auto-detecção/aliases. Há lease privada por nome, criada exclusivamente, e `lock:true` no serialport. Lease residual de processo interrompido **não é apagada automaticamente**: requer verificar o proprietário com responsável técnico antes de eventual manutenção. Locks evitam concorrência cooperante; não garantem exclusão contra processos privilegiados ou arquivos alterados externamente. A aquisição/fechamento depende também do driver serial do Windows, ainda não exercitado com hardware.

## Identidade, versão, integridade e tempo

Amostras observadoras schema 2 preservam os campos MON-HW-5: canal, sensor, dispositivo, boot, sessão, sequência, início em microssegundos, largura do eco e atraso de subida. Namespace TEST é separado de `HYDRA_MON_HW`; dados TEST nunca recebem o rótulo físico.

O anúncio `HYDRA_MON_INFO` agora é versão 2, com `emittedUs` e checksum SHA-256 sobre um array canônico de campos. O backend valida versão/build/IDs/unidades antes de ancorar a sessão. Anúncios v1 não são aceitos como identidade no runtime. **Nada muda no protocolo operacional v1.** O identificador de build MON-HW-7 foi mantido; versão e checksum do anúncio distinguem o contrato atualizado.

Checksum detecta corrupção acidental; **não é autenticação criptográfica do Arduino**. A origem física depende da porta local explicitamente aprovada e do perfil técnico. Outro processo/dispositivo com acesso local pode falsificar bytes: não se promete resistência a um atacante que controla a máquina ou os dois lados.

O proprietário mantém o maior boot observado em memória; no caminho físico, reserva o boot em arquivo privado com criação temporária exclusiva, fsync e rename antes de aceitar a sessão. Boot repetido/antigo é rejeitado. Restaurar o arquivo e a EEPROM juntos para uma versão antiga não possui antirollback absoluto. Isso não é o journal AUT-2 nem autoriza retomada. Falhas de escrita preservam a indisponibilidade para revisão.

Idade remota não é `Date.now()` do Arduino. O anúncio ancora o relógio monotônico do host com **limite superior conservador** de atraso/deriva informado no perfil; o receptor aumenta a idade, sem rejuvenescê-la a cada pacote. Sem limites verificados, conexão física bloqueada. Essa hipótese precisa validação supervisionada: um canal passivo não prova por si só atraso arbitrário de um anúncio inicial. Longas sessões podem esgotar a margem por deriva, ficando indisponíveis e exigindo nova conexão/boot explícito. Não reancorar automaticamente para ocultar essa incerteza.

Sequências duplicadas, sessões antigas, dados futuros/vencidos, overflow e mensagens incompatíveis não renovam frescor. Perda de comunicação descarta leituras e fecha o transporte na próxima consulta; reset exige identidade/boot novos e medianas novas. Reconectar sem anúncio de boot novo mantém ausência de dados. O navegador soma conservadoramente o tempo desde o início da requisição HTTP à idade recebida, evitando renovar amostras atrasadas. Reconsulta observadora não depende de telemetria das bombas.

## Valores e calibração

- Rio: **50% SIMULADO**, ilustração fixa; não é prova de água disponível nem boia percentual.
- Poço: capacidade geométrica informada **25 L**, 25 × 40 × 25 cm; não aferida.
- Caixa: capacidade geométrica informada **6 L**, 10 × 30 × 20 cm; não aferida.
- Plantação permanece escala relativa do sensor de solo do controlador virtual.

Referências geométricas não preenchem distâncias vazio/cheio. Percentual exige associação, orientação e limites válidos; litros também exigem capacidade útil, altura e geometria. O caminho físico exige revisão de instalação/calibração, especialmente zona mínima, antes de apresentar nível/volume. Distância válida ainda pode ser mostrada como informação não calibrada, sem inventar porcentagem. Volume armazenado é sempre **ESTIMATIVA**, distinto de consumo.

Sensores têm filtros independentes. Falha, instabilidade, faixa inválida, calibração ausente, comunicação perdida ou leitura vencida produzem Sem dados. Zero válido continua zero. Última leitura válida é informação histórica rotulada, nunca substitui a atual. % e litros continuam preferências por conta/navegador e independentes entre reservatórios.

Para a Caixa de 10 cm, a faixa nominal do HC-SR04 não comprova viabilidade da instalação. A distância mínima, posição, paredes, superfície e faixa útil precisam ser conferidas na variante real. Se cheio entrar em zona inválida, manter indisponível; não forçar cálculo. Pode ser necessário rever posicionamento ou tecnologia com o professor.

## Sketch, pinagem e cópia preservada

`firmware/monitoring-readonly` mantém captura por interrupção, triggers alternados, timeout e mediana. Não tem parser RX nem rotina de bombas. A UART transmite somente observação; recepção desabilitada. O perfil TEST serve só à compilação/emulação.

`HardwareProfile.pending.h` mantém erro de compilação obrigatório. Não há pinos físicos escolhidos. O exemplo do perfil privado também mantém os quatro pinos nulos. A conferência precisa cruzar os sinais reais com o mapa v1: boias D2/D3/D8/D9/D10, relés D7/D5/D4, buzzer D6, DHT D11, solo A0, ultrassônico legado A2/A1, UART D0/D1. D12/D13/A3/A4/A5 não são automaticamente aprovados só por parecerem disponíveis.

Cópia identificada dos cinco arquivos atuais de `firmware/sda`: `firmware/archive/v1-source-2026-12-07`, com manifesto SHA-256 e HEAD. Inclui a alteração preexistente de Control.h, sem revertê-la. Essa cópia **não comprova qual binário está gravado na placa**, nem preserva automaticamente EEPROM/bootloader.

O Uno executa uma aplicação por vez. A futura gravação do sketch observador substituirá a aplicação operacional; não haverá dois sketches simultâneos. Enquanto ele estiver instalado, as boias/proteções v1 não estarão executando nessa placa. Por isso cargas de potência precisam permanecer isoladas e a recuperação do programa efetivamente instalado deve ser planejada pelo responsável antes de qualquer gravação. Esta entrega não autoriza gravação ou restauração.

## AUTO/MANUAL: diferença entre produto desejado e v1

A regra desejada permanece: intervenção MANUAL suspende a automação até retomada explícita do MASTER; heartbeat, reconexão e reinício não concedem AUTO. **Essa semântica não está ativada.** O v1 existente inicia em AUTO e possui retorno por perda de heartbeat em aproximadamente 10 segundos. Não apresentar esse comportamento antigo como suspensão persistente já integrada.

AUT-2A–E e INT-AUT-1/2 oferecem contratos/modelos isolados de política, prioridade, confirmação, coordenação, persistência conservadora e relógios. Ainda faltam negociação/capacidades no fio operacional, integração do coordenador com todas as origens/agendamentos, journal/âncora reais e recuperação, equivalência dos relógios em hardware, reconciliação de revisão/perfil e integração única da UI. São trabalho posterior autorizado separadamente. O canal observador não confirma ACK de bombas, não altera essas políticas e não inicia INT-AUT-3. SOIL_WET e todas as proteções atuais permanecem intactas.

## Próxima validação — somente após nova autorização

Checklist curto para professor/responsável técnico e adulto responsável:

1. Confirmar placa, ponte USB, variantes/fichas dos sensores e registro das conexões; aprovar pinagem, condições elétricas, isolamento das cargas e efeitos de reset.
2. Identificar/preservar o firmware realmente instalado e seus dados; aprovar perfil, reserva EEPROM e recuperação sem habilitar AUTO inadvertidamente.
3. Confirmar orientação, distâncias medidas de vazio/cheio, faixa mínima efetiva e capacidade útil de cada recipiente; avaliar especialmente a Caixa rasa. Nenhum número de teste deve ser copiado como medida.
4. Revisar e autorizar o build físico observador, limites de tempo e critérios/tolerâncias do ensaio. Só então considerar gravação/COM supervisionadas, sem cargas energizadas.
5. Registrar identidade/boot, tráfego somente recebido, canais independentes, erros explícitos, perda/reconexão e correspondência das estimativas com referências aprovadas. Interromper diante de efeito operacional, identidade divergente, instabilidade persistente ou condição elétrica insegura; chamar o responsável, sem contornar bloqueios.

Nenhum teste virtual comprova precisão sobre água, estabilidade física, ausência de interferência real ou desligamento elétrico. Parada por software não substitui isolamento elétrico supervisionado.
