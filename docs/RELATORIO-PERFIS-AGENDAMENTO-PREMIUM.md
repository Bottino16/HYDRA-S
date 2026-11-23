# Perfis de Plantas e Agendamento Premium

Escopo: somente apresentação e interação dos controles existentes. SIMULAÇÃO; firmware NÃO VALIDADO fisicamente.

## Auditoria inicial

`public/arthur.html` carrega perfis por `/api/perfis` e renderiza o seletor em `carregarSelectPerfis`. `atualizarLimiteIdeal` seleciona e persiste pelo caminho atual, carregando o agendamento do perfil. `settings-view.js` renderizava cartões somente informativos, com nomes contendo emojis e sem ilustrações próprias. Criação/edição usam o modal existente; exclusão usa `confirm` e impede remover o último perfil. Esses caminhos serão preservados.

O agendamento usa `/api/agendamento`, horário, minutos, automação e **dias do mês**. O calendário exibe números do mês atual e apenas prepara a seleção; a gravação é separada. Existem mensagens de carregamento, envio, erro e sucesso, mas faltava uma apresentação persistente dos valores confirmados versus o rascunho atual.

Os estilos F-4 tratam os dois módulos como formulários administrativos e cartões de texto; não fornecem identidade vetorial para as culturas. A nova folha fica limitada aos dois módulos e seus modais, sem modificar vazões ou cenários de simulação.

Conceito: **cultivo → rotina**, com ilustrações vetoriais locais, seleção explícita e resumo de configuração confirmada separado dos campos em edição.

## Implementação

### Perfis

- Quatro ilustrações SVG originais, construídas localmente: cacto em vaso, gramado, hortaliça folhosa e tropical. Uma quinta ilustração genérica de folhas atende perfis personalizados, sem inferir limites pela cultura.
- Elementos vetoriais com traços, vegetação verde, vasos e detalhes aquáticos/ciano. Sem imagens externas, serviços ou bibliotecas novas.
- Cartões acionáveis por botão nativo, `aria-pressed`, foco visível, nome, limite configurado e marca textual de seleção; o destaque não depende só de cor.
- A ativação do cartão atualiza o seletor e chama `atualizarLimiteIdeal`, o mesmo caminho existente. A seleção do perfil já ativo não envia outra requisição.
- Emojis iniciais foram retirados apenas da apresentação dos nomes nos cartões/seletor. Nomes armazenados, edição e payloads permanecem intactos. Nomes compostos apenas de emoji recebem o rótulo visual genérico “Perfil personalizado”.
- Criação, edição, exclusão, impedimento de excluir o último perfil e confirmação nativa foram preservados. Os botões e modal receberam acabamento visual, sem novas operações.

### Agendamento

- Cabeçalho associa a rotina ao perfil selecionado.
- Resumo separado da **última confirmação do backend**: horário, duração em minutos e estado da automação. Os campos abaixo continuam sendo o formulário de edição.
- Estados de carregamento, pendência, envio, confirmação e erro são apresentados sem tratar o rascunho como salvo.
- Os hooks de apresentação recebem o GET/socket já existente e a confirmação do PUT já existente. Não acrescentam endpoints nem chamadas de rede.
- Durante envio, o botão fica temporariamente indisponível, preservando sua condição anterior ao terminar. Os campos continuam editáveis. A confirmação se refere ao snapshot enviado, e não aos valores alterados depois do envio.
- Recusa HTTP ou falha de rede preserva o rascunho e a última confirmação conhecida. Uma confirmação associada a outro perfil não aparece como confirmação do perfil atual.
- Horário e duração têm ícones vetoriais locais; unidades, IDs, opções e validações são os mesmos.

### Calendário

- Preservados os **dias do mês** e o gerador já existente. Não foram introduzidos dias da semana ou novas regras de repetição.
- Dias selecionados usam texto em peso maior e borda, além da cor; `aria-pressed` permanece.
- Contador informa que a seleção não foi gravada. Confirmar/fechar apenas atualiza a seleção local; salvar continua separado.
- Setas movem foco por 1 ou 7 posições; Home/End vão ao primeiro/último número disponível. Tab, Shift+Tab e retorno de foco dos modais continuam; Escape usa os fechamentos existentes.

## Arquivos

| Arquivo | Alteração |
| --- | --- |
| `public/arthur.html` | Estrutura visual, ícones, rótulos, resumo confirmado e hooks de apresentação nos handlers existentes. |
| `public/settings-view.js` | Ilustrações, cartões e seleção pelo caminho existente, estado visual do agendamento e teclado do calendário. |
| `public/cultivation-premium.css` | Estilos limitados a perfis, agendamento e seus dois modais. |
| `test/settings-ui.test.js` | Mock de persistência de perfis e envio adiado; cinco testes adicionais. |
| Este relatório | Auditoria, resultados e roteiro manual. |

Não foram alterados backend, APIs, autenticação, permissões, CSRF, banco, firmware, protocolo, bombas, Ollama, Water Experience, diagnóstico, Login, Análise Ambiental, vazões ou cenários. Os testes de vazões/cenários existentes continuam aprovados.

## Responsividade e temas

A grade geral de Configurações continua a existente. Dentro de Perfis, container query permite dois cartões apenas quando o módulo tem pelo menos 440 px; abaixo disso, um cartão por linha. Ilustração e texto ocupam colunas distintas, sem margens negativas ou sobreposição intencional.

