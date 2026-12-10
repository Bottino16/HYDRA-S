# Modo MANUAL integrado — apresentação do HYDRA-S

09/12/2026. Somente software e SIMULAÇÃO. Firmware atualizado no repositório, compilado/emulado, **não gravado nem validado fisicamente**. Sem mudança de pinagem, .env real, banco, staging, commits ou publicação.

## Funcionamento implementado

- Inicialização do controlador em MANUAL, três saídas OFF, sem restaurar pedidos antigos. O estado AUTO nunca é restaurado após reinício.
- MANUAL suspende decisões automáticas e impede agendamentos. A ocorrência no horário é registrada como bloqueada, sem execução atrasada após retomada.
- MASTER solicita B01, B02 ou B03 individualmente, com duração limitada e todas as travas. CLIENTE continua somente leitura operacional.
- Desligar interrompe o ciclo sem esperar a duração total. Partidas ainda não transmitidas são canceladas; OFF tem prioridade sobre a fila normal. Um frame já transmitido não é interrompido byte a byte: aguarda ACK/timeout antes do próximo frame.
- Uma parada cancela intenções de bombas ainda esperando partida; outras saídas já ativas em MANUAL continuam sujeitas às próprias proteções. Na transição de AUTO para MANUAL, o comando global existente desliga todas as saídas.
- Perda de heartbeat cancela pedidos e leva a MANUAL/OFF, inclusive se antes estava em AUTO. Voltar a receber heartbeat não retoma AUTO nem pedidos.
- Backend em inicialização/reconexão reconcilia MANUAL com ACK antes de permitir novo acionamento. Só uma solicitação explícita do MASTER habilita AUTO.
- Parada de emergência pelo MASTER: inibição imediata de novos pedidos no backend, cancelamento de fila e solicitação global MANUAL/OFF. O texto só confirma desligamento após ACK coerente. Reativação pelo MASTER em AUTO.
- Timeout de ACK torna o estado desconhecido; ACK de comando encerrado não atualiza saídas. NACK continua recusa explícita, com motivo em português.

Não há garantia de parada elétrica instantânea. Na falha de comunicação, não presumir estado físico; a proteção local por heartbeat tem prazo próprio de 10 s. Software não substitui isolamento elétrico.

### Persistência conservadora

A suspensão sobrevive a reinícios pelo padrão conservador MANUAL, não por salvar/restaurar AUTO ou comandos ON em EEPROM. Nenhuma gravação nova de EEPROM foi implementada. Depois de reiniciar, o MASTER precisa autorizar AUTO novamente. Não se trata da integração completa do journal/épocas/política AUT-2/INT-AUT.

A marca de emergência do backend pertence à instância em memória; não é um journal durável de emergência. Reinício exige reconciliação MANUAL/OFF e não restaura acionamentos, mas não conserva o motivo específico de emergência como política persistente. Uma política de emergência durável completa continua dependente de implementação/autorização posterior.

### Agendamento em AUTO

O protocolo v1 só aceita pedido individual de bomba em MANUAL. Preservado esse caminho: uma ocorrência elegível, admitida em AUTO explicitamente autorizado, passa para MANUAL para executar o ciclo existente e **permanece em MANUAL ao terminar**. Não há retorno automático escondido ao AUTO. Portanto, uma sequência de agendamentos automáticos sem nova autorização não está habilitada por esta solução mínima. A integração mais ampla do agendamento à política AUT-2 continua posterior; não foi criado comando serial novo para contornar a restrição.

## B03: investigação e limites

Não foi localizado no estado atual um relatório L-1 específico que demonstrasse uma única causa histórica L-2. Há referências documentais à pendência, mas elas não permitem reconstruir a captura original. A análise e os testes atuais confirmaram:

1. B03 recebe `pump`, id 3, pelo mesmo fluxo protegido de B01/B02; liga e desliga por ACK/telemetria na simulação e na emulação do sketch.
2. Solo igual/acima de `wet` gera SOIL_WET/código 9. No cenário normal, solo inicial 42% e wet inicial 40% explicam uma recusa legítima. Perfis/limiares previamente aplicados também podem alterar o valor efetivo; nenhum percentual é um ideal agronômico universal.
3. Entre dry e wet, o pedido MANUAL é permitido se as demais condições forem válidas. AUTO depende da histerese; ela não é confundida com autorização de comando manual.
4. Caixa abaixo da mínima, sensor inválido/contraditório/vencido, DHT inválido, cooldown, limite de duração/concorrência e intervalo entre partidas continuam bloqueando/interrompendo.
5. Uma falha que interrompia uma saída podia deixar a intenção manual armazenada. Agora ela é cancelada: recuperar o sensor não religa por intenção antiga.

O painel mostra o `wet` conhecido pelo backend (padrão do build, atualizado por ACK de limiares), o motivo recebido e o estado confirmado. Não adiciona campo fictício de diagnóstico ao frame v1. A validação no navegador demonstrou B03 ligada e desligada antes da duração solicitada, com telemetria atualizando solo/Caixa. Isso não comprova acionamento físico nem que todas as manifestações históricas L-2 tenham a mesma causa.

## Comunicação e Arduino

O firmware operacional continua protocolo v1/9600 baud e pinagem anterior. O anúncio de boot inclui `manualSafe:true`, indicando o comportamento de software desta revisão. Não é assinatura/autenticação nem prova de validação física. Backend físico bloqueia comandos se não recebeu essa identificação; não tratar uma placa com firmware antigo como se tivesse a nova regra.

A política de inicialização/heartbeat foi atualizada em `Control.h` e no espelho JavaScript. O parser de comandos e o envelope/checksum v1 não foram substituídos por AUT-2. Telemetria, sensores, cinco boias, DHT, solo e ACK continuam no loop operacional. Limites, polaridades e pinos não mudaram.

