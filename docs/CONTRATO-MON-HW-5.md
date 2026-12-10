# MON-HW-5 — Contrato observador e proposta de firmware

04/12/2026. Documento de preparação. O formato TEST abaixo foi implementado e exercitado em computador. A aquisição, o emissor C++ completo, o transporte USB e a origem física permanecem NÃO VALIDADOS e não foram ativados.

## 1. Prontidão e arquitetura

```text
Agora, em teste:
fonte virtual RX-only → ObserverBackend → receptor MON-HW-4 reutilizado
 → núcleo MON-HW-3 → calibração/cálculos MON-HW-1
 → GET isolado autenticado → apresentação existente da Water Experience em prévia TESTE

Futuramente, após aprovação:
dois HC-SR04 → captura observadora dedicada → emissão espontânea identificada
 → proprietário USB exclusivamente observador, com época/tempo verificados
 → normalização e receptor → DTO físico por reservatório → apresentação aprovada
```

Nenhuma seta leva a Control/PumpControl, DeviceLink, DeviceService, fila, ACK de atuação, scheduler ou relés. A primeira composição mantém a operação existente em SIMULAÇÃO. Leitura física futura não confirma estado físico das bombas, boias, AUTO/MANUAL ou solo.

O alvo do repositório é Uno/ATmega328P. O firmware operacional atual não serve como firmware observador: executa Control.step/applyRelays e possui parser de comandos e retorno AUTO por perda de heartbeat. Não reutilizar esse executável presumindo que ausência de comandos do computador impeça atuação.

## 2. Proposta de firmware observador — não implementado no sketch

Diretório futuro sugerido: `firmware/monitoring-readonly/`, separado de `firmware/sda/`. Não criado um sketch incompleto com pinos presumidos. Não há autorização de upload ou instrução de ligação nesta etapa.

Requisitos do futuro build:

1. Configuração própria com mapa dos quatro sinais TRIG/ECHO pendente até conferência física. Ausência de mapa revisado deve impedir build/ativação, sem atribuição automática.
2. Não incluir Control.h, parser de comandos, aplicação de saídas ou automação. Não configurar/controlar pinos de relés. Não aceitar mensagens de atuação ou executar comandos recebidos pela UART.
3. Revisão específica do comportamento elétrico de boot/reset com cargas isoladas: não tocar em relés no código não prova que uma montagem permaneça inativa.
4. Reutilizar o núcleo C++ MON-HW-3 para alternância/mediana/qualidade. Implementar a captura de bordas/TRIG e seu tempo sem espera bloqueante, com um sensor por janela. Não duplicar o filtro legado com limites provisórios da Caixa.
5. Publicar aquisição espontaneamente, por canal, incluindo timeout. TX limitado e sem espera indefinida; ausência de espaço deve gerar perda detectável, nunca retransmitir amostra velha como nova.
6. Anunciar build, identidade técnica, modo exclusivamente observador, canais e época antes das amostras. O anúncio é declarativo; validação da identidade pertence ao proprietário confiável. Não precisa enviar consultas/heartbeat operacional para receber.
7. Reinício invalida filtros e sequência. Época não pode ser uma constante reutilizada. Persistência/identidade observadora e detecção de boot requerem implementação/testes próprios; não usar o journal de suspensão INT-AUT como se já fosse EEPROM física validada.
8. Estender micros uint32 em um tempo de aquisição inteiro contínuo, observando wraps. Não confundir micros com millis, nem assumir continuidade após reset. Parar de anunciar validade em ambiguidade/esgotamento.

Não foi criado emissor C++/driver GPIO novo: a proposta é a opção autorizada pelo pedido. O núcleo C++ anterior continua compilável no harness, mas isso não comprova firmware observador integrado.

### Recursos e pinos auditados

Inventário de `firmware/sda/Config.h` e `sda.ino`, não diagrama de ligação:

| Uso existente | Pinos/recursos |
| --- | --- |
| Cinco boias | D2, D3, D8, D9, D10 |
| Três relés operacionais | D7, D5, D4 |
| Solo | A0 |
| Buzzer / DHT | D6 / D11 |
| Ultrassônico legado | A2 TRIG, A1 ECHO |
| UART | D0/D1 |
| Comentados como livres | D12/D13 — não confirmados na montagem |
| Interrupções | PCINT0/DHT, PCINT1/ECHO legado |
| Outros | ADC, micros/millis, watchdog, buffers seriais |

Não se decidiu usar D12/D13 para o segundo sensor. Duplicar uma ISR PCINT existente gera conflito; a estratégia de captura precisa revisão. A variante observadora não pode operar ao mesmo tempo que o sketch de controle na mesma CPU, nem dois processos podem ser proprietários da mesma porta.

O Uno R3 possui 2 kB de SRAM segundo a [documentação oficial](https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf). O tamanho do objeto do núcleo medido na MON-HW-3 não inclui buffers, stack, captura, checksum ou core Arduino. Orçamento integrado de flash/SRAM/latência continua pendente.

