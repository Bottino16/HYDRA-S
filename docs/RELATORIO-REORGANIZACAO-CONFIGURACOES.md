# Reorganização dos quatro módulos de Configurações

24/11/2026. Somente layout; SIMULAÇÃO. Firmware NÃO VALIDADO fisicamente.

## Diagnóstico

A grade anterior tinha duas colunas e linhas compartilhadas. Vazões e Simulação só começavam depois do maior cartão da linha anterior, mesmo quando havia espaço abaixo de Perfis. `align-items:start` evitava esticar a superfície, mas não removia a dependência entre as alturas das linhas.

Perfis e Agendamento foram mantidos integralmente: nenhuma mudança no HTML interno, ilustrações, cores, tipografia, campos, seletores, calendário, indicadores de confirmação ou CSS premium aprovado.

## Organização implementada

A partir de 1100 px, a grade contém duas colunas verticais independentes:

| Coluna esquerda — Cultivo e consumo | Coluna direita — Rotina e simulação |
| --- | --- |
| Perfis de Plantas | Agendamento de Irrigação |
| Vazão das Bombas | Cenários de Simulação, quando permitido |

Cada coluna usa flex vertical, altura natural e intervalo de **24 px**. Não há altura igual forçada, cálculo de masonry ou posicionamento absoluto. O início de Vazões depende somente do fim de Perfis; o de Simulação depende somente do fim de Agendamento.

Abaixo de 1100 px, as colunas são retiradas e os mesmos cartões retornam ao contêiner na ordem **Perfis → Agendamento → Vazões → Simulação**. A ordem visual corresponde à ordem real do DOM. No desktop, a leitura/foco segue a primeira coluna e depois a segunda, coerentemente com os grupos acessíveis “Cultivo e consumo” e “Rotina e simulação”. Não foram adicionados índices positivos de Tab nem reordenação apenas por CSS.

O limiar de 1100 px preserva a largura mínima que a composição anterior já reservava para duas colunas. Em 768/1024 px, a apresentação conservadora é uma coluna, mantendo os campos confortáveis. O desenho interno adaptativo dos perfis/agendamento permanece o aprovado.

## Preservação de estado e montagem

O gerenciador de apresentação em `settings-view.js` move nós existentes. Não recria cartões, inputs ou listeners. `moveBefore` é usado quando disponível; o fallback usa `insertBefore` e restaura foco/cursor quando necessário. Valores e propriedades dos elementos permanecem nos mesmos objetos.

Uma observação local de `childList` detecta Vazões/Simulação, montados assincronamente por `monitoring.js`. A observação é suspensa durante os próprios movimentos para evitar ciclos. Não monitora o conteúdo dos formulários nem alterações de navegação. Há um único listener de breakpoint e nenhum temporizador ou acesso adicional à API.

CLIENTE continua sem o cartão de cenários, com vazões somente leitura. O gerenciador não cria módulos ausentes, não altera autorizações e não muda o código de `monitoring.js`.

## Arquivos

- `public/settings-view.js`: agrupamento responsivo dos mesmos nós e preservação de foco.
- `public/settings.css`: três regras restritas à grade/colunas de Configurações.
- `test/settings-ui.test.js`: simulação de breakpoint e três testes adicionais.
- Este relatório.

`public/arthur.html` e `public/cultivation-premium.css` não foram alterados. Nenhuma alteração em backend, API, dados, permissões, simulação, Ollama, firmware, protocolo ou bombas.

## Testes

`node --test test/settings-ui.test.js`: **12 aprovados, zero falhas**, em 9,69 s.

Os novos casos verificam:

- Composição das duas colunas e retorno à ordem linear nas larguras simuladas 1920, 1440, 1024, 768, 390 e 360 px.
- Identidade e HTML interno dos quatro cartões preservados ao alternar breakpoints.
- Valores não salvos e foco preservados durante os movimentos, sem requisições adicionais.
- Um único envio de vazão após reorganização, sem listeners duplicados.
- Preservação da seleção ao navegar entre seções.
- CLIENTE sem novas permissões e sem cartão de simulação.

Regressão ampliada:

```text
node --test --test-concurrency=1 test/settings-ui.test.js test/frontend-sections.test.js test/ui-navigation.test.js test/ui-polish.test.js test/auth.test.js test/phase2.test.js test/water-experience.test.js test/environment-v5.test.js test/assistant-ui.test.js
```

**84 aprovados, zero falhas, zero ignorados**, em 65,83 s. Abrange os 12 testes de Configurações, autenticação/sessão/CSRF/sockets, permissões, agendamento, navegação e estado, streaming do Assistente, Water Experience e Análise Ambiental.

`git diff --check`: aprovado. Testes de breakpoint usam `matchMedia` falso e DOM; não são medições de pixels ou uma captura visual do navegador.

## Capturas e limites da revisão

A automação do navegador já está bloqueada neste ambiente por impossibilidade de confirmar a URL com segurança nas tentativas anteriores. Não foi contornada ou repetida indefinidamente. **Não foram geradas novas capturas de desktop, tablet ou celular nesta etapa.** Capturas de componentes anteriores não foram usadas como prova do layout novo.

Temas claro/escuro permanecem com os mesmos tokens e estilos: os novos contêineres não definem cores, fontes ou superfícies. Ainda é necessário confirmar visualmente ausência de sobreposição/rolagem horizontal e funcionamento do foco em navegador/dispositivos reais, nas seis larguras. Não houve alegação de aprovação visual automática.

## Roteiro manual

1. Preserve formulários não salvos na aba atual e abra uma nova aba em `http://localhost:3000/arthur.html`. Vá a Configurações.
2. Em 1440 e 1920 px, confira Perfis/Vazões à esquerda e Agendamento/Simulação à direita. Vazões deve começar 24 px depois de Perfis, sem esperar o fim do Agendamento.
3. Em 1024, 768, 390 e 360 px, confira a sequência Perfis, Agendamento, Vazões, Simulação, sem compressão ou cortes.
4. Edite horário e vazão sem salvar. Redimensione nos dois sentidos e navegue para outra seção/retorne. Confirme valores e seleção preservados.
5. Navegue por Tab. No desktop, percorra a coluna esquerda e depois a direita; no celular, a sequência linear. Redimensione com um campo focado e confira o retorno do foco.
6. Confira os dois temas, calendário, ilustrações, indicadores de confirmação e ausência de rolagem horizontal. Nenhum desses componentes foi redesenhado.
7. Em sessão CLIENTE, confirme que continuam ausentes os cenários e indisponíveis as alterações de vazão.
8. Registre capturas e aprove a composição antes de outra alteração visual.

## Commits e pendências

Commits separados de layout/testes e relatório, identificados na entrega final. Sem publicação remota. Os documentos Arduino e IA-2E já não rastreados permanecem intocados e fora dos commits.

Pendentes: capturas e avaliação visual do usuário; navegação por teclado/leitores de tela em dispositivos reais. Sem avanço para outras telas ou integração física.
