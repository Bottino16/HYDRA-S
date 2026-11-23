# Frente A — Central de Operação Premium V2

23/11/2026. SIMULAÇÃO; firmware NÃO VALIDADO fisicamente.

## Antes e depois

Antes, as bombas eram três colunas transparentes, enquanto o diagnóstico tinha cartão e lista extensa, criando alturas e pesos diferentes.

Agora os quatro módulos compartilham superfície azul, contorno ciano, raio, padding e ícones técnicos vetoriais. Os cartões de bombas organizam identificação, percurso, estado confirmado, duração, ações e retorno em linhas próprias. O diagnóstico mantém condição e mensagem sempre visíveis; conexão, saídas, sensores, modo e orientações ficam em um `details` nativo acessível por teclado. Alertas críticos não foram movidos para esse conteúdo recolhido e a faixa de segurança permanece intacta.

O estado aberto dos detalhes persiste durante a atualização de telemetria. Não foram recriados controles ou listeners operacionais. A área avançada da Bomba 3 continua sendo o mesmo nó e conserva seu conversor de duração.

## Arquivos

- `public/maquete.js`: quatro ícones locais de SVG estático e organização do diagnóstico em detalhes nativos. Nenhuma mudança na derivação do diagnóstico ou nos comandos.
- `public/pump-diagnosis.css`: superfícies consistentes, grade, hierarquia, campos, botões e estados visuais.
- `test/water-experience.test.js`: preservação de conteúdo recolhível e alertas externos; adaptação da verificação de sanitização ao ícone SVG estático.

O teste de sanitização continua recusando HTML externo; agora também verifica um único SVG decorativo criado pelo código, com `aria-hidden=true`. A alteração não autoriza renderização de HTML recebido.

## Responsividade e acessibilidade

- A partir de 1800 px: quatro módulos na mesma linha.
- De 701 a 1799 px: duas colunas, preservando largura dos controles.
- Até 700 px: uma coluna, diagnóstico depois da Bomba 3.
- Inputs e botões principais mantêm altura mínima de 44 px; animações são transições discretas, desativadas com `prefers-reduced-motion`.
- Cores reaproveitam as variáveis existentes de cada tema. O resumo é um `summary` nativo, sem controle customizado de teclado.

Essas regras foram inspecionadas no CSS. **A revisão visual desta V2 em desktop, tablet e celular ainda não foi concluída.** A ferramenta de controle do navegador interrompeu a revisão porque não conseguiu confirmar a URL com segurança. Não houve tentativa de contornar a restrição, e não foram produzidas novas capturas. As capturas da etapa anterior não são evidência deste novo layout.

## Testes executados

Comando:

```text
node --test --test-concurrency=1 test/water-experience.test.js test/environment-v5.test.js test/ui-navigation.test.js test/frontend-sections.test.js test/device-api.test.js test/auth.test.js
```

Resultado: **49 aprovados, zero falhas, zero ignorados**, em 42,52 segundos.

Cobertura: seis comandos visuais únicos; ACK sem antecipação de estado; bloqueios e erros; CLIENTE sem novas permissões; modo AUTO/MANUAL e payload preservados; duração e conversor legado; autenticação, CSRF e sockets; navegação e estado; Análise Ambiental e geometria do Digital Twin; dados ausentes/zero/alertas; detalhes recolhíveis sem ocultar a mensagem crítica e sem novas requisições.

`git diff --check` também aprovado. Testes DOM não substituem validação visual.

## Ambiente e preservação

Prévia temporária iniciada somente em loopback `127.0.0.1:3104`, em memória e SIMULAÇÃO; encerrada após o bloqueio visual. O servidor principal não foi reiniciado ou finalizado. `.env`, banco, Arduino e Ollama não foram alterados. A ferramenta tentou apenas recarregar a interface já aberta e encerrou a automação por política; não houve comando de bomba por UI.

## Commits

Dois commits restritos à Frente A: implementação/testes e este relatório. Identificadores registrados na entrega final. A auditoria Arduino é entregue separadamente, sem commit.

## Avaliação manual pendente

1. Atualize a Visão Geral do servidor local com Ctrl+F5.
2. Confira alinhamento dos quatro cartões em desktop amplo; duas colunas em notebook/tablet; uma em 390/360 px.
3. Confirme que duração, botões, mensagens e área avançada de B3 não apresentam cortes ou sobreposição.
4. Use Tab e Enter para abrir/fechar os detalhes do diagnóstico; confirme que alertas continuam visíveis mesmo recolhidos.
5. Alterne temas claro/escuro e observe contraste, foco e ausência de rolagem horizontal.
6. Em simulação descartável, confira cenário normal, Falha DHT e telemetria vencida pelos controles já existentes. Nenhuma regra operacional foi alterada.

Pendências: capturas e aprovação visual do usuário; revisão nos dispositivos físicos. L-2 e integração Arduino não implementadas.