O protocolo v1 ainda não oferece todas as garantias de época/sessão persistida e rejeição de bytes antigos através de um reboot que estão planejadas em INT-AUT. Backend cancela sua fila por geração e não reenvia comandos, mas não se declara prova de ausência de bytes antigos em todos os buffers USB físicos. Isso permanece bloqueio para validação física e integração operacional ampliada.

O observador de dois reservatórios permanece separado, somente receptor/TX do sketch observador, com perfil físico bloqueado. Na mesma placa Uno não rodam dois sketches ao mesmo tempo. O sketch observador não executa estas proteções operacionais. A maquete com duas bombas físicas e B01/Rio ilustrativos ainda exige revisão específica de firmware/montagem; não ligar a representação lógica B01 a uma saída física por suposição.

Não houve COM física, upload, relés, alteração elétrica ou ativação INT-AUT-3. A cópia anterior em `firmware/archive/v1-source-2026-12-07` permanece intacta, identificando o código anterior a esta revisão.

## Como iniciar e demonstrar em SIMULAÇÃO

Não reinicie um servidor com dados em memória sem estar ciente de que as contas/histórico temporários serão perdidos. Nenhum servidor existente foi reiniciado por esta entrega. Encerre sua instância habitual conscientemente antes de usar a mesma porta, ou escolha outra porta e ajuste APP_ORIGIN de forma correspondente.

No PowerShell, na pasta do projeto, defina somente o ambiente desta sessão:

```powershell
Set-Location 'C:\Users\felip\OneDrive\Desktop\HYDRA-S'
$env:SIMULATE = 'true'
$env:DB_MODE = 'memory'
$env:RESERVOIR_MONITOR_MODE = 'off'
$env:HOST = '127.0.0.1'
$env:PORT = '3000'
$env:APP_ORIGIN = 'http://localhost:3000'
npm start
```

Use as credenciais MASTER seguras já configuradas localmente. O seed do modo memória exige ADMIN_USER/ADMIN_PASSWORD no ambiente e não abre automaticamente o prompt interativo. Se faltarem, antes de `npm start`, defina-as somente nesta sessão, sem ecoar a senha:

```powershell
$env:ADMIN_USER = Read-Host 'Usuário MASTER para esta execução'
$manualSenha = Read-Host 'Senha forte do MASTER' -AsSecureString
$env:ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $manualSenha).Password
Remove-Variable manualSenha
```

Não use conta/senha de teste da suíte, nem publique o segredo da sessão. O ambiente exige SESSION_SECRET seguro; se não estiver configurado, é possível gerá-lo apenas no processo do terminal, sem exibir o valor:

```powershell
$env:SESSION_SECRET = node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

Não é necessário regravar o .env para essas instruções. As credenciais e o segredo ainda existem na memória do processo; encerre esse terminal após o ensaio se tiver definido valores temporários nele.

Abra **http://localhost:3000/login.html** e entre como MASTER:

1. Confirme selo SIMULAÇÃO, telemetria recente, modo MANUAL e três saídas desligadas. Aguarde os 5 s iniciais de retenção.
2. Use os controles atuais. Solicite B01 por 4–10 s e desligue antes do fim. Observe estado confirmado, diagnóstico, histórico e movimento do circuito virtual.
3. Faça o mesmo com B02. Respeite uma saída simultânea, 2 s entre partidas e 30 s entre ciclos da mesma bomba. Uma recusa não deve ser contornada.
4. Para B03, confirme Caixa com água, sensores válidos e solo abaixo do wet exibido. Se necessário para um ensaio explicitamente virtual, utilize o cenário existente **Solo seco** em Configurações; isso altera o simulador, não é leitura física. Solicite e interrompa a B03. Acima do wet, confira a mensagem SOIL_WET.
5. Em MANUAL, a telemetria continua e o agendamento não assume o controle. Não use o sequenciador de demonstração para validar este modo manual: são recursos diferentes.
6. Teste a parada de emergência apenas na simulação. Confira ACK/OFF e bloqueio de nova partida. Para reativar, o MASTER seleciona AUTO, sabendo que ele poderá iniciar por demanda segura; depois selecione MANUAL para seguir com operação manual.
7. Ao terminar, confirme saídas desligadas, encerre a sessão web e use Ctrl+C no terminal do servidor. Em DB_MODE=memory, dados da execução não sobrevivem ao encerramento.

O Ollama/Assistente permanece com a configuração atual. Não é necessário carregar o modelo para provar comandos manuais; a avaliação real da IA continua pendente conforme relatórios anteriores.

## Inspeção visual realizada

Prévia temporária separada, em loopback, DB memory e conta aleatória descartável; sem .env alterado. Instância encerrada ao final, sem tocar no servidor do usuário. A primeira prévia foi substituída por outra com APP_ORIGIN coerente com sua porta efêmera após o teste detectar a recusa CSRF de origem; a proteção não foi relaxada.

Inspeção no navegador em 1440 px, 768 px e 360 px: controles atuais, estado MANUAL, ajuda sobre SOIL_WET, foco de teclado, temas escuro/claro e ausência de rolagem horizontal nas medições 360/768. No desktop, B01 e B03 receberam confirmação real do simulador e depois parada pelo botão; B03 foi interrompida antes dos 15 s solicitados. A inspeção não certifica todos os aparelhos/teclados virtuais. Capturas foram exibidas na sessão, sem pacote de imagens versionado.

## Resultado dos testes e arquivos

Consulte `docs/RELATORIO-MANUAL-TCC.md` para a contagem final, arquivos efetivamente alterados, ajustes justificados dos testes anteriores e comparação SHA-256 com o estado inicial. Este documento é o roteiro de funcionamento e avaliação; não autoriza ensaio físico.
