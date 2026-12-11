'use strict';
const path=require('node:path');
const {PhysicalDiagnostic}=require('../monitoring/physical-diagnostic');
const {ObserverSerial}=require('../monitoring/observer-serial');
const {SettingsService}=require('./settings');
const {limits}=require('../pump-control');
function createPhysicalDiagnosticService(io,store,cfg,options={}){
 if(cfg.simulate||cfg.ngrok||cfg.host!=='127.0.0.1'||cfg.reservoirMonitorMode!=='off')throw Error('Modo diagnóstico deve permanecer local, sem simulação operacional ou ngrok.');
 const receiver=new PhysicalDiagnostic({staleMs:cfg.dataStaleMs||3500});
 const transport=new ObserverSerial({directory:path.join(path.dirname(cfg.settingsFile),'diagnostic-leases'),baudRate:115200,...options.diagnosticSerial});
 const settings=new SettingsService({file:cfg.settingsFile,flows:cfg.flows});
 let buffer='',overflow=false,connection='DISCONNECTED',port=null,closed=false,lastSaved=0,lastConnected=false,operations=Promise.resolve();
 const blocked=()=>Promise.reject(Object.assign(Error('Diagnóstico somente leitura: bombas, AUTO e configurações operacionais bloqueados. Nenhum comando enviado.'),{status:409}));
 const event=async(tipo,severidade,mensagem)=>{const row=await store.event({tipo,severidade,mensagem,simulado:false});io.emit('evento',row);return row;};
 function snapshot(){const s={...receiver.snapshot({hardwareCalibrationHash:cfg.diagnosticCalibrationHash}),limites:limits,firmwareManualCompativel:false,manualPolicy:true,pumpSources:['HARDWARE','HARDWARE','HARDWARE']};
  const levels=options.reservoirMonitor?.snapshot(s);s.poco=levels?.reservoirs.poco.percent??null;s.caixa=levels?.reservoirs.caixa.percent??null;return s;}
 function status(){const s=snapshot();return {selected:true,profileReady:true,connection:s.connected?'CONNECTED':connection==='CONNECTED'?'COMMUNICATION_LOST':connection,port,readOnly:true,baudRate:115200};}
 function broadcast(){const s=snapshot();io.emit('estado_sistema',s);io.emit('status_bomba',null);io.emit('system_status',{simulate:false,...store.status()});io.emit('dados_sensores',`NaN,${s.caixa===null?'NaN':((100-s.caixa)*11/100).toFixed(2)},${s.temperatura??'NaN'},${s.umidade_ar??'NaN'}`);
  if(s.connected!==lastConnected){lastConnected=s.connected;operations=operations.then(()=>event(s.connected?'diagnostico_conectado':'diagnostico_sem_dados','aviso',s.connected?'Diagnóstico físico somente leitura; bombas bloqueadas.':'Diagnóstico físico sem telemetria recente.')).catch(()=>{});}
  if(s.connected&&Date.now()-lastSaved>=cfg.saveSeconds*1000){lastSaved=Date.now();operations=operations.then(()=>store.reading({solo:null,temperatura:s.temperatura,umidade_ar:s.umidade_ar,nivel_rio:null,nivel_poco:s.poco,nivel_caixa:s.caixa,bombas:[null,null,null],boias:[null,null,null,null,null],modo:'MANUAL',simulado:false})).catch(()=>{});}}
 function receive(text){for(const byte of text){if(byte==='\n'){if(!overflow&&receiver.receive(buffer+'\n')){connection=receiver.state?'CONNECTED':receiver.ready?'WAIT_SAMPLES':'WAIT_IDENTITY';broadcast();}buffer='';overflow=false;}else if(!overflow){buffer+=byte;if(buffer.length>512){buffer='';overflow=true;}}}}
 async function disconnect(){receiver.reset();buffer='';overflow=false;connection='DISCONNECTED';port=null;await transport.close();broadcast();return status();}
 async function connect(body){if(closed||body.confirmUsbReset!==true)throw Object.assign(Error('Confirme isolamento das cargas e autorização para reset USB.'),{status:409});
  receiver.reset();buffer='';overflow=false;connection='CONNECTING';port=body.port;
  try{await transport.open(body.port,e=>{if(e.type==='data')receive(e.text);else{receiver.reset();connection=e.type==='error'?'FAULT':'DISCONNECTED';broadcast();}});if(!receiver.ready)connection='WAIT_IDENTITY';return status();}catch(error){await disconnect();throw error;}}
 function initial(socket,userId){socket.emit('config_atual',store.schedule(userId));socket.emit('historico_grafico',[]);socket.emit('estado_sistema',snapshot());socket.emit('status_bomba',null);socket.emit('system_status',{simulate:false,...store.status()});}
 const timer=setInterval(broadcast,1000);timer.unref();
 return {diagnosticReadOnly:true,ready:Promise.resolve(),snapshot,status,connect,disconnect,initial,settings,event,irrigationPending:()=>false,
  command:blocked,pump:blocked,pumpId:blocked,stop:blocked,emergencyStop:blocked,runScheduled:blocked,simulationControl:blocked,
  async close(){closed=true;clearInterval(timer);await disconnect();await operations;}};
}
module.exports={createPhysicalDiagnosticService};