### Abertura USB pode produzir reset

A documentação do [Uno Rev3](https://store.arduino.cc/products/arduino-uno-rev3) descreve reset automático associado a DTR. Portanto, abrir/fechar uma porta não é uma operação fisicamente neutra garantida. A etapa futura precisa verificar a placa/ponte USB/driver reais, bootloader, sinais de controle e firmware presente, com supervisão e cargas isoladas. Não desabilitar ou modificar o circuito de reset nesta preparação.

## 3. Formato observador testado

Namespace `HYDRA_MON_TEST`, source `TEST`; ambos obrigatórios. Não é o protocolo operacional v1 nem o contrato AUT-2. HARDWARE e namespaces físicos são recusados. O número de versão é local ao contrato observador.

MON-HW-4/schema 1 permanece aceito para regressão e mantém seu atraso de subida sintético de 100 µs. MON-HW-5/schema 2 acrescenta `riseDelayUs`, pois a captura futura não pode presumir que o ECHO sempre suba após 100 µs.

Cada frame é uma linha JSON ASCII com LF; ordem das propriedades JSON é indiferente, conjunto de campos é fechado:

| Campo | Regra do schema 2 |
| --- | --- |
| namespace / version / source | HYDRA_MON_TEST / 2 / TEST |
| deviceId / session / sensorId | Identificadores ASCII alfanuméricos, `_` ou `-`, de 1 a 16 caracteres; correspondência com o canal configurado |
| boot | Inteiro uint32 positivo, sem wrap |
| sequence | Inteiro uint32 crescente na sessão, sem wrap; duplicatas não renovam comunicação |
| channel | 0 Poço; 1 Caixa; slots lógicos, não pinos |
| startedUs | Início da janela de aquisição em microssegundos estendidos; inteiro seguro não negativo até 2^53−1, sem restabelecer o contador no meio da sessão |
| riseDelayUs | Atraso observado entre início da janela e borda de subida; inteiro >=10 µs, ou null quando pulseUs=null |
| pulseUs | Largura do ECHO em microssegundos, ou null para timeout sem pulso completo |
| checksum | SHA-256 hexadecimal minúsculo de 64 caracteres, calculado como abaixo |

Quando há pulso, `riseDelayUs + pulseUs < 30000`. Sem pulso completo, a janela termina aos 30000 µs. O filtro rejeita pulso fora da faixa independentemente do envelope válido. O próximo canal só inicia após o intervalo de silêncio da MON-HW-3; não se preenche uma falha com distância plausível.

Material exato do checksum: UTF-8 de JSON.stringify do array ordenado

```text
[namespace,version,source,deviceId,session,boot,sequence,sensorId,channel,startedUs,pulseUs,riseDelayUs]
```

Não incluir checksum no material. O encoder `encodeFixture()` produz linhas reproduzíveis nos testes. SHA-256 aqui detecta alteração; não autentica um dispositivo que possa recalcular o hash. Não há chave, atestado de build ou identidade física confiável fornecida por esse checksum.

O parser Node aceita linha até 2048 bytes e fragmento de texto até 8192 bytes, com descarte limitado após overflow. Esses limites de recepção não são buffers aprovados para o Uno. O perfil futuro de emissão deve limitar os frames a 512 bytes com IDs curtos, sem String dinâmica e com orçamento medido. Os testes verificam um frame extremo desse perfil dentro de 512 bytes; não medem C++ integrado.

### Tráfego e implementação futura

O formato detalhado por aquisição não deve ser colocado automaticamente no baud operacional 9600. Com 512 bytes por frame e dez aquisições por segundo, são até 5120 bytes/s de payload, além do enquadramento UART. Um perfil dedicado de 115200/8N1 é candidato, não foi configurado em porta alguma. O firmware futuro deve medir tempo de serialização, checksum e ocupação real; se incompatíveis com o Uno, fechar um formato compacto com fixtures Node/C++ antes de conectar. Não trocar silenciosamente o checksum no fio.

Candidato de cadência: no máximo dez janelas totais por segundo, alternadas, mantendo também o silêncio mínimo após término. Timeout ou atraso não autoriza sobrepor sensores. A cadência, filtros e validade devem ser avaliados juntos; três amostras por canal precisam caber na janela de frescor. Interferência acústica real pode produzir valores plausíveis e continua pendente de ensaio.

### O que ainda falta para esse contrato se tornar físico

O schema 2 implementado continua TEST. Anúncio físico, build, namespace/proveniência, persistência de boot, captura efetiva, encoder C++, decodificação de bytes e correlação dos relógios reais não foram implementados. Não basta substituir source por HARDWARE: o receptor recusa essa alteração.

O proprietário virtual chama `connect()` com âncora exata. No hardware, chegada de HELLO não prova idade de aquisição: filas USB, deriva e latência precisam limites verificados. Sem uma âncora confiável ou limite conservador comprovável de idade, mostrar indisponibilidade. É uma pendência bloqueadora de validação física, não licença para aceitar timestamp de chegada como medição nova.

## 4. Backend e apresentação preparados

`ObserverBackend` não conecta ao construir. `attachVirtual()` exige explicitamente interface fechada `{kind:'VIRTUAL_RX_ONLY', subscribe}`. Não aceita open/write nem importa serial. A assinatura fornece somente eventos connect/data/disconnect/error; um callback de geração anterior é ignorado após detach/reconexão. Entrada e âncora são internas ao harness, não rotas HTTP.

`observerPreviewRoutes()` exige middleware de autenticação e req.user master/cliente, disponibiliza somente GET e no-store. Não possui ingestão, calibração, seleção de fonte/COM ou comandos. Não está montada em server.js. O teste usa as sessões existentes via /api/me, inclusive logout e permissão de CLIENTE, sem criar autenticação de produção alternativa.

`HydraReservoirUI.attach({observerPreview})` permite injeção explícita por função no harness. O caminho normal não recebe essa opção e mantém a fonte simulada anterior. Não existe seleção por query, body ou .env. A prévia aceita somente mode/source TEST e physical=false, rotula TESTE e recusa fonte física. Configuração técnica fica sem gravação nessa composição isolada.

São reutilizados os mesmos nós da Water Experience, seletores %/L, preferências `hydra.reservoir.units.<conta>` e sincronização do Digital Twin. Nível desenhado usa percent, não litros. Distância válida pode aparecer mesmo sem calibração; %/L continuam ausentes quando faltam parâmetros. Rio segue 50% SIMULADO. Boias, bombas e sua conexão continuam pertencendo ao estado operacional separado.

O DTO inclui idade monotônica por amostra. O navegador acrescenta conservadoramente o tempo desde o início do pedido, incluindo atraso de entrega, para não renovar uma amostra antiga. Ticks remotos não viram horário civil. Consulta de snapshot usa cópia do núcleo; não avança a aquisição persistente nem rejeita uma mensagem ainda válida apenas porque uma tela consultou antes.

## 5. Checklist de calibração e validade

Preencher sem estimativas improvisadas:

| Informação | Poço | Caixa |
| --- | --- | --- |
| Fabricante/variante e ficha original do sensor | Pendente | Pendente |
| Identificação inequívoca do sensor | Pendente | Pendente |
| Geometria e dimensões internas com unidade | Pendente | Pendente |
| Capacidade útil em litros e origem da medida | Pendente | Pendente |
| Posição/orientação e referência da distância | Pendente | Pendente |
| Distância até superfície no vazio | Pendente | Pendente |
| Distância até superfície no cheio | Pendente | Pendente |
| Altura útil coerente com vazio−cheio | Pendente | Pendente |
| Faixa útil/zona mínima da variante real | Pendente | Pendente |
| Obstáculos/tampa e possível interferência | Pendente | Pendente |
| Curva altura-volume se recipiente irregular | Pendente | Pendente |
| Posições das boias, sem convertê-las em sensores percentuais | Pendente | Pendente |

Se o cheio ficar fora da zona mínima confirmada, registrar incompatibilidade. Não aplicar clamp para 100%, inventar margem ou criar medidas para permitir calibração. A fonte HC-SR04 referida na MON-HW-3 é apenas referência nominal, não identificação exata de cada módulo.

Leitura realmente válida exige cumulativamente: variante/build e canal corretos; captura de pulso válida; prazo/qualidade/filtro aprovados; integridade e sessão/seq coerentes; origem física verificada pelo proprietário autorizado; tempo de aquisição recente demonstrável; ausência de conflito de transporte; calibração física válida para %; capacidade/geometria suficiente para L. Distância válida, percentual estimado e litros estimados são critérios diferentes. Nenhum deles autoriza atuação ou substitui as cinco boias/SOIL_WET.

## 6. Próxima etapa, sem execução automática

1. Receber identificação/medidas e fechar mapa com responsável técnico. Confirmar viabilidade em reservatórios rasos.
2. Autorizar build observador separado, encoder/captura e anúncio, com testes C++/Node de bytes, SRAM/stack/latência e falhas. Resolver época e idade real antes de promover origem física.
3. Aprovar adaptador USB dedicado opt-in e revisão de reset/boot. Não aproveitar a abertura automática do transporte v1.
4. Somente com autorização física específica, adulto responsável e profissional qualificado, realizar ensaio de leitura supervisionado inicialmente sem bombas energizadas. Observar um sensor, depois ambos, perda/reset e comparação de referências. Não há procedimento elétrico ou comando de upload neste documento.
5. Após evidências, autorizar montagem do GET no backend existente e ativação da apresentação física por reservatório. Manter Rio ilustrativo e operação virtual claramente separados, sem fallback silencioso. Nova autorização seria necessária para qualquer integração operacional.

Não iniciar INT-AUT-3, não habilitar AUT-2 e não declarar aquisição física concluída.
