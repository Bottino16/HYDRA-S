# MON-HW-9 — Referências dos reservatórios

04/12/2026. Somente software e testes. **Sem hardware, COM, upload ou commits. Firmware físico NÃO VALIDADO.**

## 1. Configuração aplicada

| Referência de projeto | Poço | Caixa |
| --- | --- | --- |
| Forma inicial | Retangular | Retangular |
| Altura × comprimento × largura | 25 × 40 × 25 cm | 10 × 30 × 20 cm |
| Capacidade geométrica | **25 L** | **6 L** |
| Verificação física/calibração | Pendente | Pendente |

Valores registrados em `src/monitoring/reservoir-references.json`, com source=USER_PROJECT_REFERENCE e physicallyVerified=false. Os volumes conferem com as dimensões. A referência aparece no agrupamento existente de cada reservatório, inclusive sem leitura recente; não representa água atualmente armazenada.

**Capacidade de referência não é capacidade útil aferida.** Não foram preenchidos distâncias de vazio/cheio, orientação, faixa, modelo, altura útil ou capacidade útil. Configurações privadas anteriores foram preservadas. A altura do recipiente não vira distância do sensor. Os rótulos dos campos técnicos agora explicitam capacidade útil aferida e altura útil calibrada.

Referências ficam no arquivo de configuração do projeto; calibração permanece no mecanismo privado MON-HW-1. Não há nova rota, cartão ou alteração de CSS/layout.

## 2. Cálculos e indisponibilidade

Reutilizadas as funções existentes de porcentagem/litros. Referência sozinha não produz nível físico. Sem associação, extremos/faixa e orientação suficientes, a distância não gera percentual válido; sem capacidade/altura/geometria suficientes, não há litros. Leituras inválidas, vencidas ou desconectadas ficam indisponíveis, sem virar zero.

A simulação continua explicitamente virtual e o Rio continua 50% SIMULADO. As preferências %/L permanecem independentes e persistidas por conta/navegador. Sem parâmetros suficientes, selecionar litros continua mostrando “Sem dados / calibração necessária”. O caminho físico permanece bloqueado; não há fallback que transforme TESTE/SIMULAÇÃO em leitura real.

Somente nos testes, calibrações **fictícias e identificadas** demonstraram 50%=12,5 L/3 L e 100%=25 L/6 L. Esses endpoints de distância não foram aplicados ao projeto nem comprovam a capacidade útil física.

## 3. HC-SR04 e Caixa de 10 cm

A [ficha de referência ElecFreaks HC-SR04](https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf) informa faixa nominal de 2–400 cm e precisão que pode chegar a 3 mm sob suas condições, dependendo também das características do alvo. Isso não identifica as variantes presentes nem garante precisão sobre água ou junto às paredes.

**Poço de 25 cm:** não há impedimento apenas pela altura, mas vazio e cheio precisam ficar na faixa útil em relação ao sensor. **Caixa de 10 cm:** compatibilidade condicional; zona mínima e posição podem consumir parte importante do curso. Altura do recipiente não determina distância de cheio. Sem essas medidas, não se aprova o uso nem se força 100% na região inválida.

Sensibilidade geométrica, não erro medido: 1 mm corresponde a 1 ponto percentual/0,06 L na Caixa e 0,4 ponto percentual/0,10 L no Poço. Portanto, poucos milímetros importam na Caixa. Os filtros e o sequenciamento atuais não comprovam precisão ou ausência de interferência física.

Se a faixa útil for insuficiente, avaliar com o responsável técnico: posicionamento/suporte adequado; indicação discreta pelas boias, sem porcentagem inventada; ou outra tecnologia especificada para líquidos e pequeno alcance. Nenhuma alternativa, posição ou sensor substituto foi escolhido/implementado.

## 4. Arquivos e testes

Criados: `src/monitoring/reservoir-references.json`, `test/reservoir-references.test.js` e este relatório.

Modificados:

- `src/monitoring/reservoir-model.js`: consulta das referências por cópia, sem mudar fórmulas.
- `src/services/reservoir-monitoring.js`: referência no DTO existente.
- `src/monitoring/reservoir-observer.js`: mesma referência no DTO isolado TEST; frames intactos.
- `public/reservoir-monitoring.js`: textos nos agrupamentos existentes e rótulos técnicos.

**339 testes aprovados, zero falhas/cancelados/ignorados, 82,87 s**, na regressão selecionada MON-HW/INT-AUT/AUT-2, interface, protocolo, autenticação e Fase 2. Inclui nove novos: volumes/dimensões, referências separadas de calibração, conversões com fixtures, faixa/Caixa baixa, vencimento/perda, configuração anterior, preferências/recarga, controles e CLIENTE. Nenhum teste anterior foi alterado para aprovar a mudança. Não é a suíte integral do projeto.

Teste direcionado: `node --test --test-reporter=spec test/reservoir-references.test.js` — 9/9. JavaScript alterado passou em node --check; git diff --check sem erros, apenas avisos de finais de linha preexistentes. DOM/emulação não comprovam visual pintado ou funcionamento físico; não houve nova captura visual.

## 5. Conferência e próxima ação mínima

No próximo início habitual do backend em SIMULAÇÃO, abra Configurações → Monitoramento dos Reservatórios. Deve aparecer 25 L/6 L como referência informada e não aferida; distâncias continuam vazias se não existia calibração. Escolha %/L, alterne seções e volte: a preferência permanece e referência não vira leitura atual. O servidor em uso não foi reiniciado automaticamente.

Ainda faltam, por reservatório: variante/ficha/associação do sensor, posição/orientação, distâncias medidas de vazio/cheio, faixa efetiva, altura/capacidade úteis e geometria interna confirmada. **Próxima ação mínima:** conferir com professor/responsável técnico a posição pretendida e a zona mínima, especialmente na Caixa, e registrar os dados disponíveis. Não preencher distâncias com a altura nem usar os exemplos dos testes no formulário. Gravação/ensaio físico continuam sujeitos a nova autorização e às condições MON-HW-8.

## 6. Preservação e Git

Manifesto: **349 arquivos preexistentes; 345 idênticos por SHA-256, quatro modificados somente no escopo acima; três novos; nenhum removido.** Sem staging/commits ou mudanças em firmware, pinagem, v1, cinco boias, SOIL_WET, AUTO/MANUAL, permissões, Ollama, banco ou configuração real. O observador físico continua bloqueado; INT-AUT-3 não iniciada. Pasta temporária bloqueada das etapas anteriores preservada.

Aguardar aprovação; não avançar automaticamente para Arduino ou ensaios físicos.
