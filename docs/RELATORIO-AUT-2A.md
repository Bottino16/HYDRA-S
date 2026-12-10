# Relatório AUT-2A — Contratos, estados e testes isolados

Data: 02/12/2026. Escopo: exclusivamente AUT-2A. Sem commits, conforme autorização. SIMULAÇÃO; firmware NÃO VALIDADO fisicamente.

## Entrega e arquivos

Criados nesta etapa:

- `docs/CONTRATO-AUT-2A.md`: estados, transições, regras R01–R08, correlação, persistência/frescor propostos, perfil e compatibilidade.
- `test/support/aut2-contract.js`: modelo puro isolado, sem I/O ou importação no runtime.
- `test/aut2-contract.test.js`: 20 testes determinísticos e conferência de isolamento.
- Este relatório.

Nenhum arquivo preexistente foi modificado. Preservados os quatro documentos previamente não rastreados: AUT-1, planejamento AUT-2, auditoria Arduino e relatório IA-2E. Não foram criados arquivos de política real, diário, banco ou migrações.

## Contratos implementados no modelo

Eixos separados para modo solicitado/confirmado, política desejada/confirmada, comunicação, retomada, saídas observadas e perfil. Pedido QUEUED/SENT/ACCEPTED_PENDING/CONFIRMED/REFUSED/CANCELLED/UNKNOWN não se reduz a um booleano. Saídas não são alteradas pelo clique/pedido; confirmação requer evidência correspondente.

Suspensão estabelece barreira e revisão, cancela partidas não enviadas e torna incertos os possíveis envios anteriores. Nova operação manual MASTER pode ser avaliada após suspensão reconciliada, sem liberar AUTO. Retomada requer confirmação explícita; revisão nova de suspensão invalida retomada antiga. Agendamento impedido observado não é reexecutado no modelo.

O contrato prevê sessão nova, revisão e sequência para evitar reutilização de evidência. Contadores duráveis futuros, boot inibido e persistência privada são especificados, **não implementados**. O candidato compacto tem exemplos máximos de 117 bytes (manual) e 120 bytes (ACK), incluindo LF; somente esses dois exemplos tiveram orçamento exercitado. Não há prova de parser, SRAM ou capacidade do firmware novo.

## Testes executados

Comando final:

```powershell
node --test test/aut2-contract.test.js test/protocol.test.js
```

Resultado: **31 testes aprovados, zero falhas, zero cancelados, zero ignorados**; duração reportada pelo runner: aproximadamente 4,17 segundos neste ambiente. São 20 novos testes AUT-2A e 11 existentes de protocolo/link/simulador/interface em JSDOM. Sem Arduino, MySQL, Ollama ou serviços reais. Não foi executada a suíte integral nem ensaio visual; nenhuma interface foi alterada.

Os testes existentes confirmam a preservação do baseline v1, inclusive o retorno atual ao AUTO por heartbeat. Esse teste continuar passando é evidência de que a AUT-2A **não corrigiu nem substituiu esse comportamento operacional**.

## Cobertura dos cenários AUT-1

“Modelo” abaixo significa somente propriedade da especificação executável, não aprovação de integração/controlador.

| Cenário | Evidência desta entrega | O que continua pendente |
| --- | --- | --- |
| M01–M03 | Estado observado separado de solicitação; rejeição de bloqueio fornecido | Demanda AUTO, igualdade dry/wet e memória de histerese no controlador futuro |
| M04–M05 | Pedido manual explícito após suspensão; confirmação de ON separada; suspensão mantida | Integração e aviso agronômico na UI |
| M06 | Entrada SOIL_WET recusa pedido no modelo | Determinação real de u >= wet em ambos os modos após AUT-2B |
| M07 | Barreira, cancelamento antes do envio e resultado incerto do envio anterior | Bytes em trânsito, tempo e parada no controlador |
| M08–M09 | Agendamento impedido sem replay após retomada; registro abstrato de ocorrência | Diário durável, scheduler real e reinício no mesmo minuto |
| M10–M11 | Reinício/desconexão invalidam evidência sem liberar/repetir pedido | Persistência em disco/controlador e heartbeat real |
| M12–M13 | Condição inválida e bloqueios SENSOR/SOURCE_EMPTY consumidos pelo modelo | Matriz completa de sensores/boias e atribuição de causa real |
| M14 | Barreira vence espera/retomada anterior; canal abstrato de um envio; ID único | Filas distribuídas, revogação e concorrência real |
| M15 | AUTO condicionado, B3 ocupada não duplica; limite de duração | Sensores, deadline monotônico e execução local |
| M16 | Estado/perfil não reconciliados impedem admissão | Reconciliação real de parâmetros/sensores |
| M17 | Retomada só confirmada por ACK aplicado compatível | Protocolo novo, perfil efetivo e controlador |
| M18 | CLIENTE/sem autorização recusados no modelo | Sessão/CSRF/revogação reais permanecem existentes, não reimplementados |

| Testes futuros AUT-1 | Cobertura isolada / pendências |
| --- | --- |
| T01–T03 | Bloqueios fornecidos e duração testados; cálculos/tempo/sensores/histerese novos pendentes |
| T04–T06 | Fila abstrata, ACK pendente/recusado/perdido/atrasado e sessão/revisão/seq testados; canal novo real pendente |
| T07 | Ausência de evento implícito de liberação no modelo; normalização/perfil/ciclo do controlador pendentes |
| T08 | Transições de reinício/conexão testadas; persistência efetiva/heartbeat futuro pendentes |
| T09 | Ocorrência abstrata não repete; diário/scheduler real pendentes |
| T10 | Ordenação/parada versus retomada no modelo; múltiplos usuários/revogação real pendentes |
| T11 | Divergência de referência recusa pedido; aplicação do perfil e contexto do Assistente pendentes |
| T12 | Nova operação manual mantém suspensão no modelo; fim temporal do ciclo pendente |
| T13 | Objeto durável inválido rejeitado; falhas reais de arquivo/banco/log pendentes |
| T14–T15 | Nenhuma alteração de UI/IA; integração/validação específica não executadas |

## Evidências de isolamento

- `git diff --name-only` não listou alterações rastreadas.
- Fontes `src`, `public` e `server.js` verificadas pelo teste: não importam o modelo novo.
- `src/protocol.js` continua exportando VERSION=1.
- Modelos e testes novos estão apenas em `test/`; documentação em `docs/`.
- Nenhum comando de atuação real, porta serial, teste físico, mudança de `.env`, API ou permissão foi realizado. Não houve reinício/encerramento de serviços.

## Limitações, riscos e preparação AUT-2B

Não existe suspensão AUT-2 funcionando no sistema atual. O modelo recebe autorização, perfil/condições e bloqueios como fatos confiáveis: não valida credenciais, não simula hardware e não substitui guardas. Contagem de testes não comprova segurança física.

Antes da AUT-2B: revisar contrato e estratégia de frescor/persistência; fechar negociação, tabelas de razões e fixtures de todos os frames; demonstrar orçamento de memória e gravação do contador de boot com falhas; implementar paridade C++/JS somente após autorização específica. Testar boot/heartbeat, comandos legados, inibição, reset, perfil, ciclo e guardas em computador. Se a estratégia exceder recursos, apresentar alternativa antes de integrar.

AUT-2C–E ainda dependem de persistência/coordenação do backend, falhas reais e interface. Não foi implementada nenhuma delas. Próximo passo depende da aprovação do usuário, sem avanço automático.
