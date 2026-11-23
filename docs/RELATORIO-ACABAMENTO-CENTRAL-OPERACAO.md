# Acabamento da Central de Operação Premium

23/11/2026. Escopo exclusivamente visual. SIMULAÇÃO; firmware NÃO VALIDADO fisicamente.

## Diagnóstico confirmado no código

O seletor antigo de `overview-v41.css`, `.circuit-pump > svg`, ainda definia tamanho e ocupação de várias linhas da grade. O novo ícone era filho direto do mesmo cartão e recebia essas regras. A apresentação posterior adicionava outra grade ao mesmo componente, disputando áreas com os nomes, percursos e estados. Regras adicionais de tablet/celular também tratavam filhos diretos do cartão como elementos da maquete antiga.

A grade tinha uma linha flexível de feedback e alinhamento esticado, enquanto B3 acrescentava o bloco avançado. O diagnóstico inteiro era esticado com vários detalhes recolhidos, deixando informação concentrada no topo e espaço pouco aproveitado.

## Correção

Os mesmos elementos foram reorganizados, sem clonagem, em quatro grupos por bomba:

1. Cabeçalho: ícone técnico, B01/B02/B03, função e percurso.
2. Estado: confirmação e indicações existentes de pedido pendente/erro.
3. Controles: label de duração, input original e dois botões originais.
4. Rodapé: mensagem operacional original e, somente em B3, o recolhível avançado original.

O cartão passa a usar fluxo vertical flexível. O ícone fica dentro do cabeçalho, deixando de corresponder ao seletor legado de SVG direto. Seu tamanho é limitado a 40 × 40 px e não ocupa linhas dos textos. Cabeçalhos têm espaçamento próprio, nomes podem quebrar linha e controles mantêm altura mínima de 44 px. O rodapé não recebe linha flexível que force vazios.

Os quatro módulos compartilham a superfície e o contorno existentes. A grade continua esticando as superfícies de uma mesma linha para equilibrar alturas; expandir os detalhes aumenta a linha conforme o conteúdo, sem corte ou altura máxima artificial. A revisão dessa aparência no navegador permanece pendente.

No diagnóstico, conexão e saídas confirmadas das bombas passam a ficar visíveis fora do recolhível. Sensores, modo e orientações continuam disponíveis em **“Sensores e orientações”**. Condição principal, mensagem de alerta e faixa crítica continuam fora da área recolhida.

Não foram alterados os cálculos ou a escolha das mensagens do diagnóstico: `connected`, `simulate`, `pumps`, leituras, `boias`, `modo` e a máscara `alertas` são os mesmos. A máscara é global e não confirma a causa de bloqueio de cada bomba. A frase “Sem alertas reportados” mantém a ressalva de que não comprova vazão nem valida funcionamento físico. Não foi encontrada divergência entre a fonte consumida pelo módulo e esses campos; não houve validação física de sua veracidade.

## Arquivos modificados

- `public/maquete.js`: agrupamento e movimentação dos nós existentes; distribuição dos detalhes do diagnóstico.
- `public/pump-diagnosis.css`: layout exclusivo dos grupos, isolamento da cascata antiga e espaçamentos.
- `test/water-experience.test.js`: três testes adicionais.
- Este relatório.

Nenhum arquivo do backend, firmware, protocolo, banco, autenticação ou Assistente foi alterado. Os documentos Arduino e IA-2E previamente não rastreados continuam fora dos commits.

## Testes

Regressão executada após a correção e os dois primeiros testes adicionais:

```text
node --test --test-concurrency=1 test/water-experience.test.js test/environment-v5.test.js test/ui-navigation.test.js test/frontend-sections.test.js test/device-api.test.js test/auth.test.js
```

**51 aprovados, zero falhas, zero ignorados**, em 46,14 s. Inclui sessão, CSRF, autorização, sockets, comandos seguros, ACK, modo, navegação e estado, Análise Ambiental e Digital Twin.

Depois de acrescentar o teste da cascata CSS:

```text
node --test test/water-experience.test.js
```

**19 aprovados, zero falhas**, em 11,25 s. Esses testes se sobrepõem aos da regressão anterior; não representam 70 casos distintos.

Novas verificações:

- Um ícone por cabeçalho e nenhum SVG diretamente no cartão, evitando a regra legada responsável pelo problema.
- Agrupamento dos controles sem duplicação e informações essenciais do diagnóstico visíveis.
- Expansão e valor da área avançada preservados durante telemetria e erro.
- Mesmo nó de feedback durante pendência/NACK; um único pedido enviado; estado não antecipado como ligado.
- Cascata das folhas locais, na ordem do HTML: ícones com largura/altura de 40 px e posição estática; cartões/cabeçalhos/labels com apresentação flexível, sem a grade antiga.
- `git diff --check` aprovado.

JSDOM calcula estilos para a verificação de cascata, mas **não é um motor de layout visual**. Esses testes não demonstram ausência de colisão por pixels, equilíbrio de alturas ou qualidade visual nos dispositivos.

## Responsividade, temas e capturas

Regras implementadas: quatro colunas a partir de 1800 px; duas entre 701 e 1799 px; uma até 700 px. Componentes usam os tokens existentes de claro/escuro, foco existente e `prefers-reduced-motion`.

**Pendente de validação visual:** 360, 390, 768, 1024, 1440 e 1920 px, nos dois temas, inclusive detalhes abertos e mensagens longas.

A ferramenta de controle do navegador não conseguiu estabelecer uma interação estável: houve coordenada de acessibilidade fora da janela e, após atualizar a observação, interrupção por impossibilidade de confirmar a URL com segurança. A interação foi encerrada. Não houve contorno por outro mecanismo de automação. As observações disponíveis mostravam a tela anterior de Configurações, portanto não servem como capturas do novo acabamento.

Não há novas capturas válidas de desktop/tablet/celular nesta entrega. Também não foi possível inspecionar o console real do navegador. Capturas antigas não foram reapresentadas como evidência desta correção.

## Roteiro para aprovação visual

1. Preserve eventuais formulários não salvos. Abra uma nova aba em `http://localhost:3000/arthur.html`; faça login normalmente se necessário.
2. Confira **Operação das bombas**, com os quatro módulos na ordem Captação, Transferência, Irrigação, Diagnóstico.
3. Em 1920 px, confira as quatro colunas; em 1440/1024/768 px, duas; em 390/360 px, uma. Observe nomes, percursos, ícones, divisórias e ausência de rolagem horizontal.
4. Abra e feche o avançado de B3. Verifique que inputs e conversor continuam acessíveis e que nada se sobrepõe quando fechado ou aberto.
5. Abra os detalhes do diagnóstico por Tab e Enter. Confirme conexão/saídas visíveis e alerta principal fora do recolhível.
6. Alterne claro/escuro e confira contraste e foco. Em simulação descartável, observe bloqueio, pendência e retorno de comando pelos controles existentes; nenhuma operação foi modificada.
7. Registre capturas e verifique o console antes da aprovação visual definitiva.

## Commits e pendências

Commits separados de correção/testes e relatório, identificados na entrega final. Sem publicação remota.

Permanecem pendentes a inspeção visual, as capturas e a aprovação do usuário. Nenhuma integração Arduino, L-2 ou outra tela foi implementada. O servidor principal não foi reiniciado nem encerrado e a configuração real não foi alterada.
