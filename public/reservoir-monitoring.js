// MON-HW-1: apresentação e calibração complementar. Não acessa comandos de bombas.
(()=>{
 if(window.HydraReservoirUI)return;
 const ids=['poco','caixa'],names={poco:'Poço',caixa:'Caixa d’água'};
 const text=(tag,value,parent,cls)=>{const el=document.createElement(tag);if(value!==undefined)el.textContent=value;if(cls)el.className=cls;parent?.append(el);return el;};
 const numeric=x=>typeof x==='number'&&Number.isFinite(x);
 window.HydraReservoirUI={attach({session,tanks,digitalTwin,metricCards,state,observerPreview=null}){
  // MON-HW-5: injeção explícita somente em harness, nunca escolhida por query/env.
  const preview=typeof observerPreview==='function';let dtoSeenAt=0;
  const master=!preview&&session.usuario.nivel==='master',storageKey='hydra.reservoir.units.'+session.usuario.id;
  let preferences={poco:'percent',caixa:'percent'},dto=null,config=null,busy=false,dirty=false,disposed=false,formBusy=false;
  try{const saved=JSON.parse(localStorage.getItem(storageKey));for(const id of ids)if(['percent','litres'].includes(saved?.[id]))preferences[id]=saved[id];}catch{}
  const root=document.querySelector('#settings-section .settings-grid')||document.querySelector('#settings-section .section-content');
  const card=text('section',undefined,root,'settings-card settings-reservoirs');card.id='reservoir-settings';
  const heading=text('header',undefined,card,'settings-card-heading');text('span','≈',heading,'settings-icon');const title=text('div',undefined,heading);text('span','MONITORAMENTO COMPLEMENTAR',title,'hydra-eyebrow');text('h3','Monitoramento dos Reservatórios',title);text('p','Preferências visuais e calibração, sem alterar a automação.',title);
  text('p','Rio: 50% SIMULADO e ilustrativo. não comprova disponibilidade de água na origem da B01 física.',card,'settings-note');
  const status=text('p','Carregando configuração…',card,'settings-feedback');status.setAttribute('role','status');
  const connection=text('p','Monitoramento observador: desativado',card,'settings-note');connection.setAttribute('role','status');
  const serialDetails=text('details',undefined,card,'reservoir-serial');serialDetails.hidden=!master;text('summary','Conexão observadora · MASTER',serialDetails);
  text('p','Abertura explícita; pode reiniciar a placa por USB. Somente após revisão técnica e com cargas de potência isoladas. O programa observador substitui o anterior e não executa as proteções operacionais das bombas.',serialDetails,'settings-note');
  const portLabel=text('label','Porta autorizada pelo responsável técnico',serialDetails,'settings-field'),port=text('input',undefined,portLabel);port.type='text';port.placeholder='COM…';port.maxLength=7;port.autocomplete='off';port.setAttribute('aria-label','Porta serial observadora');
  const connect=text('button','Conectar monitoramento',serialDetails,'btn btn-primary'),disconnect=text('button','Desconectar monitoramento',serialDetails,'btn btn-outline');connect.type=disconnect.type='button';connect.disabled=true;
  let connectionBusy=false;
  async function changeConnection(action){
   if(!master||connectionBusy||preview)return;
   if(action==='connect'&&!window.confirm('O responsável técnico aprovou a montagem, a pinagem e o isolamento das cargas? Abrir a porta pode reiniciar o Arduino. Continuar somente com essa aprovação.'))return;
   connectionBusy=true;connect.disabled=disconnect.disabled=true;
   try{const body=action==='connect'?{action,port:port.value.trim(),confirmUsbReset:true}:{action};const r=await window.sdaRequest('/api/reservatorios/conexao',{method:'POST',body:JSON.stringify(body)}),data=await r.json();if(!r.ok)throw Error(data.mensagem||'Conexão não realizada.');status.textContent=action==='connect'?'Aguardando identidade e amostras válidas; nenhum comando enviado.':'Monitoramento desconectado.';await refresh();}
   catch(error){status.textContent=error.message;}finally{connectionBusy=false;disconnect.disabled=false;connect.disabled=!dto?.observer?.selected||!dto?.observer?.profileReady;}
  }
  connect.addEventListener('click',()=>changeConnection('connect'));disconnect.addEventListener('click',()=>changeConnection('disconnect'));
  const controls={},selectors={},referenceNotes={};
  const descriptions={sensorId:'Sensor associado',model:'Modelo do sensor (a confirmar)',orientation:'Orientação',emptyMm:'Distância de vazio (mm)',fullMm:'Distância de cheio (mm)',minMm:'Mínimo válido do sensor (mm)',maxMm:'Máximo válido do sensor (mm)',capacityL:'Capacidade útil aferida (L)',usefulHeightMm:'Altura útil calibrada (mm)',geometry:'Conversão volumétrica'};
  for(const [index,id]of ids.entries()){
   const group=text('section',undefined,card,'reservoir-config');text('h4',names[id],group);
   referenceNotes[id]=text('p','Capacidade de referência: aguardando configuração. Calibração física pendente.',group,'settings-note');referenceNotes[id].dataset.reservoirReference=id;
   const label=text('label','Exibir neste navegador',group,'settings-field'),select=text('select',undefined,label);select.setAttribute('aria-label','Unidade de '+names[id]);
   for(const [value,caption]of [['percent','Porcentagem (%)'],['litres','Litros (L)']]){const o=text('option',caption,select);o.value=value;}select.value=preferences[id];selectors[id]=select;
   select.addEventListener('change',()=>{preferences[id]=select.value;try{localStorage.setItem(storageKey,JSON.stringify(preferences));status.textContent='Preferência visual salva neste navegador, por conta.';}catch{status.textContent='Preferência temporária; armazenamento local indisponível.';}if(dirty)status.textContent+=' Calibração com alterações não salvas.';apply();});
   const details=text('details',undefined,group);details.hidden=!master;text('summary','Calibração técnica · MASTER',details);
   text('p','A referência geométrica do projeto não preenche a calibração. Confirme capacidade útil, distâncias de vazio/cheio, orientação e faixa do sensor antes de usar dados físicos. Medidas não comandam bombas.',details,'settings-note');
   const fields=text('div',undefined,details,'reservoir-fields');controls[id]={};
   for(const [key,caption]of Object.entries(descriptions)){
    const field=text('label',caption,fields,'settings-field');let input;
    if(['orientation','geometry'].includes(key)){
     input=text('select',undefined,field);const options=key==='orientation'?[['','Não confirmada'],['above_down','Acima da água · vertical para baixo']]:[['none','Sem conversão'],['constant','Seção transversal constante'],['points','Pontos de altura/volume']];
     for(const [v,t]of options){const o=text('option',t,input);o.value=v;}
    }else{input=text('input',undefined,field);input.type=['sensorId','model'].includes(key)?'text':'number';if(input.type==='number'){input.min='0';input.step='any';}else input.maxLength=80;}
    input.dataset.field=key;input.disabled=true;input.setAttribute('aria-label',caption+' — '+names[id]);controls[id][key]=input;
    input.addEventListener('input',()=>{dirty=true;status.textContent='Alterações de calibração não salvas.';});input.addEventListener('change',()=>{dirty=true;status.textContent='Alterações de calibração não salvas.';});
   }
   const pLabel=text('label','Pontos calibrados (JSON: heightMm e litres)',details,'settings-field'),points=text('textarea',undefined,pLabel);points.rows=3;points.maxLength=4000;points.disabled=true;controls[id].points=points;points.setAttribute('aria-label','Pontos calibrados — '+names[id]);points.addEventListener('input',()=>{dirty=true;status.textContent='Alterações de calibração não salvas.';});
   const source=text('p','SIMULAÇÃO / aguardando leituras',tanks[index+1].card,'reservoir-origin');source.dataset.monitorId=id;
  }
  const riverLabel=text('p','SIMULADO · 50% ilustrativos; não libera bombas físicas',tanks[0].card,'reservoir-origin');riverLabel.dataset.monitorId='rio';
  const summary=text('div',undefined,undefined,'reservoir-monitor-summary');summary.setAttribute('aria-label','Origem e validade dos níveis');document.querySelector('.dt-scene-wrap')?.append(summary);
  const summaries={};for(const id of ids)summaries[id]=text('p',names[id]+': aguardando dados',summary);
  const save=text('button','Salvar calibração',card,'btn btn-primary');save.type='button';save.disabled=true;save.hidden=!master;
  const reload=text('button','Recarregar calibração',card,'btn btn-outline');reload.type='button';reload.disabled=true;reload.hidden=!master;
  text('p','Litros representam ESTIMATIVA de água armazenada, não água consumida. A preferência não altera telemetria, boias ou limiares.',card,'settings-note');
  function fill(){
   for(const id of ids)for(const [key,input]of Object.entries(controls[id])){const value=config.reservoirs[id][key];input.value=key==='points'?JSON.stringify(value):value??'';input.disabled=!master;}
   save.disabled=!master;reload.disabled=false;dirty=false;status.textContent='Configuração carregada. Calibração informada não comprova validação física.';
  }
  async function load(){try{const r=await window.sdaRequest('/api/reservatorios/configuracao'),data=await r.json();if(!r.ok)throw new Error(data.mensagem||'Configuração indisponível.');if(disposed||!window.document)return;config=data;fill();}catch(error){if(!disposed&&window.document)status.textContent=error.message;}}
  reload.addEventListener('click',()=>{if(formBusy)return;if(dirty&&!window.confirm('Descartar as alterações de calibração não salvas?'))return;load();});
  save.addEventListener('click',async()=>{
   if(!master||!config||formBusy)return;const payload=structuredClone(config);
   try{
    for(const id of ids)for(const [key,input]of Object.entries(controls[id])){const value=input.value.trim();payload.reservoirs[id][key]=key==='points'?JSON.parse(value||'[]'):['sensorId','model','orientation','geometry'].includes(key)?value||null:value===''?null:Number(value);}
    if(!window.confirm('Salvar calibração complementar? As regras das bombas permanecerão iguais.'))return;
    formBusy=true;save.disabled=true;reload.disabled=true;for(const id of ids)Object.values(controls[id]).forEach(input=>input.disabled=true);status.textContent='Salvando calibração…';
    const r=await window.sdaRequest('/api/reservatorios/configuracao',{method:'PUT',body:JSON.stringify(payload)}),data=await r.json();if(!r.ok)throw new Error(data.mensagem||'Calibração não salva.');config=data;fill();status.textContent='Calibração salva. Isso não valida fisicamente os sensores.';refresh();
   }catch(error){status.textContent='Não salvo: '+error.message;dirty=true;}finally{formBusy=false;save.disabled=!master||!config;reload.disabled=!config;for(const id of ids)Object.values(controls[id]).forEach(input=>input.disabled=!master||!config);}
  });
  const reasonText={DISCONNECTED_OR_STALE:'Sem dados recentes',PHYSICAL_ADAPTER_PENDING:'Leitura física pendente de adaptação autorizada',NO_READING:'Leitura indisponível',CONFIG_UNAVAILABLE:'Configuração indisponível',DISCONNECTED:'Monitoramento desconectado',COMMUNICATION_LOST:'Comunicação perdida',CLOCK_UNCERTAIN:'Idade da leitura não confirmada',IDENTITY_REJECTED:'Identidade incompatível ou antiga',INSTALLATION_OR_CALIBRATION_PENDING:'Instalação ou calibração pendente de revisão',CALIBRATION_CHANGED:'Calibração alterada; revisão e reconexão necessárias',TIMEOUT:'Sensor sem resposta',STALE:'Leitura vencida',UNSTABLE:'Leitura instável',OUT_OF_RANGE:'Distância fora da faixa'};
  function apply(){
   if(disposed||!window.document)return;
   const current=state(),now=Date.now();
   const diagnostic=dto?.diagnosticReadOnly===true,observer=dto?.observer,observing=!diagnostic&&observer?.selected===true;
   const connectionText={DISCONNECTED:'desconectado',CONNECTING:'conectando',WAIT_IDENTITY:'aguardando identidade',WAIT_SAMPLES:'aguardando amostras',CONNECTED:'conectado',FAULT:'falha',COMMUNICATION_LOST:'comunicação perdida',CLOCK_UNCERTAIN:'tempo não confirmado'};
   if(diagnostic){serialDetails.querySelector('summary').textContent='Conexão de diagnóstico físico · MASTER';serialDetails.querySelector('p').textContent='Somente leitura a 115200 baud. Exige firmware UNO_SENSOR_DIAG_V3, cargas isoladas e autorização técnica. Abrir a porta pode reiniciar a placa e pulsar D13 pelo bootloader. Não libera bombas.';}
   connection.textContent=diagnostic?'Diagnóstico físico somente leitura: '+(connectionText[observer?.connection]||'estado não confirmado')+'. Bombas bloqueadas; Rio ilustrativo.':dto?.operationalHardware?'Monitoramento e comandos pelo firmware operacional único. Rio ilustrativo; Poço/Caixa independentes e sujeitos à calibração revisada.':observing?'Monitoramento '+(dto.mode==='TEST'?'DE TESTE — sem leitura física':'físico observador')+': '+(connectionText[observer.connection]||'estado não confirmado')+(observer.profileReady?'':' · perfil físico bloqueado')+'. Comandos das bombas continuam em SIMULAÇÃO.':'Monitoramento observador desativado. Níveis atuais são SIMULAÇÃO.';
   if(!connectionBusy){connect.disabled=!master||!observing||!observer?.profileReady||!['DISCONNECTED','FAULT','COMMUNICATION_LOST','CLOCK_UNCERTAIN'].includes(observer.connection);disconnect.disabled=!master||!observing;}
   tanks[0].value.textContent='50%';tanks[0].card.dataset.known='true';tanks[0].card.dataset.levelPercent='50';tanks[0].fill.style.height='50%';
   for(const [i,id]of ids.entries()){
    const reference=dto?.reservoirs?.[id]?.reference;
    referenceNotes[id].textContent=reference?.source==='USER_PROJECT_REFERENCE'&&reference.physicallyVerified===false&&[reference.capacityL,reference.heightMm,reference.lengthMm,reference.widthMm].every(n=>numeric(n)&&n>0)?'Referência de projeto: '+reference.capacityL.toLocaleString('pt-BR')+' L · '+[reference.heightMm,reference.lengthMm,reference.widthMm].map(n=>(n/10).toLocaleString('pt-BR')).join(' × ')+' cm (altura × comprimento × largura). Retangular, informado e não aferido; calibração física pendente.':'Capacidade de referência indisponível; calibração física não confirmada.';
    const m=dto?.reservoirs?.[id],ageFresh=m?.connected===true&&numeric(m.sampleAgeMs)&&m.sampleAgeMs>=0&&numeric(dto?.staleMs)&&dto.staleMs>0&&dto.staleMs<=1000&&now>=dtoSeenAt&&m.sampleAgeMs+now-dtoSeenAt<dto.staleMs;
    const testFresh=(preview||observing)&&dto?.mode==='TEST'&&m?.source==='TEST'&&m.physical===false&&ageFresh;
    const hardwareFresh=!preview&&observing&&dto.mode==='HARDWARE'&&m?.source==='HARDWARE'&&m.physical===true&&ageFresh;
    const operationalFresh=!preview&&!observing&&dto?.operationalHardware===true&&current.simulate===false&&current.connected===true&&m?.source==='HARDWARE'&&m.physical===true&&numeric(m.sampledAt)&&now>=m.sampledAt&&now-m.sampledAt<(dto.staleMs||5000);
    const fresh=m?.valid===true&&(preview||observing?(testFresh||hardwareFresh)&&numeric(m.percent)&&m.percent>=0&&m.percent<=100:operationalFresh?numeric(m.percent)&&m.percent>=0&&m.percent<=100:current.connected===true&&current.simulate===true&&numeric(current[id])&&current[id]>=0&&current[id]<=100&&numeric(current.receivedAt)&&now>=current.receivedAt&&now-current.receivedAt<(dto.staleMs||5000)&&numeric(m.sampledAt)&&now>=m.sampledAt&&now-m.sampledAt<(dto.staleMs||5000)),volume=preferences[id]==='litres';
    const available=fresh&&numeric(volume?m.litres:m.percent),tank=tanks[i+1];
    tank.value.textContent=available?(volume?(m.litres>=10000?'≈'+m.litres.toLocaleString('pt-BR',{notation:'compact',maximumFractionDigits:1}):m.litres.toLocaleString('pt-BR',{maximumFractionDigits:2}))+' L':m.percent.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%'):'Sem dados';
    tank.card.dataset.known=String(fresh&&numeric(m.percent));tank.card.dataset.valueKnown=String(available);tank.card.dataset.levelPercent=fresh?String(m.percent):'';tank.fill.style.height=fresh?m.percent+'%':'0%';
    const origin=preview||dto?.mode==='TEST'?'TESTE · sem leitura física':(observing||dto?.operationalHardware)&&m?.source==='HARDWARE'&&m.physical===true?'SENSOR FÍSICO · validação supervisionada pendente':m?.source==='SIMULATION'?'SIMULAÇÃO':'Sem leitura física';
    const message=volume&&fresh&&!numeric(m.litres)?'Volume indisponível — calibração necessária':!fresh?reasonText[m?.reason]||'Sem dados recentes':'ESTIMATIVA '+(volume?'de volume armazenado':'de nível/enchimento');
    const distance=(testFresh||hardwareFresh||operationalFresh)&&numeric(m.distanceMm)?' · distância '+m.distanceMm+' mm':'';
    const lastValid=observing&&numeric(m?.lastValidAt)?' · última amostra válida, horário estimado: '+new Date(m.lastValidAt).toLocaleTimeString('pt-BR')+' (não substitui leitura atual)':'';
    const info=origin+' · '+message+distance+' · calibração '+({READY:m?.calibrationReviewed?'revisada; validação física pendente':'configurada, não validada',MISSING:'necessária',INVALID:'inválida'}[m?.calibration]||'não confirmada')+(fresh?(preview||observing?' · amostra recente':' · '+new Date(m.sampledAt).toLocaleTimeString('pt-BR')):'')+lastValid;
    document.querySelector('[data-monitor-id="'+id+'"]')?.replaceChildren(document.createTextNode(info));summaries[id].textContent=names[id]+': '+info;
    if(id==='caixa'&&metricCards[3]){const numberNode=metricCards[3].querySelector('.stat-value');if(numberNode)numberNode.textContent=tank.value.textContent;const context=metricCards[3].querySelector('.metric-context');if(context)context.textContent=info;}
   }
   digitalTwin.sync({...current,reservoirMonitoring:true});
  }
  async function refresh(){if(busy||disposed)return;busy=true;const requestedAt=Date.now();try{if(preview)dto=await observerPreview();else{const r=await window.sdaRequest('/api/reservatorios');dto=r.ok?await r.json():null;}dtoSeenAt=requestedAt;}catch{dto=null;}finally{busy=false;if(!disposed)apply();}}
  const timer=setInterval(()=>{apply();if(dto?.observer?.selected)refresh();},1000);window.addEventListener('pagehide',()=>{disposed=true;clearInterval(timer);},{once:true});window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
  if(master)load();else status.textContent=preview?'PRÉVIA DE TESTE · sem leitura física. Calibração somente consultada pelo harness; nenhuma gravação.':'Preferência visual disponível nesta conta. Calibração técnica exclusiva do MASTER.';refresh();return {update(){apply();refresh();}};
 }};
})();
