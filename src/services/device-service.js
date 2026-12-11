const {IrrigationDemo}=require('./irrigation-demo');
const {DeviceLink}=require('../device-link');
const {SimulatedBoard}=require('../simulated-board');
const {SerialTransport}=require('../serial-transport');
const {limits}=require('../pump-control');
const {Scheduler}=require('./scheduler');
const {SettingsService}=require('./settings');
const {createLogger}=require('../logger');
const {loadProfile,validateProfile,BUILD}=require('./operational-hardware');
function createDeviceService(io,store,cfg,options={}){
 if(cfg.physicalDiagnostic)return require('./physical-diagnostic-service').createPhysicalDiagnosticService(io,store,cfg,options);
 const logger=options.logger||createLogger();
 const settings=options.settings||new SettingsService({file:cfg.settingsFile,flows:cfg.flows});
 const hardwareProfile=cfg.simulate?null:options.hardwareProfile?validateProfile(options.hardwareProfile):loadProfile(cfg.hardwareProfileFile);
 const integrated=hardwareProfile?.schema===3;
 if(hardwareProfile?.isolatedOutputTest&&(cfg.ngrok||cfg.host!=='127.0.0.1'))throw Error('Teste de saídas isoladas exige acesso exclusivamente local.');
 const identityReady=()=>!!hardwareProfile&&link.manualSafe===true&&!link.testOnly&&link.physicalProfile===hardwareProfile.build&&(!integrated||link.baudRate===hardwareProfile.baudRate&&link.hardwareConfigHash===require('./integrated-hardware').profileHash(hardwareProfile));
 const physicalReady=(id)=>identityReady()&&(!integrated||hardwareProfile.isolatedOutputTest||id===undefined||require('./integrated-hardware').monitorMatches(hardwareProfile,options.reservoirMonitor,id));
 let demo,transport,history=[],lastSaved=0,lastAlert=null,lastConnectivity=null,thresholds='',generation=0;
 let effectiveThresholds={dry:limits.dry,wet:limits.wet},scheduledReturn=null;
 let recoveryPending=true,recovering=null;
 let heartbeatBusy=false,housekeepingBusy=false,closed=false,paused=false;
 let previous=[null,null,null],active=[null,null,null],contexts=[null,null,null];
 let operations=store.recoverActions(),controls=[],controlBusy=false,controlEpoch=0,emergency=false,autoAuthorized=false;
 const link=new DeviceLink(line=>transport.write(line),{staleMs:cfg.dataStaleMs||5000,heartbeatQuietMs:integrated?250:0});
 const ready=operations;
 async function event(tipo,severidade,mensagem){
  const row=await store.event({tipo,severidade,mensagem,simulado:cfg.simulate});
  io.emit('evento',row);if(severidade==='erro')logger.error(tipo);return row;
 }
 const source=()=>cfg.simulate?'SIMULAÇÃO':'HARDWARE';
 function snapshot(){const result={...link.snapshot(),simulate:cfg.simulate,source:source(),limites:limits,limiaresOperacionais:{...effectiveThresholds},dataStaleMs:link.staleMs,emergency,manualPolicy:true,operacaoPreparada:!recoveryPending,firmwareManualCompativel:cfg.simulate||physicalReady(),hardwareProfileApproved:!!hardwareProfile,hardwareCalibrationHash:hardwareProfile?.reservoirConfigSha256??null,physicalFloatCount:cfg.simulate?5:link.physicalFloatCount??2,pumpSources:cfg.simulate?['SIMULATION','SIMULATION','SIMULATION']:[0,1,2].map(i=>hardwareProfile?.pumpOutputs[i]===false?'ILLUSTRATIVE_SIMULATION':'HARDWARE'),...(!cfg.simulate&&!hardwareProfile?{connectionIssue:'Perfil físico bloqueado; aprovação técnica pendente.'}:{}),...(demo?{demo:demo.snapshot()}:{} )};
  if(!cfg.simulate){if(!physicalReady()){result.connected=false;result.pumps=[null,null,null];result.modo=null;result.connectionIssue='Firmware/configuração física não confirmados; comandos bloqueados.';}result.boiasMax=result.physicalFloatCount===2?(result.boias_max??[result.boias?.[2]??null,result.boias?.[4]??null]):undefined;if(integrated)result.pumpSources=hardwareProfile.pumpOutputs.map(on=>on?'HARDWARE':'DISABLED');const monitored=options.reservoirMonitor?.snapshot(result);result.rio=null;result.poco=monitored?.reservoirs.poco.percent??null;result.caixa=monitored?.reservoirs.caixa.percent??null;}
  if(cfg.simulate&&result.modo==='MANUAL')result.limites={...limits,max:3,gap:0,off:[0,0,0]};
  result.manualSimulationFree=cfg.simulate&&result.modo==='MANUAL'&&transport instanceof SimulatedBoard&&!transport.control.manualSimulationFinite;
  result.isolatedOutputTest=hardwareProfile?.isolatedOutputTest===true;
  if(result.isolatedOutputTest)result.limites={...limits,max:1,cycles:[15000,15000,15000]};
  return result;
 }
 function queueOperation(fn){operations=operations.then(fn).catch(()=>{logger.error('persistencia_operacional');});return operations;}
 async function transitions(state){
  if(!state.connected){
   for(let i=0;i<3;i++){
    if(active[i])await store.finishAction(active[i],{status:'incerta',reason:'Sem confirmação recente; término físico desconhecido.'});
    else if(contexts[i]?.reservation)await store.finishAction(contexts[i].reservation,{status:'incerta',reason:'Conexão perdida com pedido em fila.'});
   }
   active=[null,null,null];contexts=[null,null,null];previous=[null,null,null];return;
  }
  for(let i=0;i<3;i++){
   if(state.pumps[i]&&previous[i]!==true){const ctx=contexts[i]||{};
    active[i]=await store.startAction({bomba:i+1,origem:ctx.origin||'auto',userId:ctx.userId??null,profileId:ctx.profileId??null,reservation:ctx.reservation??null,simulate:cfg.simulate,flow:settings.get().vazoes_l_min[i]});
    await event('bomba_ligada','info','Saída da bomba '+(i+1)+' confirmada pelo controlador.');
   }else if(!state.pumps[i]&&previous[i]===true){
    if(i===2&&contexts[i]?.origin==='agendada'&&scheduledReturn){
     scheduledReturn.completed=!!(state.alertas&64)&&!(state.alertas&47);
     if(!scheduledReturn.completed)scheduledReturn=null;
    }
    if(active[i])await store.finishAction(active[i]);active[i]=null;contexts[i]=null;
    await event('bomba_desligada','info','Saída da bomba '+(i+1)+' desligada; volume permanece ESTIMATIVA.');
   }
  }
  previous=[...state.pumps];
 }
 function broadcast(){
  const state=snapshot();io.emit('estado_sistema',state);io.emit('status_bomba',state.connected?state.pumps[2]:null);
  if(!state.connected)io.emit('dados_sensores','NaN,NaN,NaN,NaN');
  else io.emit('dados_sensores',`${state.solo===null?'NaN':Math.round(1023-state.solo/100*1023)},${state.caixa===null?'NaN':((100-state.caixa)*11/100).toFixed(2)},${state.temperatura??'NaN'},${state.umidade_ar??'NaN'}`);
  if(state.connected!==lastConnectivity){const was=lastConnectivity;lastConnectivity=state.connected;
   if(was!==null||state.connected)queueOperation(()=>event(state.connected?'controlador_conectado':'controlador_desconectado',state.connected?'info':'aviso',state.connected?source()+' conectada com dados recentes.':(cfg.simulate?'Simulação sem dados recentes.':'Arduino desconectado — sem dados.')));
   if(!state.connected){generation++;autoAuthorized=false;recoveryPending=true;cancelControls('Conexão perdida; solicite novamente.',503);queueOperation(()=>transitions(state));}
  }
  if(state.connected){
   queueOperation(()=>transitions(state));
   if(state.alertas!==lastAlert){lastAlert=state.alertas;queueOperation(()=>event('alertas_controlador',state.alertas?'aviso':'info',state.alertas?'Alertas de segurança ativos: máscara '+state.alertas+'.':'Alertas de segurança normalizados.'));}
  }
 }
 link.on('state',broadcast);
 link.on('telemetry',state=>{if(state.solo!==null){history.push({hora:new Date().toLocaleTimeString('pt-BR'),umidade:state.solo});history=history.slice(-60);io.emit('historico_grafico',history);}});
 let lastDiscard=0;link.on('discard',()=>{if(Date.now()-lastDiscard>10000){lastDiscard=Date.now();queueOperation(()=>event('serial_corrompida','aviso','Frame inválido ou repetido descartado; dados anteriores não foram renovados.'));}});
 link.on('boot',()=>{thresholds='';effectiveThresholds={dry:limits.dry,wet:limits.wet};generation++;autoAuthorized=false;recoveryPending=true;cancelControls('Controlador reiniciado; pedidos descartados.',503);queueOperation(()=>event('controlador_reiniciado','aviso','Controlador reiniciado; MANUAL será reconciliado sem reenviar comandos antigos.'));});
 const receive=line=>{if(!paused)link.receive(line);};
 if(!cfg.simulate&&(!hardwareProfile||cfg.reservoirMonitorMode==='hardware'||!/^COM[1-9][0-9]{0,3}$/i.test(cfg.serialPath||''))){transport={write(){throw Object.assign(new Error('Perfil físico/porta explícita pendente; controlador indisponível.'),{status:503});},close(){}};}
 else transport=options.transportFactory?options.transportFactory(receive,message=>link.reset(message)):(cfg.simulate?new SimulatedBoard(receive):new SerialTransport(receive,message=>link.reset(message),{path:cfg.serialPath,reconnectMs:cfg.serialReconnectMs||3000,baudRate:hardwareProfile?.baudRate||9600}));
 function cancelControls(reason,status=409){scheduledReturn=null;controlEpoch++;for(const job of controls)job.reject(Object.assign(new Error(reason),{status}));controls=[];link.cancelWaiting(data=>data.cmd!=='heartbeat',reason,status);}
 async function flushControls(){if(controlBusy||!controls.length)return;const job=controls.shift();controlBusy=true;try{if(closed||job.generation!==generation)throw Object.assign(new Error('Conexão mudou antes do comando; solicite novamente.'),{status:503});job.resolve(await job.fn());}catch(error){job.reject(error);}finally{controlBusy=false;void flushControls();}}
 function serialize(fn,{priority=false}={}){return new Promise((resolve,reject)=>{const job={fn,resolve,reject,generation};if(priority)controls.unshift(job);else controls.push(job);void flushControls();});}
 function checkEpoch(epoch){if(epoch!==controlEpoch)throw Object.assign(new Error('Solicitação substituída por parada, troca de modo ou perda de conexão; não será reenviada.'),{status:snapshot().connected?409:503});}
 async function rawCommand(data,sendOptions){const safeStop=data.cmd==='pump'&&!data.on||data.cmd==='setMode'&&data.mode==='MANUAL';const stoppingKnownHardware=!cfg.simulate&&safeStop&&identityReady()&&link.snapshot().connected;if(!snapshot().connected&&!stoppingKnownHardware)throw Object.assign(new Error('Arduino desconectado ou sem dados recentes. Comando bloqueado.'),{status:503});if(!cfg.simulate&&!physicalReady(data.cmd==='pump'&&data.on?data.id:undefined)&&!stoppingKnownHardware)throw Object.assign(new Error(data.cmd==='pump'?'B0'+data.id+': calibração necessária ou identidade física não confirmada.':'Firmware/perfil operacional incompatível; validação pendente.'),{status:503});if(!cfg.simulate&&integrated&&data.cmd==='setMode'&&data.mode==='AUTO'&&!require('./integrated-hardware').monitorMatches(hardwareProfile,options.reservoirMonitor))throw Object.assign(new Error('AUTO: calibrações das saídas habilitadas não confirmadas.'),{status:409});const ack=await link.command(data,sendOptions);
  if(data.cmd==='setMode'&&(ack.modo!==data.mode||data.mode==='MANUAL'&&ack.pumps.some(Boolean))||data.cmd==='pump'&&(!data.on&&ack.pumps[data.id-1]!==false||integrated&&data.on&&ack.pumps[data.id-1]!==true)){link.reset('ACK incompatível com o estado solicitado.');throw Object.assign(new Error('Estado solicitado não confirmado; confira a comunicação.'),{status:503});}
  if(data.cmd==='setThresholds')effectiveThresholds={dry:data.dry,wet:data.wet};return ack;}
 async function recoverManual(){
  if(!recoveryPending)return;if(recovering)return recovering;
  if(cfg.simulate&&snapshot().modo==='MANUAL'&&transport instanceof SimulatedBoard&&!transport.control.manualSimulationFinite){recoveryPending=false;autoAuthorized=false;return;}
  const expected=generation;recovering=(async()=>{const ack=await rawCommand({cmd:'setMode',mode:'MANUAL'},{priority:true});if(expected!==generation)throw Object.assign(new Error('Conexão mudou durante reconciliação.'),{status:503});if(ack.modo!=='MANUAL'||ack.pumps.some(Boolean))throw Object.assign(new Error('MANUAL sem desligamento global confirmado.'),{status:503});recoveryPending=false;autoAuthorized=false;})();
  try{await recovering;}finally{recovering=null;}
 }
 async function cancelPending(reason){for(let i=0;i<3;i++)if(contexts[i]&&!active[i]){if(contexts[i].reservation)await store.finishAction(contexts[i].reservation,{status:'bloqueada',reason});contexts[i]=null;}}
 async function command(data,context={}){if(demo?.active){if(data.cmd==='setMode'&&data.mode==='MANUAL')await demo.action('stop',context.userId);else throw Object.assign(new Error('Encerre a demonstração antes de trocar o modo ou configurar o controlador.'),{status:409});}
  const modeChange=data.cmd==='setMode';if(modeChange){cancelControls('Troca explícita de modo substituiu pedidos pendentes.');autoAuthorized=false;}
  const epoch=controlEpoch;return serialize(async()=>{
  checkEpoch(epoch);
  if(modeChange&&data.mode==='AUTO'){await recoverManual();checkEpoch(epoch);}
  if(data.cmd==='setMode'){await cancelPending('Troca de modo cancelou pedido em fila.');}
  const ack=await rawCommand(data,{priority:modeChange});checkEpoch(epoch);await operations;
  if(modeChange){recoveryPending=false;autoAuthorized=data.mode==='AUTO';if(autoAuthorized)emergency=false;}
  await event('comando_confirmado','info','Comando '+data.cmd+' confirmado'+(context.userId?' pela conta '+context.userId:'')+'.');return ack;
 },{priority:modeChange});}
 async function prepareManual(priority=false){if(snapshot().modo!=='MANUAL'){await rawCommand({cmd:'setMode',mode:'MANUAL'},{priority});await operations;}}
 async function startPump(id,on,ms,context,epoch=controlEpoch){
  checkEpoch(epoch);if(on&&emergency)throw Object.assign(new Error('Parada de emergência ativa; MASTER deve autorizar AUTO para reativar.'),{status:409});
  await recoverManual();checkEpoch(epoch);
  await prepareManual(!on);
  checkEpoch(epoch);autoAuthorized=false;
  if(!on&&contexts[id-1]&&!active[id-1]){if(contexts[id-1].reservation)await store.finishAction(contexts[id-1].reservation,{status:'bloqueada',reason:'Pedido cancelado antes de ligar.'});contexts[id-1]=null;}
  if(on)contexts[id-1]=context;
  try{const ack=await rawCommand({cmd:'pump',id,on,ms},{priority:!on});await operations;await event(on?'comando_manual':'parada_manual','info','Bomba '+id+': '+(on?'pedido aceito':'desligamento confirmado')+(context.userId?' pela conta '+context.userId:'')+'.');return ack;}
  catch(error){if(!active[id-1])contexts[id-1]=null;await event('comando_bloqueado','aviso',error.message);throw error;}
 }
 async function pumpId(id,on,ms=0,context={}){
  if(on&&hardwareProfile?.isolatedOutputTest&&ms>15000)throw Object.assign(new Error('Ensaio de saídas isoladas: máximo de 15 segundos por saída.'),{status:400});
  if(cfg.simulate&&typeof ms==='number'&&Number.isFinite(ms)&&ms>=0)ms=0;
  if(!cfg.simulate&&on&&hardwareProfile?.pumpOutputs[id-1]===false)throw Object.assign(new Error('Saída B0'+id+' bloqueada no perfil físico; proteção/revisão pendente.'),{status:409});
  if(!Number.isInteger(id)||id<1||id>3||typeof on!=='boolean'||!Number.isInteger(ms)||ms<0||ms>limits.cycles[id-1])throw Object.assign(new Error('Bomba ou duração inválida (respeite o máximo por ciclo).'),{status:400});
  if(demo?.active&&context.origin!=='demonstracao')await demo.action('stop',context.userId);
  scheduledReturn=null;
  if(context.origin!=='demonstracao')autoAuthorized=false;
  if(!on){cancelControls('Parada manual prioritária cancelou pedidos pendentes.');autoAuthorized=false;await cancelPending('Parada manual cancelou pedidos em espera.');}
  const epoch=controlEpoch;return serialize(()=>startPump(id,on,ms,{origin:'manual',...context},epoch),{priority:!on});
 }
 async function emergencyStop(context={}){
  emergency=true;autoAuthorized=false;cancelControls('Parada de emergência cancelou pedidos pendentes.');
  // Não interrompe bytes já transmitidos; o desligamento espera o frame em voo.
  return serialize(async()=>{await cancelPending('Parada de emergência.');const ack=await rawCommand({cmd:'setMode',mode:'MANUAL'},{priority:true});await operations;await event('parada_emergencia','aviso','Parada global confirmada pelo controlador'+(context.userId?'; conta '+context.userId:'')+'.');return ack;},{priority:true});
 }
 async function pump(minutes,context){if(!Number.isInteger(minutes)||minutes<1||minutes*60000>limits.cycles[2])throw Object.assign(new Error('Duração excede o limite seguro da bomba 3.'),{status:400});return pumpId(3,true,minutes*60000,context);}
 const device={snapshot,irrigationPending:()=>!!contexts[2]||snapshot().pumps[2]===true,
  runScheduled:(row,profile,reservation,userId)=>serialize(async()=>{
   if(emergency||!autoAuthorized||snapshot().modo!=='AUTO')throw Object.assign(new Error('Agendamento bloqueado: automação suspensa em MANUAL; retomada exclusiva do MASTER.'),{status:409});
   if(demo?.active)throw Object.assign(new Error('Demonstração simulada em execução; agendamento bloqueado.'),{status:409});
   if(contexts[2]||snapshot().pumps[2])throw Object.assign(new Error('Outra irrigação já ocupa a bomba.'),{status:409});
   const epoch=controlEpoch,returnThresholds={...effectiveThresholds};await prepareManual();checkEpoch(epoch);const dry=Number(profile.limite_umidade),wet=Math.min(100,dry+15);
   await rawCommand({cmd:'setThresholds',dry,wet});thresholds=dry+':'+wet;
   // Uma atualização de sensor entre reserva e comando continua sujeita ao firmware.
   checkEpoch(epoch);const ack=await startPump(3,true,row.duracao*60000,{origin:'agendada',userId,profileId:profile.id,reservation},epoch);
   checkEpoch(epoch);scheduledReturn={epoch,generation,thresholds:returnThresholds,completed:false};return ack;
  })};
 const scheduler=new Scheduler({store,device,simulate:cfg.simulate,timeZone:cfg.scheduleTimeZone,event});
 function initial(socket,userId){socket.emit('config_atual',store.schedule(userId));socket.emit('historico_grafico',history);socket.emit('estado_sistema',snapshot());socket.emit('status_bomba',snapshot().pumps[2]);socket.emit('system_status',{simulate:cfg.simulate,...store.status()});}
 const heartbeat=setInterval(async()=>{if(heartbeatBusy||!snapshot().connected||closed||!cfg.simulate&&!physicalReady())return;heartbeatBusy=true;try{await link.command({cmd:'heartbeat'});}catch{}finally{heartbeatBusy=false;}},Math.min(2000,Math.floor(limits.heartbeat/3)));heartbeat.unref();
 async function tick(){
  if(housekeepingBusy||closed)return;housekeepingBusy=true;
  try{
   await ready;broadcast();await operations;io.emit('system_status',{simulate:cfg.simulate,...store.status()});
   if(scheduledReturn?.completed){const completed=scheduledReturn;
    await serialize(async()=>{checkEpoch(completed.epoch);const current=snapshot();
     if(scheduledReturn!==completed||completed.generation!==generation||emergency||recoveryPending||!current.connected||current.modo!=='MANUAL'||current.pumps.some(Boolean)||current.alertas&47)return;
     await rawCommand({cmd:'setThresholds',...completed.thresholds});checkEpoch(completed.epoch);
     if(scheduledReturn!==completed)return;
     await rawCommand({cmd:'setMode',mode:'AUTO'});checkEpoch(completed.epoch);autoAuthorized=true;thresholds=completed.thresholds.dry+':'+completed.thresholds.wet;
     await event('agendamento_auto_restaurado','info','Ciclo programado encerrado pelo controlador; AUTO previamente autorizado restaurado.');
    });if(scheduledReturn===completed)scheduledReturn=null;
   }
   const state=snapshot();if(!state.connected){if(demo?.active)await demo.tick();return;}
   if(recoveryPending)await serialize(()=>recoverManual());
   const owner=store.users.find(u=>u.ativo&&u.nivel==='master');const profiles=owner?store.profiles.filter(p=>p.usuario_id===owner.id):[];
   const selected=profiles.find(p=>p.selecionado)||profiles[0];
   if(selected&&state.modo==='AUTO'&&autoAuthorized&&!contexts[2]&&!demo?.active){const dry=Number(selected.limite_umidade),wet=Math.min(100,dry+15),key=dry+':'+wet;if(thresholds!==key){await serialize(()=>rawCommand({cmd:'setThresholds',dry,wet}));thresholds=key;}}
   if(demo?.active)await demo.tick();else await scheduler.tick();
   if(Date.now()-lastSaved>=cfg.saveSeconds*1000){lastSaved=Date.now();const current=snapshot();if(current.connected)await store.reading({solo:current.solo,temperatura:current.temperatura,umidade_ar:current.umidade_ar,nivel_rio:current.rio??null,nivel_poco:current.poco??null,nivel_caixa:current.caixa,bombas:current.pumps,boias:current.boias,modo:current.modo,simulado:cfg.simulate});}
  }catch{logger.error('sincronizacao_controlador');}finally{housekeepingBusy=false;}
 }
 const timer=setInterval(tick,Math.min(1000,Math.max(100,Math.floor(link.staleMs/2))));timer.unref();
 async function simulationControl(data,userId){
  if(!cfg.simulate)throw Object.assign(new Error('Controle de demonstração disponível apenas em SIMULAÇÃO.'),{status:400});
  if(data.demo!==undefined){if(Object.keys(data).length!==1||!demo)throw Object.assign(new Error('Demonstração disponível somente no simulador interno.'),{status:400});if(['start','restart'].includes(data.demo)&&store.schedules.some(s=>s.ativo))throw Object.assign(new Error('Desative os agendamentos simulados antes de preparar a gravação.'),{status:409});paused=false;const result=await demo.action(data.demo,userId);transport.telemetry();return {simulate:true,demo:result};}
  if(demo?.active)throw Object.assign(new Error('Encerre a demonstração antes de alterar o cenário ou pausar a telemetria.'),{status:409});
  if(Object.keys(data).some(k=>!['paused','scenario'].includes(k))||(data.paused!==undefined&&typeof data.paused!=='boolean')||(data.scenario!==undefined&&!['normal','rio_seco','caixa_baixa','solo_seco','erro_dht'].includes(data.scenario)))throw Object.assign(new Error('Cenário inválido.'),{status:400});
  if(data.paused!==undefined)paused=data.paused;
  if(data.scenario){transport.faults={};transport.river=data.scenario==='rio_seco'?0:80;transport.box=data.scenario==='caixa_baixa'?5:60;transport.soil=data.scenario==='solo_seco'?10:42;if(data.scenario==='erro_dht')transport.faults.dht=true;}
  if(!paused&&typeof transport.telemetry==='function')transport.telemetry();
  queueOperation(()=>event('simulacao_cenario','info','Cenário de SIMULAÇÃO atualizado.'));return {simulate:true,paused,scenario:data.scenario};
 }
 if(cfg.simulate&&transport instanceof SimulatedBoard){
  demo=new IrrigationDemo({read:snapshot,readWet:()=>transport.control.wet,reset:()=>{transport.prepareDemo();demo.targetWet=transport.control.wet;},freeze:value=>{transport.physicsPaused=value;},pump:(id,userId)=>pumpId(id,true,limits.cycles[id-1],{origin:'demonstracao',userId}),stopAll:()=>serialize(async()=>{await cancelPending('Demonstração cancelou pedidos em fila.');await rawCommand({cmd:'setMode',mode:'MANUAL'});await operations;}),event,clock:options.clock||Date.now,...options.demoTiming});
 }
 return {ready,pump,pumpId,stop:context=>pumpId(3,false,0,context),emergencyStop,command,initial,snapshot,link,settings,scheduler,event,simulationControl,tick,drain:()=>operations,
  async close(){closed=true;clearInterval(heartbeat);clearInterval(timer);transport.close();link.close();await operations;}
 };
}
module.exports={createDeviceService};
