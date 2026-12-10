# Condições para ativar a automação AUT-2 — ainda não autorizadas

Data: 02/12/2026. Resultado da AUT-2E: apresentação isolada, sem habilitação operacional. Decisões D01–D08 preservadas. SIMULAÇÃO; firmware NÃO VALIDADO fisicamente.

## Matriz verificável de liberação

| Requisito | Evidência atual / origem | Falta demonstrar | Critério de aprovação |
| --- | --- | --- | --- |
| Protocolo versionado e negociação | `src/protocol.js` continua v1; AUT-2A descreve candidato; `test/support/aut2-transport.js` só troca objetos locais | Parser/envelope, capacidades, sessão/correlação e tamanhos para todos os frames | Par incompatível nunca energiza AUT-2; nenhuma adaptação silenciosa do v1; testes de corrupção/duplicidade/overflow |
| Política e frescor duráveis no controlador | Wrapper C++ em `firmware/tests/support/Aut2Control.h` inicia bloqueado; contadores de fixtures não são duráveis | Boot/conexão persistidos, integridade, atualização interrompida, desgaste e esgotamento | Reinício não reutiliza autorização; falha de persistência mantém bloqueio; nenhuma liberação por heartbeat |
| Recuperação e heartbeat | AUT-2D testa prazos/reinícios em computador | Integração com scheduler de tick, lease de transporte e firmware completo compatível | Perda de ACK/estado/heartbeat gera desconhecido, não OFF; nenhuma partida antiga é repetida |
| Backup antigo/antirollback | Store detecta regressão frente ao que a instância já conhece | Âncora independente entre processos/restauração completa e recuperação assistida | Backup antigo internamente válido não pode liberar AUTO; sem apagar histórico para recuperar |
| Compatibilidade de ponta a ponta | Componentes isolados AUT-2B/C/D e paridade nos cenários exercitados | Todas as origens REST/socket/DEMO/scheduler/ação humana do Assistente no mesmo coordenador | Nenhuma origem contorna a barreira; IA não gera autorização/acionamento autônomo |
| Relógios e 32 bits | Adaptador JS isolado corrigido; motores operacionais preservados | Padronização autorizada do runtime, saltos civis, pausas longas, origem de timestamps, hipóteses de amostragem | Mesmas guardas/ciclos/cooldowns antes/depois do wrap nas linhas de tempo suportadas; limites explicitados |
| Confirmações de modo, suspensão e saídas | Snapshots do coordenador e ACKs locais em testes | Evidência confiável da versão integrada, validade temporal e perfil aplicado | Intenção/persistência/ACK/saída separados; nada fica verde por clique ou HTTP 200 |
| Perfil operacional único | Contrato AUT-1/D05 | Aplicação confirmada da referência + dry/wet; consistência AUTO/scheduler/Assistente | Seleção pessoal não muda o controlador; mudança de perfil não libera pedido cancelado |
| Agendamento condicionado | Contrato/recusa no coordenador; adaptador local não implementa execução agendada | Demanda automática no controlador com deadline e ocorrência durável | MANUAL/suspensão impedem partida; sem replay, prolongamento ou duplicação de ciclo |
| Motivos e capacidades na apresentação | AUT-2E usa motivos genéricos existentes e exemplos rotulados | DTO para distinguir incompatibilidade v1/desconexão e motivos específicos de controlador | A UI não deduz SOIL_WET/água/sensor só de máscara/recusa genérica; versão/suporte têm origem comprovada |
| Sessão/CSRF/MASTER | Backend atual e regressões preservados | Integração de contexto confiável ao novo fluxo, sem campos de autorização do navegador | CLIENTE continua sem operação; sessão revogada/CSRF inválido recusam antes de envio |
| Testes de integração completos | Suítes determinísticas/emulação selecionadas | Falhas combinadas, carga, múltiplos clientes e percurso completo com adaptadores compatíveis | Nenhuma divergência crítica aberta; métricas observadas sem prometer tempo físico de parada |
| Responsividade e acessibilidade | Markup/CSS e testes JSDOM AUT-2E | Inspeção visual real, teclado e leitor de tela | 360/390/768/1024/1440/1920, dois temas, zoom; sem sobreposição, foco perdido ou controles cortados |
| Reversão segura | Planejamento AUT-2 | Pares de versões, backup de política e procedimento testado em computador | Reversão não apaga suspensão/diário nem volta a declarar v1 seguro; versão desconhecida não autoriza partida |

Todos os requisitos permanecem pendentes de integração/validação completa. A presença de classes ou uma tela renderizada não os aprova automaticamente.

## Próxima etapa proposta — aprovação separada

**INT-AUT-1: fechar o contrato de integração, ainda sem ativar o painel.**

1. Definir mensagens/capacidades, correlação, versão, perfil e motivos mínimos que faltam.
2. Definir a estratégia durável de boot/antirollback, falhas, recursos e recuperação de lock, sem prometer garantia que o armazenamento atual não oferece.
3. Determinar exatamente quais motores/transportes e relógios precisam mudar e quais testes provarão equivalência.
4. Entregar contrato fechado, matriz de compatibilidade, orçamento de recursos e plano de reversão para revisão.

Critério de aprovação dessa próxima etapa: não haver decisão implícita sobre boot, sessão, perda de heartbeat, perfil ou autorização; nenhuma dependência crítica escondida atrás de um mock. Mudanças de firmware/protocolo operacional e integração de UI só poderão ocorrer com nova autorização específica.

A ativação futura deve ser progressiva, primeiro em testes isolados sem cargas/hardware. Arduino físico terá aprovação e validação próprias. Nenhum trabalho INT-AUT-1 foi iniciado nesta AUT-2E.
