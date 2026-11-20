# Dashboard 2.0 — protótipo da Central de Monitoramento

**Somente proposta visual independente. Não substitui a Visão Geral. Aguardando avaliação do usuário.**

Tudo é ilustrativo: percentuais, horários, conexão, diagnósticos, eventos e confirmação de saída. Não existe acesso ao backend, autenticação, banco, simulador ou Ollama. Os controles de bombas e modo estão desativados. Firmware continua **NÃO VALIDADO fisicamente**; operação do HYDRA-S permanece exclusivamente em SIMULAÇÃO.

## Conceito e referência

A referência fornecida orientou a paleta aquática, a concentração de informação e a relação entre um circuito central e indicadores periféricos. Não foram copiados seu circuito industrial, gráficos, métricas de eficiência/pressão/vazão ou mensagens da imagem. O HYDRA-S não tem essas medições confirmadas.

A proposta organiza primeiro a condição operacional, depois o percurso da água. Usa azul profundo, ciano, verde para condições positivas, amarelo para avisos e vermelho para comunicação indisponível no exemplo correspondente. Ícones são SVG locais consistentes; não há WebGL, biblioteca nova, fontes remotas ou CDN.

## Seções

1. **Cabeçalho:** Central de Monitoramento, SIMULAÇÃO, estado de conexão e horário explicitamente ilustrativo. Um seletor no topo permite comparar oito cenários locais.
2. **Indicadores:** controlador, conjunto das três bombas, disponibilidade das leituras e alertas/bloqueios. O indicador de bombas distingue saídas ligadas, desligadas e desconhecidas.
3. **Diagnóstico do Sistema:** condição, evidência ilustrativa e orientação de leitura. Não consulta IA. Não afirma defeito físico quando há apenas falta de dados; pedido pendente não vira bomba ligada.
4. **Digital Twin:** cópia estática dos SVGs desktop/tablet/mobile do componente aprovado, incluindo Rio, Poço, Caixa, Plantação, motores, plantas, porcentagens e tubulações. Animações refletem somente o cenário selecionado, não uma telemetria real.
5. **Operação das bombas:** três conjuntos ilustrativos, sem duplicação. Duração e Ligar/Desligar permanecem desativados, assim como AUTO/MANUAL. O disclosure da B03 representa a localização do recurso avançado existente; não envia comandos nem implementa outro conversor.
6. **Sensores e água:** solo em escala relativa, temperatura, umidade do ar e Caixa. Consumo identificado como **ESTIMATIVA**, indisponível sem vazão calibrada; nenhum volume foi fabricado.
7. **Eventos recentes:** apenas três exemplos por cenário, em faixa horizontal no desktop ou lista no celular, sem reproduzir a página completa de histórico.

No celular, indicadores e diagnóstico vêm antes do circuito; o menu é um drawer com overlay, fechamento externo, Escape e retorno de foco. A navegação lateral é uma representação visual: outras áreas não foram conectadas ao protótipo. O tema da prévia não grava preferências e não altera o tema da aplicação operacional.

## Cenários interativos

- Irrigação em andamento: B03 ligada por confirmação **ilustrativa**, tubulação e gotas ativas.
- Operação normal: três saídas desligadas, sem inferir falta de água ou falha.
- Caixa abaixo do mínimo: B03 desligada, causa de bloqueio explicitamente fornecida pelo exemplo.
- Solo acima do limiar: comparação entre 65 e um limite **ilustrativo** de 40; não é recomendação universal agronômica.
- Leitura de solo ausente: “Sem dados”, sem atribuir causa física nem converter ausência em zero.
- Comando pendente: pedido ilustrativo, B03 ainda desligada, sem inventar motivo de espera.
- Controlador desconectado: todas as leituras e saídas desconhecidas, sem inferir causa da desconexão.
- Telemetria vencida: remove os valores atuais e não mantém o último número como leitura válida.

Poço e Caixa ajustam a altura virtual conforme os percentuais dos exemplos, seguindo a apresentação existente. O Rio é uma ilustração conceitual, sem equivalência de volume. Plantas não indicam saúde ou crescimento medidos. Os efeitos respeitam `prefers-reduced-motion`; sem movimento, os estados continuam legíveis.