O agendamento reorganiza campos e resumo em uma coluna quando seu próprio contêiner é estreito, mesmo no notebook. Em celular, ações de perfis ficam empilhadas. O calendário conserva sete colunas numéricas, com altura mínima de 44 px nos dias e espaçamento reduzido no celular.

Temas usam tokens existentes, sem tema paralelo. Foco visível, botões confortáveis e `prefers-reduced-motion` foram preservados/adicionados.

**360, 390, 768, 1024, 1440 e 1920 px são alvos implementados para avaliação, não larguras visualmente aprovadas nesta entrega.** Não houve motor de layout disponível para confirmar geometria e ausência de rolagem em cada uma delas. Sem suporte a container queries, o fallback dos perfis permanece em uma coluna.

## Testes executados

```text
node --test --test-concurrency=1 test/settings-ui.test.js test/frontend-sections.test.js test/ui-navigation.test.js test/ui-polish.test.js test/auth.test.js test/phase2.test.js test/water-experience.test.js test/environment-v5.test.js test/assistant-ui.test.js
```

Resultado: **80 aprovados, zero falhas, zero ignorados**, em 64,39 s. Executado antes do último ajuste de adaptação por contêiner e fallback textual para nomes compostos apenas de emoji.

Depois desses ajustes e do teste adicional de recusa HTTP:

```text
node --test test/settings-ui.test.js
```

Resultado final direcionado: **9 aprovados, zero falhas**, em 5,53 s. Os conjuntos se sobrepõem; não são 89 casos diferentes.

Casos novos verificam: quatro desenhos locais e nomes seguros; valores originais no payload; seleção única e foco; CRUD com confirmação e último perfil; snapshot salvo versus edição durante envio; recusa de gravação; perfil diferente sem confirmação indevida; calendário por teclado sem gravação automática; formulários preservados ao navegar. A fixture passou a simular a persistência necessária a esses fluxos, sem remover expectativas dos quatro testes anteriores.

`git diff --check` aprovado. Os testes de aplicação usam memória/simulação e provedores falsos; nenhum teste físico ou geração real do Ollama foi realizado.

## Verificação visual e capturas

A tentativa de abrir uma guia separada para revisão foi encerrada pela ferramenta de controle do navegador: ela não conseguiu confirmar a URL atual com segurança. Não houve tentativa de contornar o bloqueio.

**Não foram produzidas capturas válidas do redesign em desktop ou celular.** A observação disponível mostrava a Visão Geral anterior, portanto não foi usada como evidência deste trabalho. Console real, qualidade visual, comportamento de toque e teclado virtual permanecem pendentes no navegador. Testes DOM não substituem essa revisão.

## Commits

1. `383dec1` — auditoria e estrutura visual.
2. `04c05ba` — perfis e ilustrações.
3. `2a37884` — agendamento, confirmação e rascunho.
4. `7a057b8` — responsividade e acabamento.
5. Commit de testes, últimos ajustes e documentação: identificador informado na entrega final.

Sem publicação remota. Documentos Arduino e IA-2E previamente não rastreados permaneceram intocados e fora dos commits.

## Roteiro manual de avaliação

1. Preserve formulários não salvos na aba atual e abra uma nova aba em `http://localhost:3000/arthur.html`. Entre normalmente se necessário e vá a Configurações.
2. Confira as quatro ilustrações, nomes, limites e marca de seleção. Selecione um cartão e confirme que o seletor e a rotina acompanham o perfil. A seleção continua sendo salva imediatamente.
3. Em ambiente descartável em memória, crie/edite/exclua um perfil; cancele uma exclusão antes de confirmar outra. Confira os valores originais e a proteção do último perfil.
4. Compare horário/duração/automação do resumo com os campos. Altere os campos: o resumo deve continuar com a última confirmação, e o estado deve indicar pendência.
5. Grave e aguarde o retorno. Para testar erro sem afetar dados importantes, use uma sessão descartável e interrompa a conexão pelo ambiente de teste; o rascunho deve permanecer e não virar confirmado.
6. Abra o calendário. Use setas, Home/End, Tab e seleção nativa por teclado. Confirme os dias: isso ainda não salva o agendamento. Use Gravar configuração para enviar.
7. Alterne seções e volte. Campos, modal e seleção local devem permanecer sem gravação causada pela navegação.
8. Revise 360/390/768/1024/1440/1920 px, claro e escuro, foco, nomes longos, detalhes do calendário e console. Registre desktop e celular antes da aprovação visual.

## Limitações anteriores preservadas

- O gerador do calendário usa a quantidade de dias do mês atual. A apresentação não ampliou esse comportamento para meses futuros ou novos tipos de repetição.
- Perfis usam atualização local antes da persistência, com mensagens locais e sem rollback automático completo em falha. Não foi reformulado esse fluxo operacional. A indicação do cartão representa seleção no painel; o feedback existente informa o resultado da persistência.
- O carregamento de agendamento existente não foi redesenhado para arbitrar respostas de seleções muito rápidas. O resumo recebe a identificação do perfil da consulta para não tratar confirmação de outro perfil como atual; alterar a política operacional de respostas/rascunhos exige aprovação separada.
- Aprovação visual, capturas e ensaios em dispositivos físicos pendentes. Sem integração Arduino, L-2 ou alterações em outras telas.
