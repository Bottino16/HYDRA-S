# Perfis de Plantas e Agendamento Premium

Escopo: somente apresentação e interação dos controles existentes. SIMULAÇÃO; firmware NÃO VALIDADO fisicamente.

## Auditoria inicial

`public/arthur.html` carrega perfis por `/api/perfis` e renderiza o seletor em `carregarSelectPerfis`. `atualizarLimiteIdeal` seleciona e persiste pelo caminho atual, carregando o agendamento do perfil. `settings-view.js` renderizava cartões somente informativos, com nomes contendo emojis e sem ilustrações próprias. Criação/edição usam o modal existente; exclusão usa `confirm` e impede remover o último perfil. Esses caminhos serão preservados.

O agendamento usa `/api/agendamento`, horário, minutos, automação e **dias do mês**. O calendário exibe números do mês atual e apenas prepara a seleção; a gravação é separada. Existem mensagens de carregamento, envio, erro e sucesso, mas faltava uma apresentação persistente dos valores confirmados versus o rascunho atual.

Os estilos F-4 tratam os dois módulos como formulários administrativos e cartões de texto; não fornecem identidade vetorial para as culturas. A nova folha fica limitada aos dois módulos e seus modais, sem modificar vazões ou cenários de simulação.

Conceito: **cultivo → rotina**, com ilustrações vetoriais locais, seleção explícita e resumo de configuração confirmada separado dos campos em edição.

Resultados, testes, commits e limitações serão registrados ao concluir a etapa.
