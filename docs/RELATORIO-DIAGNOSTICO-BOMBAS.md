# Diagnóstico integrado à Operação das Bombas

Data: 23/11/2026. Exclusivamente SIMULAÇÃO; firmware NÃO VALIDADO fisicamente.

## Auditoria e implementação

O protótipo Dashboard 2.0 possui apresentação independente e estados fictícios. Foi reaproveitada sua linguagem visual: superfície azul, borda ciano, título, destaque de condição e lista de informações. Nenhum cenário ou valor do protótipo foi integrado.

`digital-twin.js` já reúne os três cartões reais em `.dt-pump-deck`. O novo módulo informativo foi acrescentado depois do terceiro cartão nesse mesmo contêiner. A cena SVG, sua geometria e os controles existentes não foram reimplementados.

O diagnóstico acompanha a função de renderização já inscrita em `estado_sistema`, a consulta inicial `/api/estado` e a desconexão existentes. Não acrescenta requisições, listeners de comandos, temporizadores, botões ou acesso à IA.

### Evidências disponíveis

| Informação | Origem e interpretação |
| --- | --- |
| Conexão | `connected` do snapshot; o backend já aplica vencimento em `src/device-link.js`. Desconexão/dados vencidos produzem estado não confirmado. |
| Bombas | Três booleanos em `pumps`, somente com conexão válida. Estado desconhecido não vira desligado. Saída confirmada não comprova vazão. |
| Sensores | `solo`, `caixa`, `temperatura`, `umidade_ar`, cinco booleanos em `boias`; validação de tipo e faixa coerente com a apresentação atual. Zero numérico continua válido. |
| Boias contraditórias | Máxima ativa com mínima inativa nos pares de Poço e Caixa. Não presume causa elétrica ou física. |
| Modo | `modo`, somente AUTO ou MANUAL. |
| Alertas | Máscara inteira `alertas`, de 0 a 511; mesmos nomes já exibidos na faixa crítica. A máscara é global, sem atribuir uma causa individual às bombas. |
| Simulação | Identificada por `simulate` no snapshot. As leituras da prévia são exclusivamente virtuais. |

Com conexão e todos os campos necessários válidos, máscara zero exibe **“Sem alertas reportados”**, acompanhada da ressalva sobre ausência de comprovação física. Campos incompletos nunca produzem confirmação geral positiva. A falta de percentuais de Rio/Poço não é interpretada como falha das boias: boias não são sensores percentuais.

Não foi criado diagnóstico “solo acima do limite”: o snapshot utilizado não fornece evidência suficiente do limiar efetivamente aplicado a cada comando. Os motivos individuais continuam nos retornos já existentes dos controles. A faixa crítica foi preservada integralmente.

## Arquivos

- `public/maquete.js`: construção e atualização informativa do módulo.
- `public/pump-diagnosis.css`: apresentação e grade exclusiva da operação.
- `public/arthur.html`: inclusão da folha de estilos.
- `test/water-experience.test.js`: quatro testes adicionais e ajuste de uma expectativa estrutural.
- Este relatório e capturas em `docs/capturas/diagnostico-bombas/`.

O teste estrutural que antes esperava exatamente três filhos no deck agora espera as três bombas **mais** `pump-diagnosis`. As verificações de três cartões, seis botões, comandos únicos, ACK, modo e permissões foram mantidas.

## Testes automatizados

- `node --test test/water-experience.test.js`: **15 aprovados, zero falhas**.
- `npm test`: execução sem resumo final recuperável. O log termina no caso de nível principal 89, sem falha registrada até esse ponto; isso **não** comprova aprovação da suíte completa. A causa da interrupção não foi confirmada.
- `node --test --test-concurrency=1 test/water-experience.test.js test/environment-v5.test.js test/ui-navigation.test.js test/frontend-sections.test.js test/device-api.test.js test/auth.test.js`: **48 aprovados, zero falhas, zero ignorados**, em 68,47 segundos. Os 15 testes de Water Experience estão incluídos nesse total.
- `git diff --check`: aprovado.

