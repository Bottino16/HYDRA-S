(function(scope){
 'use strict';
 const phases={
  SUSPENSION_REQUESTED:['Suspensão solicitada','A intenção foi recebida. A aplicação no controlador ainda não foi confirmada.','pending'],
  SUSPENSION_WAITING:['Suspensão pendente','Aguardando evidência de inibição e das saídas. Não presumir desligamento.','pending'],
  SUSPENSION_CONFIRMED:['Automação suspensa','Inibição e três saídas lógicas OFF confirmadas nesta demonstração.','success'],
  RESUME_REQUESTED:['Retomada solicitada','Uma autorização explícita foi recebida. AUTO ainda não está confirmado.','pending'],
  RESUME_WAITING:['Retomada pendente','Aguardando confirmação do controlador; a intenção não equivale à liberação.','pending'],
  RESUME_CONFIRMED:['Automação ativa','AUTO e política liberada confirmados. Partidas continuam sujeitas às travas.','success'],
  CONTROLLER_UNAVAILABLE:['Comunicação indisponível','Sem evidência atual do controlador. Nenhuma saída pode ser presumida desligada.','unavailable'],
  STATE_UNKNOWN:['Estado desconhecido','Informações insuficientes para confirmar a política atual.','unavailable'],
  STATE_INCONSISTENT:['Política inconsistente','Intenção e evidência divergem. É necessária reconciliação autorizada.','error'],
  PERSISTENCE_UNAVAILABLE:['Persistência indisponível','A gravação não foi comprovada; novas energizações ficam impedidas.','error'],
  SUSPENSION_UNKNOWN:['Suspensão sem confirmação','O resultado do pedido é desconhecido. Isso não comprova OFF.','error'],
  RESUME_UNKNOWN:['Retomada sem confirmação','O resultado é desconhecido. Não apresentar AUTO como liberado.','error']
 };
 const notices={
  AGRONOMIC:['Recomendação agronômica','Irrigação pode não ser recomendada. Uma recomendação não concede autorização nem remove proteções.'],
  SOIL_WET:['Bloqueio obrigatório · SOIL_WET','Solo igual ou acima de wet: acionamento bloqueado pelo controlador. Não há opção para ignorar essa proteção.'],
  SOURCE_EMPTY:['Bloqueio · ausência de água','Origem sem água, quando identificada pelo controlador: bomba afetada impedida. Não inferir volume pelas boias.'],
  SENSOR:['Falha crítica de sensor','Leitura inválida, ausente, vencida ou contraditória: aguardar dados válidos; não substituir por zero.'],
  MAX_TIME:['Limite de ciclo atingido','O limite máximo continua obrigatório. Um novo pedido depende de nova avaliação e dos intervalos.'],
  LINK_LOST:['Comunicação indisponível','Não foi possível confirmar o estado atual. O último estado conhecido pertence ao histórico.'],
  UNAUTHORIZED:['Operação manual não autorizada','Nesta fase, somente MASTER pode operar. A interface não substitui a autorização do backend.'],
  SUSPENSION_UNKNOWN:['Suspensão não confirmada','Pedido registrado sem evidência suficiente. Não há confirmação de desligamento das saídas.'],
  INCOMPATIBLE:['Controlador incompatível','A capacidade de suspensão versionada não foi negociada. Não enviar comandos AUT-2 ao v1.']
 };
 function view(snapshot={},options={}){
  snapshot=snapshot&&typeof snapshot==='object'?snapshot:{};options=options&&typeof options==='object'?options:{};
  const phase=Object.hasOwn(phases,snapshot.phase)?snapshot.phase:'STATE_UNKNOWN';
  let [title,description,tone]=phases[phase];
  const currentSession=typeof snapshot.session==='string'&&/^[a-f0-9]{16}$/.test(snapshot.session);
  let unavailable=phase==='CONTROLLER_UNAVAILABLE'||!currentSession;
  const reportedPumps=Array.isArray(snapshot.pumps)&&snapshot.pumps.length===3?snapshot.pumps:[];
  const pumps=Array.from({length:3},(_,i)=>!unavailable&&typeof reportedPumps[i]==='boolean'?reportedPumps[i]:null);
  const latest=Array.isArray(snapshot.commands)?snapshot.commands.at(-1):null;
  if(phase==='STATE_UNKNOWN'&&snapshot.confirmed==='SUSPENDED'&&snapshot.mode==='MANUAL'&&!unavailable&&pumps.every(p=>typeof p==='boolean')&&pumps.some(Boolean)){
   title='Automação suspensa';description='A política automática permanece suspensa; há saída lógica ligada confirmada. A suspensão não proíbe uma operação manual autorizada.';tone='pending';
  }
  if(phase==='RESUME_CONFIRMED'){
   if(snapshot.confirmed!=='ENABLED'||snapshot.mode!=='AUTO'||unavailable){[title,description,tone]=phases.STATE_UNKNOWN;unavailable=true;pumps.fill(null);}
   else if(latest?.kind==='resume'&&latest.status==='CONFIRMED')title='Automação retomada';
  }
  if(phase==='SUSPENSION_CONFIRMED'&&(snapshot.confirmed!=='SUSPENDED'||snapshot.mode!=='MANUAL'||pumps.some(p=>p!==false))){[title,description,tone]=phases.STATE_INCONSISTENT;}
  if(options.compatibility?.supported===false){title='Controlador incompatível';description='Metadado ilustrativo: versão sem suporte à suspensão. Nenhum comando novo é permitido.';tone='unavailable';pumps.fill(null);}
  if(latest?.status==='REFUSED'){title='Comando recusado';description='A solicitação foi recusada. O motivo detalhado só pode ser exibido quando fornecido pelo serviço.';tone='error';}
  return {title,description,tone,pumps,desired:snapshot.desired==='SUSPENDED'?'Suspender':snapshot.desired==='ENABLED'?'Habilitar':'Sem informação',
   confirmed:snapshot.confirmed==='SUSPENDED'&&snapshot.mode==='MANUAL'&&phase!=='STATE_INCONSISTENT'&&!unavailable?'Suspensa':snapshot.confirmed==='ENABLED'&&snapshot.mode==='AUTO'&&phase==='RESUME_CONFIRMED'&&!unavailable?'Liberada':'Não confirmada',
   mode:!unavailable&&['AUTO','MANUAL'].includes(snapshot.mode)?snapshot.mode:'Sem dados',
   role:options.role==='master'?'MASTER':'CLIENTE',reason:typeof latest?.reason==='string'?latest.reason:null};
 }
 function mount(root,snapshot,options={}){
  const doc=root.ownerDocument,v=view(snapshot,options);root.replaceChildren();
  function node(tag,text,parent,cls){const n=doc.createElement(tag);if(text!==null)n.textContent=text;if(cls)n.className=cls;parent.append(n);return n;}
  const panel=node('section',null,root,'automation-panel');panel.setAttribute('aria-label','Prévia do gerenciamento de automação');panel.dataset.tone=v.tone;
  const top=node('header',null,panel,'automation-header');const identity=node('div',null,top);
  node('p','POLÍTICA DE AUTOMAÇÃO',identity,'eyebrow');node('h2','Uma operação. Estados verificáveis.',identity);
  node('span','PRÉVIA · '+v.role,top,'preview-chip');
  const layout=node('div',null,panel,'automation-layout'),status=node('div',null,layout,'state-panel');
  const icon=node('span','◉',status,'state-orbit');icon.setAttribute('aria-hidden','true');
  const text=node('div',null,status,'state-text');node('p','ESTADO ILUSTRATIVO',text,'eyebrow');
  const live=node('div',null,text);live.setAttribute('role','status');live.setAttribute('aria-live','polite');node('h3',v.title,live);node('p',v.description,live,'state-description');
  const facts=node('dl',null,status,'state-facts');for(const [label,value]of [['Intenção do servidor',v.desired],['Política confirmada',v.confirmed],['Modo informado',v.mode]]){const item=node('div',null,facts);node('dt',label,item);node('dd',value,item);}
  const controls=node('aside',null,layout,'future-actions');node('p','AÇÕES FUTURAS',controls,'eyebrow');node('h3','Controle com confirmação',controls);
  node('p',v.role==='MASTER'?'MASTER: ações preparadas, ainda indisponíveis no funcionamento ativo.':'CLIENTE: somente leitura. Nenhuma nova permissão foi concedida.',controls);
  for(const label of ['Suspender automação e desligar todas','Retomar automação']){const b=node('button',label,controls);b.type='button';b.disabled=true;b.setAttribute('aria-describedby','aut2-unavailable');}
  node('p','Indisponível nesta etapa: protocolo e integração operacional ainda pendentes.',controls,'disabled-note').id='aut2-unavailable';
  const deck=node('div',null,panel,'pump-readings');deck.setAttribute('aria-label','Estados ilustrativos das três bombas');
  ['Captação','Transferência','Irrigação'].forEach((name,i)=>{const card=node('article',null,deck,'pump-reading');node('span','B0'+(i+1),card,'pump-code');node('h3',name,card);node('p',['Rio → Poço','Poço → Caixa','Caixa → Plantação'][i],card,'route');const state=node('strong',v.pumps[i]===null?'Sem dados':v.pumps[i]?'Saída ON · confirmada':'Saída OFF · confirmada',card,'output-state');state.dataset.state=v.pumps[i]===null?'unknown':v.pumps[i]?'on':'off';node('small','Demonstração de estado lógico. Sem medição de vazão.',card);});
  const foot=node('div',null,panel,'panel-foot');node('p','SOIL_WET e demais travas preservados.',foot);node('p',v.reason?'Motivo registrado: '+v.reason:'Sem comandos de bomba nesta prévia.',foot);
  return v;
 }
 const api={view,mount,notices};if(typeof module!=='undefined'&&module.exports)module.exports=api;else scope.HydraAutomationPresentation=api;
})(typeof window!=='undefined'?window:globalThis);
