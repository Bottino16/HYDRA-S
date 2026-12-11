// Visão Geral V4.1: somente apresentação. Estados de saída vêm da telemetria confirmada.
document.addEventListener('DOMContentLoaded',async()=>{
 const session=await window.sdaReady,master=session.usuario.nivel==='master',socket=window.sdaSocket||window.socket;
 const node=(tag,text,parent,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;if(parent)parent.append(el);return el;};
 const panel=node('section');panel.id='hydra-console';panel.className='hydra-console';panel.setAttribute('aria-label','Central de controle hídrico');
 const heading=node('header',undefined,panel,'hydra-heading page-header'),titles=node('div',undefined,heading);node('span','HYDRA-S / DIGITAL TWIN',titles,'hydra-eyebrow');node('h2','Inteligência em cada gota.',titles);node('p','Central inteligente de gestão hídrica',titles);const connection=node('span','Sem dados',heading,'hydra-chip');connection.id='controller-connection';
 const metrics=node('div',undefined,panel,'telemetry-strip');metrics.setAttribute('aria-label','Telemetria atual');const metricCards=[...document.querySelectorAll('.bento-grid > .bento-card')].slice(0,4);metricCards.forEach((card,i)=>{card.dataset.metric=String(i);node('small',['Escala relativa · não volumétrica','Temperatura do ambiente','Umidade relativa do ar','Nível informado · ultrassônico'][i],card,'metric-context');metrics.append(card);});
 const circuit=node('div',undefined,panel,'water-circuit water-experience'),caption=node('div',undefined,circuit,'circuit-caption');node('strong','HYDRA-S Water Experience',caption);const circuitSource=node('span','SIMULAÇÃO • firmware NÃO VALIDADO',caption);
 node('p','Circuito e operação integrados · comandos sujeitos à confirmação e às travas do controlador.',circuit,'pump-summary-note');
 const track=node('div',undefined,circuit,'circuit-track'),tanks=[],floatNodes=[],links=[],circuitStates=[];
 const floatNames=['Rio / presença','Poço / mínima','Poço / máxima','Caixa / mínima','Caixa / máxima'];
 for(const [i,name] of ['Rio','Poço','Caixa','Plantação'].entries()){
  const card=node('article',undefined,track,'water-node');card.dataset.known='false';card.dataset.reservoir=String(i);const head=node('header',undefined,card);node('span','0'+(i+1),head,'reservoir-index');node('h3',name,head);node('small',i===3?'Solo · escala relativa':i<2?'Nível informado pelo controlador':'Ultrassônico',head);
  const scene=node('div',undefined,card,'reservoir-scene');scene.dataset.scene=['river','well','elevated','farm'][i];
  const vessel=node('div',undefined,scene,'vessel'),fill=node('div',undefined,vessel,'vessel-fill');
  if(i===3)vessel.classList.add('plant-vessel');else vessel.classList.add(i===0?'river-vessel':'tank-vessel');
  const value=node('strong','Sem dados',vessel,'level-value');value.id='circuit-level-'+i;
  let meter;if(i===3){const scale=node('div',undefined,scene,'soil-relative-meter');scale.setAttribute('aria-hidden','true');meter=node('div',undefined,scale,'soil-relative-fill');}
  node('span',['Origem natural · ilustração','Corte subterrâneo · ilustração','Estrutura elevada · ilustração','Canteiros · ilustração conceitual'][i],scene,'scene-caption');
  const floats=node('div',undefined,card,'float-list');for(const index of [[0],[1,2],[3,4],[]][i]){const item=node('span',floatNames[index]+': Sem dados',floats,'float-pill');item.id='float-'+index;floatNodes[index]=item;}if(i===3)node('small','Escala do sensor, não volumétrica',floats);
  tanks.push({card,fill,value,meter});if(i<3){const link=node('div',undefined,track,'circuit-link');link.dataset.pump=String(i+1);const shortcut=node('article',undefined,link,'circuit-pump');
   node('span','B0'+(i+1),shortcut,'circuit-module-id');node('b','Bomba '+(i+1),shortcut);node('small',['Captação','Transferência','Irrigação'][i],shortcut,'circuit-function');node('small',['Rio → Poço','Poço → Caixa','Caixa → Plantação'][i],shortcut,'circuit-pump-route');const confirmed=node('span','Sem dados',shortcut,'circuit-confirmed-state');circuitStates.push(confirmed);node('span','Pedido pendente',shortcut,'circuit-pending');node('span','Ver aviso nos controles',shortcut,'circuit-command-error');links.push(link);}
 }
 node('p','Conexões indicam o percurso. Saída ligada não comprova vazão; nenhum fluxo de água é medido. Ondas e canteiros são ilustrações, sem indicar saúde ou crescimento medidos.',circuit,'circuit-footnote');
 const alertNames=[[1,'Rio sem água'],[2,'Poço abaixo do mínimo'],[4,'Caixa abaixo do mínimo'],[8,'Falha de sensor'],[16,'Comando bloqueado'],[32,'Heartbeat perdido'],[64,'Limite de ciclo'],[128,'Comando em fila'],[256,'Retenção de partida']];
 const alerts=node('div','Aguardando telemetria',panel,'controller-alert');alerts.id='controller-alerts';alerts.setAttribute('role','status');
 const operation=circuit;
 const bar=node('div',undefined,operation,'operating-bar'),controlTitle=node('div',undefined,bar);node('h3','Controle das bombas',controlTitle).id='pump-operation-title';const mode=node('p','Modo confirmado: Sem dados',controlTitle);const modes=node('div',undefined,bar,'mode-switch');modes.setAttribute('role','group');modes.setAttribute('aria-label','Modo de operação');
 circuit.insertBefore(bar,track);
 const labels=[],buttons=[],modeButtons=[],pumpCards=[],pendingButtons=new Set();let current={pumps:[null,null,null],connected:false};
 for(let i=1;i<=3;i++){
  const card=links[i-1].querySelector('.circuit-pump');card.classList.add('pump-card');card.id='pump-card-'+i;card.tabIndex=-1;const chip=node('span','Sem dados',card,'hydra-chip sr-only');chip.setAttribute('aria-hidden','true');const label=node('span','Bomba '+i+': DESCONHECIDA',card,'pump-state sr-only');labels.push(label);
  const filling=i<3;
  const durationLabel=node('label',filling?'Tempo máximo opcional (s)':'Duração opcional (s)',card),duration=node('input',undefined,durationLabel);duration.type='number';duration.min='1';duration.max='120';duration.value='';duration.placeholder='Máximo seguro';duration.setAttribute('aria-label',(filling?'Tempo máximo de enchimento da bomba ':'Duração manual da bomba ')+i+' em segundos');
  if(filling)node('p','Parada na boia de máximo, em Desligar ou antes por tempo máximo/proteção. Exige água na origem.',card,'pump-fill-hint');
  const actions=node('div',undefined,card,'pump-actions'),feedback=node('p',master?'Comandos sujeitos às travas do controlador.':'Somente leitura • operação exclusiva do MASTER.',card,'pump-feedback');feedback.setAttribute('role','status');pumpCards.push({card,chip,feedback,duration,pending:false});let commandRevision=0;
  for(const on of [true,false]){const button=node('button',on?'Ligar':'Desligar',actions,on?'pump-start':'pump-stop');button.type='button';button.disabled=true;button.setAttribute('aria-label',(on?'Ligar':'Desligar')+' bomba '+i);buttons.push(button);
   button.addEventListener('click',async()=>{if(pendingButtons.has(button))return;const ms=on&&!current.manualSimulationFree&&duration.value.trim()!==''?Number(duration.value)*1000:0,max=current.limites?.cycles[i-1]??(i<3?120000:60000);if(on&&(!Number.isInteger(ms)||ms<0||ms>0&&ms<1000||ms>max)){feedback.textContent='Duração inválida; deixe vazio ou informe até '+max/1000+' s.';feedback.dataset.state='error';return;}if(on&&!confirm(current.manualSimulationFree?'Ligar bomba '+i+' na SIMULAÇÃO livre?':'Confirmar bomba '+i+'? As travas do controlador continuam obrigatórias.'))return;
    const revision=++commandRevision;feedback.textContent=on?'Aguardando confirmação do controlador…':'Parada solicitada com prioridade; aguardando confirmação…';feedback.dataset.state='pending';pendingButtons.add(button);card.setAttribute('aria-busy','true');button.disabled=true;
    try{const response=await window.sdaRequest('/api/bombas/'+i,{method:'POST',body:JSON.stringify({on,ms})});const data=await response.json();if(revision!==commandRevision)return;feedback.textContent=response.ok?(data.ack.pumps[i-1]?'Estado ligado confirmado pelo ACK; aguarde a telemetria.':on?'Saida ligada nao confirmada; confira as protecoes e a telemetria.':'Desligamento confirmado pelo controlador.'):(data.mensagem||'Comando não confirmado.');feedback.dataset.state=response.ok?'confirmed':'error';}
    catch{if(revision===commandRevision){feedback.textContent='Sem confirmação. Confira o estado recebido.';feedback.dataset.state='error';}}finally{pendingButtons.delete(button);card.setAttribute('aria-busy',String([...actions.querySelectorAll('button')].some(b=>pendingButtons.has(b))));button.disabled=!master||!current.connected;}
   });
  }
 }
 const modeFeedback=node('p','',bar,'pump-feedback');modeFeedback.setAttribute('role','status');
 const manualHelp=node('small','MANUAL suspende a automação. Retomada somente pelo MASTER em AUTO.',bar,'controller-safety');
 if(master){const emergency=node('button','Parada de emergência',bar,'btn btn-outline');emergency.type='button';emergency.id='emergency-stop';emergency.setAttribute('aria-label','Parada de emergência das três bombas');emergency.addEventListener('click',async()=>{emergency.disabled=true;modeFeedback.textContent='Parada global solicitada; estado ainda não confirmado.';try{const r=await window.sdaRequest('/api/parada-emergencia',{method:'POST',body:'{}'}),data=await r.json();modeFeedback.textContent=r.ok?'Parada global confirmada. Para reativar, o MASTER deve selecionar AUTO.':data.mensagem||'Parada sem confirmação.';}catch{modeFeedback.textContent='Parada sem confirmação: comunicação indisponível. Não presuma desligamento físico.';}finally{emergency.disabled=false;}});}
 for(const value of ['AUTO','MANUAL']){const button=node('button','Modo '+value,modes);button.type='button';button.disabled=true;button.setAttribute('aria-pressed','false');buttons.push(button);modeButtons.push({button,value});button.addEventListener('click',async()=>{pendingButtons.add(button);button.disabled=true;modeFeedback.textContent='Aguardando confirmação do modo…';try{const response=await window.sdaRequest('/api/modo',{method:'POST',body:JSON.stringify({mode:value})});modeFeedback.textContent=response.ok?'Comando confirmado; o seletor acompanha a telemetria.':(await response.json()).mensagem;}catch{modeFeedback.textContent='Modo sem confirmação. Confira a conexão.';}finally{pendingButtons.delete(button);button.disabled=!master||!current.connected;}});}
 const safety=node('p','Travas locais preservadas. Firmware NÃO VALIDADO fisicamente.',operation,'controller-safety');
 const additional=document.querySelector('.legacy-manual');if(additional){
  const irrigation=pumpCards[2];irrigation.card.append(additional);additional.querySelector('summary').textContent='Avançado · duração em minutos';
  additional.querySelectorAll('[onclick="regarManual()"],[onclick="pararRega()"]').forEach(button=>button.remove());
  const transfer=node('button','Usar duração em minutos',additional,'btn btn-outline');transfer.type='button';transfer.disabled=!master;
  transfer.addEventListener('click',()=>{if(!master)return;irrigation.duration.value=String(Number(document.getElementById('tempo-manual').value)*60);irrigation.feedback.textContent='Duração transferida para segundos. Use Ligar para solicitar; os limites continuam obrigatórios.';});
  const legacyHeading=additional.querySelector('.bento-card-header');if(legacyHeading)legacyHeading.textContent='Conversão de duração · não envia comando';
  const legacyStatus=document.getElementById('texto-bomba');if(legacyStatus?.parentElement)legacyStatus.parentElement.classList.add('sr-only');
 }
 const digitalTwin=window.HydraDigitalTwin.mount(circuit,{track,tanks,links});
 const deck=circuit.querySelector('.dt-pump-deck');deck.classList.add('with-diagnosis');
 const technicalIcon=(parent,path)=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.classList.add('operation-icon');const shape=document.createElementNS(svg.namespaceURI,'path');shape.setAttribute('d',path);svg.append(shape);parent.prepend(svg);};
 pumpCards.forEach(({card},i)=>technicalIcon(card,['M3 16h4V8h10v8h4M7 12h10M12 8V3m-3 3 3-3 3 3M9 20h6','M3 8h15m-3-3 3 3-3 3M21 16H6m3-3-3 3 3 3','M12 3v10M8 9l4 4 4-4M4 17h16M6 21l2-4m4 4v-4m6 4-2-4'][i]));
 pumpCards.forEach(({card,feedback})=>{
  const header=node('header',undefined,undefined,'operation-header'),identity=node('div',undefined,header,'operation-identity');
  header.prepend(card.querySelector('.operation-icon'));
  for(const selector of ['.circuit-module-id','.circuit-function','.circuit-pump-route'])identity.append(card.querySelector(selector));
  const state=node('div',undefined,undefined,'operation-state');
  for(const selector of ['.circuit-confirmed-state','.circuit-pending','.circuit-command-error'])state.append(card.querySelector(selector));
  const controls=node('div',undefined,undefined,'operation-controls');controls.append(card.querySelector('label'),card.querySelector('.pump-actions'));
  const footer=node('div',undefined,undefined,'operation-footer');footer.append(feedback);const advanced=card.querySelector('.legacy-manual');if(advanced)footer.append(advanced);
  card.append(header,state,controls,footer);
 });
 const diagnosis=node('aside',undefined,deck,'pump-diagnosis');diagnosis.id='pump-diagnosis';diagnosis.setAttribute('aria-labelledby','pump-diagnosis-title');
 technicalIcon(diagnosis,'M3 12h4l3-7 4 14 3-7h4');
 node('span','LEITURA OPERACIONAL',diagnosis,'diagnosis-eyebrow');node('h3','Diagnóstico do Sistema',diagnosis).id='pump-diagnosis-title';
 const diagnosisStatus=node('strong','Estado não confirmado',diagnosis,'diagnosis-status');diagnosisStatus.setAttribute('role','status');
 const diagnosisMessage=node('p','Aguardando telemetria válida do controlador.',diagnosis,'diagnosis-message');
 const diagnosisDetails=node('details',undefined,diagnosis,'diagnosis-details');node('summary','Conexão, sensores e orientações',diagnosisDetails);
 const facts=node('dl',undefined,diagnosisDetails,'diagnosis-facts'),diagnosisFacts={};
 for(const [key,label]of [['connection','Controlador'],['pumps','Saídas das bombas'],['sensors','Sensores'],['mode','Modo']]){const row=node('div',undefined,facts);node('dt',label,row);diagnosisFacts[key]=node('dd','Sem dados',row);}
 const diagnosisGuide=node('p','Nenhum comando é enviado por este diagnóstico.',diagnosisDetails,'diagnosis-guide');
 const diagnosisHeader=node('header',undefined,undefined,'operation-header'),diagnosisIdentity=node('div',undefined,diagnosisHeader,'operation-identity');diagnosisHeader.prepend(diagnosis.querySelector('.operation-icon'));diagnosisIdentity.append(diagnosis.querySelector('.diagnosis-eyebrow'),diagnosis.querySelector('h3'));diagnosis.prepend(diagnosisHeader);
 const diagnosisSummary=node('dl',undefined,undefined,'diagnosis-facts diagnosis-summary');for(const key of ['connection','pumps'])diagnosisSummary.append(diagnosisFacts[key].parentElement);diagnosis.insertBefore(diagnosisSummary,diagnosisDetails);diagnosisDetails.querySelector('summary').textContent='Sensores e orientações';
 function renderDiagnosis(state){
  const connected=state.connected===true,percent=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;
  const floats=Array.isArray(state.boias)&&state.boias.length===5&&state.boias.every(v=>typeof v==='boolean');
  const sensors=percent(state.solo)&&percent(state.caixa)&&percent(state.umidade_ar)&&typeof state.temperatura==='number'&&Number.isFinite(state.temperatura)&&state.temperatura>=0&&state.temperatura<=60&&floats;
  const pumps=Array.isArray(state.pumps)&&state.pumps.length===3&&state.pumps.every(v=>typeof v==='boolean');
  const modeKnown=['AUTO','MANUAL'].includes(state.modo),mask=Number.isInteger(state.alertas)&&state.alertas>=0&&state.alertas<=511?state.alertas:null;
  const contradiction=connected&&[[1,2],[3,4]].some(([low,high])=>state.boias?.[low]===false&&state.boias?.[high]===true);
  diagnosisFacts.connection.textContent=connected?(state.simulate?'SIMULAÇÃO conectada':'Conectado'):'Sem dados recentes';
  diagnosisFacts.pumps.textContent=connected&&pumps?state.pumps.filter(Boolean).length+'/3 ligadas · confirmadas':'Estado não confirmado';
  diagnosisFacts.sensors.textContent=connected?(contradiction?'Boias contraditórias':sensors?'Leituras disponíveis':'Leitura ausente ou inválida'):'Sem dados';
  diagnosisFacts.mode.textContent=connected&&modeKnown?state.modo:'Sem dados';
  let tone='unknown',title='Estado não confirmado',message='Aguardando telemetria válida do controlador.',guide='Confira a conexão. Não é possível confirmar o estado das bombas.';
  if(connected){
   guide='Consulte os avisos e o retorno de cada comando. Saída ligada não comprova vazão.';
   if(contradiction){tone='critical';title='Boias contraditórias';message='Foi recebida boia máxima ativa com mínima inativa. A causa física não foi confirmada.';}
   else if(mask!==null&&mask!==0){tone=mask&120?'critical':'warning';title=mask&8?'Falha de sensor reportada':mask&16?'Comando bloqueado':mask&96?'Proteção reportada':'Atenção operacional';message=alertNames.filter(([bit])=>mask&bit).map(([,text])=>text).join(' • ')+'. Alertas globais do controlador; veja a faixa de segurança.';}
   else if(!sensors||!pumps||!modeKnown||mask===null){message='Há informações ausentes ou inválidas. A condição geral não pode ser confirmada.';}
   else{tone='available';title='Sem alertas reportados';message='Telemetria disponível e máscara de alertas zerada. Isso não comprova vazão nem valida o funcionamento físico.';}
  }
  diagnosis.dataset.state=tone;
  if(diagnosisStatus.textContent!==title)diagnosisStatus.textContent=title;
  diagnosisMessage.textContent=message;diagnosisGuide.textContent=guide;
 }
 renderDiagnosis(current);
 let demoStatus,demoBadge,demoBusy=false;const demoButtons=[];
 if(session.simulate){
  const demoPanel=node('section',undefined,undefined,'simulation-demo');demoPanel.setAttribute('aria-label','Demonstração de irrigação');circuit.insertBefore(demoPanel,circuit.querySelector('.dt-scene-wrap'));
  demoBadge=node('strong','SIMULAÇÃO • aguardando dados',demoPanel);node('span','DEMONSTRAÇÃO DE IRRIGAÇÃO',demoPanel,'hydra-eyebrow');demoStatus=node('p','Prepare um ciclo reproduzível Rio → Poço → Caixa → Plantação.',demoPanel);demoStatus.setAttribute('role','status');
  if(master){const actions=node('div',undefined,demoPanel,'simulation-demo-actions');for(const [action,label]of [['start','Iniciar demonstração'],['pause','Pausar demonstração'],['resume','Retomar demonstração'],['restart','Reiniciar demonstração'],['stop','Encerrar demonstração']]){
   const button=node('button',label,actions);button.type='button';button.className=action==='start'?'btn btn-primary':'btn btn-outline';demoButtons.push({action,button});button.addEventListener('click',async()=>{
    if(demoBusy)return;
    demoBusy=true;demoButtons.forEach(({button})=>button.disabled=true);try{const response=await window.sdaRequest('/api/simulacao',{method:'POST',body:JSON.stringify({demo:action})}),data=await response.json();demoStatus.textContent=response.ok?data.demo.message:(data.mensagem||'Demonstração não confirmada.');}catch{demoStatus.textContent='Sem confirmação da demonstração. Confira a conexão.';}finally{demoBusy=false;demoButtons.forEach(({button})=>button.disabled=false);}
   });
  }node('small','Iniciar/reiniciar substitui o cenário virtual, sem apagar o histórico. Ciclo de aproximadamente 2 minutos; pausas desligam bombas e retomadas respeitam o intervalo mínimo. Nenhum hardware conectado.',demoPanel);}
 }
 const main=document.getElementById('overview-section')||document.querySelector('main'),banner=document.getElementById('sda-system-banner');if(banner?.parentElement===main)banner.after(panel);else main.prepend(panel);
 const reservoirView=window.HydraReservoirUI?.attach({session,tanks,digitalTwin,metricCards,state:()=>current});
 function render(state){current=state;const valid=state.connected===true;metricCards.forEach((card,i)=>{const value=[state.solo,state.temperatura,state.umidade_ar,state.caixa][i];card.dataset.known=String(valid&&typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=(i===1?60:100));});
  circuitSource.textContent=state.simulate===false?'ARDUINO • firmware NÃO VALIDADO • Rio ilustrativo':'SIMULAÇÃO • firmware NÃO VALIDADO';
  connection.textContent=valid?(state.simulate?'SIMULAÇÃO conectada':'Arduino conectado'):'Sem dados • controlador desconectado';connection.dataset.state=valid?'on':'error';
  if(state.limites){safety.textContent='Proteções ativas: até '+state.limites.max+' bomba(s) simultânea(s) • partidas espaçadas em '+state.limites.gap/1000+' s • firmware NÃO VALIDADO.';for(const id of ['input-duracao','tempo-manual']){const input=document.getElementById(id);if(input)input.max=Math.max(1,Math.floor(state.limites.cycles[2]/60000));}}
  [state.rio,state.poco,state.caixa,state.solo].forEach((value,i)=>{const known=valid&&typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100;tanks[i].card.dataset.known=String(known);tanks[i].card.dataset.empty=String(known&&value===0);tanks[i].card.dataset.condition=known?'normal':'unknown';tanks[i].value.textContent=known?value+'%':'Sem dados';tanks[i].fill.style.height=known?value+'%':'0%';if(tanks[i].meter)tanks[i].meter.style.width=known?value+'%':'0%';});
  floatNodes.forEach((item,i)=>{const two=state.simulate===false&&state.physicalFloatCount===2;item.hidden=two&&i>=2;const value=valid?(two?state.boiasMax?.[i]:state.boias?.[i]):null;item.textContent=(two?['Poço / máxima','Caixa / máxima'][i]||'Não instalada':floatNames[i])+': '+(typeof value==='boolean'?(value?'Ativa':'Inativa'):'Sem dados');item.dataset.state=typeof value==='boolean'?(value?'on':'off'):'error';});
  const mask=valid&&Number.isInteger(state.alertas)&&state.alertas>=0&&state.alertas<=511?state.alertas:null;alerts.textContent=mask===null?'Sem dados recentes de alertas. Estados desconhecidos.':mask===0?'Controlador sem alertas ativos • travas de segurança preservadas.':alertNames.filter(([bit])=>mask&bit).map(([,text])=>text).join(' • ')+' (máscara '+mask+')';alerts.dataset.state=mask===0?'normal':'error';
  for(const [low,high] of [[1,2],[3,4]])if(valid&&state.boias?.[low]===false&&state.boias?.[high]===true){tanks[low===1?1:2].card.dataset.condition='contradiction';for(const i of [low,high]){floatNodes[i].dataset.state='error';floatNodes[i].textContent=floatNames[i]+': Contradição';}}
  mode.textContent='Modo confirmado: '+(valid&&['AUTO','MANUAL'].includes(state.modo)?state.modo:'Sem dados');modeButtons.forEach(({button,value})=>button.setAttribute('aria-pressed',String(valid&&state.modo===value)));
  manualHelp.textContent=state.emergency?'Parada de emergência ativa · reativação exclusiva do MASTER em AUTO.':!valid||!['AUTO','MANUAL'].includes(state.modo)?'Modo e estado das bombas não confirmados. Aguarde dados recentes.':state.modo==='MANUAL'?'MANUAL · automação suspensa. Retomada somente pelo MASTER em AUTO.':'AUTO · decisões do controlador sujeitas às proteções.';
  if(state.diagnosticReadOnly){manualHelp.textContent="DIAGNÓSTICO FÍSICO · somente leitura. Bombas bloqueadas; estado físico não confirmado. Solo bruto: "+(valid&&Number.isInteger(state.solo_bruto)?state.solo_bruto:"Sem dados")+" · sem calibração.";const stop=document.getElementById("emergency-stop");if(stop){stop.disabled=true;stop.title="Diagnóstico não envia comandos nem confirma parada física.";}}
  if(state.limiaresOperacionais){const t=state.limiaresOperacionais;manualHelp.textContent+=' B03: bloqueio obrigatório SOIL_WET em solo ≥ '+t.wet+'% (escala relativa).';}
  labels.forEach((label,i)=>{const value=valid?state.pumps?.[i]:null,known=typeof value==='boolean',status=known?(value?'on':'off'):'unknown';label.textContent='Bomba '+(i+1)+': '+(!known?'DESCONHECIDA':value?'LIGADA (confirmada)':'DESLIGADA (confirmada)');pumpCards[i].card.dataset.state=status;pumpCards[i].chip.dataset.state=status;pumpCards[i].chip.textContent=!known?'Sem dados':value?'Ligada':'Desligada';links[i].dataset.state=status;circuitStates[i].textContent=!known?'Sem dados':value?'Ligada · confirmada':'Desligada · confirmada';pumpCards[i].duration.disabled=!master||!valid;if(state.limites?.cycles?.[i])pumpCards[i].duration.max=String(state.limites.cycles[i]/1000);});
  buttons.forEach(button=>button.disabled=!master||!valid||state.firmwareManualCompativel===false||pendingButtons.has(button));
  if(state.simulate===false&&state.pumpSources?.[0]==='ILLUSTRATIVE_SIMULATION'){const first=pumpCards[0];first.feedback.textContent='Perfil legado: B01 SIMULADA, sem saída física.';first.duration.disabled=true;first.card.querySelectorAll('.pump-actions button').forEach(button=>button.disabled=true);}
  if(demoStatus){const demo=state.demo;demoBadge.textContent=valid?'SIMULAÇÃO ATIVA':'SIMULAÇÃO • SEM DADOS';demoStatus.textContent=demo?.message||'Demonstração indisponível neste servidor. Reinicialização exige autorização se houver dados em memória.';demoButtons.forEach(({action,button})=>{button.disabled=demoBusy||!valid||!demo||(action==='pause'&&demo.state!=='running')||(action==='resume'&&demo.state!=='paused')||(action==='stop'&&demo.state==='idle')||(action==='start'&&['running','paused'].includes(demo.state));});}
  digitalTwin.sync(state);
  if(state.manualSimulationFree){
   safety.textContent='SIMULAÇÃO MANUAL LIVRE • sem bloqueios por sensores ou duração • não aciona hardware.';
   manualHelp.textContent='DEMONSTRAÇÃO: bombas simuladas permanecem ligadas até Desligar ou parada de emergência. AUTO e hardware mantêm as proteções.';
  }
  pumpCards.forEach(({card,duration})=>{const hint=card.querySelector('.pump-fill-hint');if(hint)hint.textContent=state.manualSimulationFree?'SIMULAÇÃO LIVRE: parada somente por comando ou emergência.':'Parada na boia de máximo, em Desligar ou antes por tempo máximo/proteção. Exige água na origem.';if(state.manualSimulationFree){duration.disabled=true;duration.placeholder='Sem temporizador';}else duration.placeholder='Máximo seguro';});
  if(state.isolatedOutputTest){safety.textContent='TESTE DE SAÍDAS ISOLADAS • NÃO CONECTAR BOMBAS/CARGAS • uma saída por vez, máximo 15 s.';manualHelp.textContent='Ensaio supervisionado de GPIO. Sensores informativos; não autoriza operação de bombas. AUTO indisponível.';}
  reservoirView?.update();
  renderDiagnosis(state);
  if(state.diagnosticReadOnly){diagnosis.dataset.state='unknown';diagnosisStatus.textContent=valid?'Diagnóstico somente leitura':'Diagnóstico sem dados recentes';diagnosisMessage.textContent='Bombas bloqueadas; condições operacionais não validadas. A máscara de alertas permanece na faixa de segurança.';diagnosisGuide.textContent='Sinais recebidos não comprovam presença dos sensores nem desligamento físico das bombas.';diagnosisFacts.sensors.textContent='Solo bruto: '+(valid&&Number.isInteger(state.solo_bruto)?state.solo_bruto:'Sem dados')+' · Poço: '+(valid&&Number.isInteger(state.poco_mm)?state.poco_mm+' mm':'Sem dados')+' · Caixa: '+(valid&&Number.isInteger(state.caixa_mm)?state.caixa_mm+' mm':'Sem dados')+' · sinais recebidos não comprovam presença dos sensores.';}
 }
 socket.on('estado_sistema',render);socket.on('disconnect',()=>render({connected:false,pumps:[null,null,null]}));
 const response=await window.sdaRequest('/api/estado');if(response.ok)render(await response.json());
});