## Comparação com a Visão Geral atual

| Aspecto | Tela operacional atual | Protótipo Dashboard 2.0 |
|---|---|---|
| Primeira leitura | Telemetria ambiental e circuito | Condição do controlador, bombas, sensores e alertas |
| Diagnóstico | Avisos e feedback distribuídos | Área dedicada com condição e explicação |
| Digital Twin | Componente operacional aprovado | Mesma geometria em snapshot isolado |
| Bombas | Comandos reais autenticados sob ACK/travas | Representação dos controles, todos inativos |
| Sensores | Telemetria real do simulador | Conjunto lateral/inferior com exemplos claros |
| Eventos | Página própria e atualizações existentes | Síntese visual de três acontecimentos ilustrativos |
| Menu | Sidebar Premium V2 funcional | Representação visual com drawer de prévia |

Referência visual da versão operacional antes desta proposta: [captura DEMO-1](../../evidencias-demo-1/03-irrigacao.jpg). Nenhuma captura anterior foi apresentada como um novo ensaio operacional.

## Integração futura sugerida — não executada

| Componente | Fonte atual verificada | Cuidado necessário |
|---|---|---|
| Fonte e conexão | `GET /api/estado`, evento `estado_sistema`, `simulate`, `source`, `connected` | Desconexão do socket também invalida a apresentação; não presumir estado físico |
| Última atualização | `receivedAt` e validade `dataStaleMs` do serviço | Mostrar horário só quando há uma referência válida; distinguir leitura histórica de atual |
| Percentuais | `rio`, `poco`, `caixa`, `solo` | Valores finitos e recentes; null permanece “Sem dados”; zero válido não é ausência |
| Saídas | `pumps[0..2]`, modo `modo`, ACK do caminho existente | Nenhuma indicação ligada no clique; não duplicar listeners nem comandos |
| Sensores | `solo`, `temperatura`, `umidade_ar`, `caixa`, `boias` e máscara `alertas` | Disponibilidade não comprova calibração ou funcionamento físico validado |
| Bloqueios | Motivos/erros do comando existente, máscara de alertas e condições confirmadas | Uma máscara global não basta para atribuir toda causa a uma bomba específica |
| Pendência | Fluxo existente do pedido/ACK e estado confirmado | Não confundir pedido aceito/em fila com partida efetiva; sem motivo disponível, informar a limitação |
| Eventos | Evento `evento` e consulta autenticada `/api/eventos` | Pequeno recorte e deduplicação; preservar a página de histórico e seus filtros |
| Estimativa de água | Acionamentos e configuração de vazões existentes | Ausência de calibração implica estimativa indisponível, nunca volume inventado |

O snapshot atual não expõe todos os motivos detalhados por bomba nem todos os limiares vigentes em cada frame. Portanto, **não basta comparar um percentual arbitrário para anunciar uma causa**. Antes da integração, mapear o que o frontend já conhece do comando e o que a API realmente informa. Qualquer necessidade de novo contrato/backend exige aprovação separada. Não consultar Ollama para concluir diagnósticos determinísticos básicos.

A futura integração deve reutilizar a autenticação/CSRF, permissões MASTER/CLIENTE, comandos, filas, ACK e renderização existentes. Não copiar os estados mockados para a aplicação. Não recriar o controlador ou suas regras dentro do frontend.

## Arquivos e isolamento

- `index.html`: estrutura e CSP, com `connect-src 'none'` e formulários proibidos.
- `dashboard.css`: componentes, temas, seis larguras e movimento reduzido.
- `dashboard.js`: exemplos, apresentação, seletor de cenários, tema e drawer locais.
- `twin-art.js`: snapshot dos três SVGs montados a partir de `public/digital-twin.js`, no estado de código `c0d6f21`. Inclui somente marcação visual, sem código operacional.
- `check-prototype.cjs`: seis testes determinísticos de isolamento, estados e navegação.
- `capturas/`: evidências reais do navegador e medidas de responsividade.