Novos casos: quarto módulo sem comandos; valores zero; campos nulos, strings, NaN e fora de faixa; modos/alertas inválidos; desconexão; todas as nove flags e combinação; boias contraditórias; ausência de inferência por percentual; CLIENTE sem ganho de permissão; ausência de HTML injetado.

A suíte usa os mocks e os ambientes de teste existentes. A variável que habilita testes MySQL reais foi retirada apenas do processo de testes, sem modificar `.env`. Não houve conexão de validação ao MySQL nem carregamento do modelo Ollama real.

## Revisão no navegador

Prévia isolada em `127.0.0.1:3104`, banco em memória e conta temporária, utilizando o backend e o simulador existentes. Configuração local real e servidor principal em `127.0.0.1:3000` preservados. A prévia foi encerrada após as verificações; somente seu processo foi finalizado.

| Largura | Colunas da operação | Largura aproximada por módulo | Rolagem horizontal |
| --- | --- | --- | --- |
| 1920 | 4 | 358 px | Não |
| 1440 | 2 | 503 px | Não |
| 1024 | 2 | 405 px | Não |
| 768 | 2 | 331 px | Não |
| 390 | 1 | 315 px | Não |
| 360 | 1 | 285 px | Não |

Medições no DOM renderizado: nenhum campo de duração ou botão principal das bombas abaixo de 44 × 44 px. Ordem mantida em todas as larguras: B1, B2, B3, diagnóstico. Inspeção visual em desktop, notebook, tablet e celular, com temas claro e escuro; não equivale a ensaio em dispositivos físicos.

O cenário existente **Falha DHT** exibiu “Falha de sensor reportada” e leitura ausente. **Pausar telemetria**, após o vencimento, exibiu “Estado não confirmado” e comandos desabilitados pelo comportamento preexistente. O cenário normal e a telemetria foram restaurados antes de encerrar a prévia.

Navegação entre Configurações e Visão Geral preservou o módulo. Foco por teclado permaneceu visível nos controles. Nenhum acionamento real ou teste físico foi realizado.

### Capturas

- `capturas/diagnostico-bombas/desktop-1920.jpg`
- `capturas/diagnostico-bombas/notebook-claro-1440.jpg`
- `capturas/diagnostico-bombas/tablet-claro-768.jpg`
- `capturas/diagnostico-bombas/mobile-360.jpg`
- `capturas/diagnostico-bombas/mobile-claro-390.jpg`
- `capturas/diagnostico-bombas/alerta-desktop.jpg`
- `capturas/diagnostico-bombas/sem-dados-desktop.jpg`

## Commits

- `2cb7f60` — integração informativa, estilos e testes.
- Commit separado de documentação e capturas: identificado na entrega final.

## Roteiro de avaliação

1. No servidor local já utilizado, atualize `http://localhost:3000/arthur.html` com Ctrl+F5 e entre normalmente se necessário.
2. Na Visão Geral, desça até **Operação das bombas**. Em tela ampla, diagnóstico à direita de B3; em celular, depois de B3.
3. Confira durações, seis botões principais, estados confirmados, modo e área avançada de B3.
4. Alterne os temas e navegue por Tab. Observe foco e ausência de cortes.
5. Apenas em ambiente descartável de simulação, use Configurações → Falha DHT; confira diagnóstico e faixa crítica. Retorne ao cenário normal.
6. No mesmo ambiente descartável, pause telemetria e aguarde o prazo configurado de vencimento. Confira o estado não confirmado; retome telemetria ao terminar.
7. CLIENTE continua somente com as permissões já existentes; o diagnóstico não concede operação.

## Limitações e pendências

- Avaliação visual final pelo usuário e testes em celular/tablet físicos pendentes.
- Nenhuma validação física de sensores, relés, bombas, vazão ou firmware.
- Alertas globais não permitem explicar com certeza a causa de bloqueio de uma bomba específica. O módulo informa essa limitação.
- Defeito operacional L-2 permanece fora do escopo.
- Sem publicação remota neste trabalho. O arquivo preexistente `docs/RELATORIO-IA-2E.md` permaneceu intocado e fora dos commits.
- Não foram alterados backend, APIs, protocolo, autenticação, permissões, banco, Ollama, Login, Análise Ambiental ou regras de segurança.
