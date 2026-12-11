# Acesso temporário com ngrok — somente SIMULAÇÃO

Pré-requisitos: dependências do projeto, conta MASTER segura e agente ngrok autenticado no Windows. Configure o authtoken somente no agente, fora do repositório; não o envie no chat. Obtenha o domínio fixo no painel da sua conta ngrok.

Na raiz do projeto, em PowerShell:

```powershell
.\scripts\start-hydra.ps1 -Domain https://SEU-DOMINIO.ngrok-free.app
```

O script inicia uma instância própria na porta 3000 em loopback, verifica SIMULAÇÃO, autenticação, origem restrita e arquivos internos. Pede `PUBLICAR` antes de iniciar o túnel. Não use essa confirmação até autorizar a publicação. Se a porta estiver ocupada, não encerra o outro servidor; escolha `-Port 3102` ou encerre sua instância anterior conscientemente.

As substituições são apenas do processo: `SIMULATE=true`, `HOST=127.0.0.1`, `APP_ORIGIN=<domínio HTTPS>`, `COOKIE_SECURE=true`, `HYDRA_NGROK=true`, `RESERVOIR_MONITOR_MODE=off`. O `.env` real permanece intacto. Banco e provedor do assistente mantêm a configuração existente. Ollama não é exposto diretamente.

Abra o endereço HTTPS exibido, terminando em `/login.html`, nos dispositivos. Use contas já autorizadas; CLIENTE não ganha comandos de bomba. Se aparecer a página intermediária do ngrok, confirme a visita no navegador. Teste login, atualização de sensores simulados, chat, logout e dois dispositivos. Validação externa e estabilidade de SSE/WebSocket só podem ser confirmadas com o túnel autorizado e aberto.

Cookies HttpOnly/SameSite=Strict são preservados, com Secure no túnel. Express confia apenas no proxy loopback; API e Socket.io permitem somente a origem HTTPS configurada, sem CORS aberto. O acesso operacional via localhost não deve ser misturado com a sessão HTTPS dessa instância. Usa-se `ngrok http <loopback> --url <domínio> --inspect=false`; o token não aparece nos argumentos e a inspeção de tráfego do agente fica desativada.

Para encerrar, Ctrl+C no mesmo terminal. O script encerra somente o agente ngrok que criou e sua instância do HYDRA-S; não encerra Ollama, MySQL ou outros servidores. Evite finalizar à força o terminal/processo, pois isso pode impedir a limpeza.

Execução somente local, sem ngrok:

```powershell
.\scripts\start-hydra.ps1 -Local
```

Abra `http://localhost:3000/login.html`. Esta opção também força SIMULAÇÃO e não abre túnel. O comando antigo `npm start` continua disponível com a configuração normal do `.env`.

Não é hospedagem permanente: o notebook e o terminal precisam permanecer ligados. Sessões continuam em memória. Nenhuma validação física do firmware foi realizada.