Todos os arquivos novos estão nesta pasta de documentação, fora de `public/`. Nenhum arquivo operacional foi modificado. Nenhum segredo/configuração de ambiente foi copiado. Os servidores existentes nas portas 3000 e 3101 não foram reiniciados ou encerrados. Somente um servidor estático temporário em 127.0.0.1:3103 foi usado para a revisão e encerrado após as capturas.

## Abrir e avaliar

Abra `index.html` no navegador a partir desta pasta. Os assets são locais e não requerem instalação de dependências para a apresentação. Se preferir uma prévia HTTP, na raiz do projeto execute:

```powershell
python -m http.server 3103 --bind 127.0.0.1 --directory docs/prototipos/dashboard-2
```

Abra **http://127.0.0.1:3103/**. Esse comando serve somente o protótipo em loopback, sem iniciar o HYDRA-S nem expor a raiz do projeto. Use Ctrl+C no terminal dessa prévia para encerrar. Não substitua servidores existentes.

Roteiro:

1. Compare a composição desktop com a captura da Visão Geral atual.
2. No seletor do topo, alterne os oito cenários e observe diagnóstico, números, bombas, tubulação e eventos.
3. Em desconexão/vencimento, confira “Sem dados”, saídas desconhecidas e ausência de animação ligada.
4. Em pendência, confira B03 desligada. Em irrigação, confira o estado explicitamente ilustrativo.
5. No celular, abra o menu, feche pelo overlay e por Escape; use Tab para observar o foco.
6. Alterne o tema pelo menu. Os comandos permanecem inativos em qualquer tema/cenário.
7. Avalie hierarquia, densidade, legibilidade e posicionamento antes de aprovar uma integração.

## Testes e capturas

```powershell
node --check docs/prototipos/dashboard-2/dashboard.js
node --test --test-concurrency=1 docs/prototipos/dashboard-2/check-prototype.cjs test/water-experience.test.js test/environment-v5.test.js test/ui-navigation.test.js
```

**28 testes aprovados, zero falhas**, em 14,157 s. Seis testes são específicos do protótipo; os demais cobrem Water Experience, Análise Ambiental V5 e navegação existente. Testes não substituem validação visual. A suíte completa não foi repetida, pois nenhum arquivo da aplicação foi alterado.

Revisão real no navegador integrado, cenário de irrigação:

| Viewport | Largura de conteúdo | Cena ativa | Cartões dentro da tela |
|---:|---:|---|---|
| 360 px | 345 px | Mobile | Sim |
| 390 px | 375 px | Mobile | Sim |
| 768 px | 753 px | Tablet | Sim |
| 1024 px | 1009 px | Tablet | Sim |
| 1440 px | 1425 px | Desktop | Sim |
| 1920 px | 1905 px | Desktop | Sim |

Sem rolagem horizontal nas larguras verificadas. Drawer/Escape/retorno de foco exercitados em 360 px; bloqueio, desconexão e pendência conferidos no navegador; temas claro e escuro revisados no desktop. Nenhum erro de console foi capturado. Dados brutos de layout: `capturas/responsividade.json`.

Capturas principais: [desktop](capturas/desktop-1440.jpg), [desktop completo](capturas/desktop-completo.jpg), [mobile completo](capturas/mobile-390-completo.jpg), [detalhe do diagnóstico mobile](capturas/mobile-diagnostico.jpg), [tablet](capturas/tablet-768.jpg), [tema claro](capturas/desktop-claro.jpg) e [desconectado](capturas/desktop-desconectado.jpg).

Limitações: revisão em emulação de viewport, sem aparelhos físicos/teclado virtual; movimento reduzido conferido no CSS/teste, sem emulação da preferência do SO; nenhuma integração operacional, avaliação agronômica real ou chamada ao Ollama. O navegador integrado bloqueou a abertura `file://` pela política de URL; o bloqueio não foi contornado. A abertura manual do arquivo depende do navegador escolhido pelo usuário; a alternativa HTTP acima foi verificada.

**Não foi feito push ou deploy do protótipo. A integração do Dashboard 2.0 depende de aprovação visual posterior.**
