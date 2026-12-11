const {EventEmitter}=require('node:events');
const {encode,decode}=require('./protocol');
const blockedReasons={1:'retenção de partida após reinício',2:'origem sem água',3:'destino cheio',4:'sensor inválido, ausente, vencido ou contraditório',5:'intervalo mínimo entre ciclos',6:'tempo máximo de ciclo',7:'limite de bombas simultâneas',8:'intervalo entre partidas',9:'solo já úmido',10:'sequência repetida ou antiga',11:'frame ou checksum inválido',12:'parâmetro ou modo inválido'};
class DeviceLink extends EventEmitter{
 constructor(send,{clock=Date.now,ackMs=2500,staleMs=3500,heartbeatQuietMs=0}={}){super();this.send=send;this.clock=clock;this.ackMs=ackMs;this.staleMs=staleMs;this.heartbeatQuietMs=heartbeatQuietMs;this.quietUntil=0;this.quietTimer=null;this.seq=0;this.lastSeq=null;this.pending=new Map();this.waiting=[];this.state=null;this.at=0;this.rejected=0;}
 receive(line){
  let frame;try{frame=decode(line);}catch{this.rejected++;this.emit('discard','invalid');return false;}
  const {seq,data}=frame;
  if(data.type==='boot'){
   // Boot só é aceito com seq=0; não produz estado ligado nem confirma comando.
   if(seq!==0){this.rejected++;return false;}this.reset('Arduino reiniciado.');this.manualSafe=data.manualSafe===true;this.physicalProfile=data.profile;this.physicalFloatCount=data.physicalFloatCount===2?2:5;this.hardwareConfigHash=data.configHash;this.testOnly=data.testOnly===true;this.baudRate=data.baud;this.lastSeq=seq;this.emit('boot');return true;
  }
  if(this.lastSeq!==null){const delta=(seq-this.lastSeq)>>>0;if(delta===0||delta>=0x80000000){this.rejected++;this.emit('discard','sequence');return false;}}
  this.lastSeq=seq;
  if(data.type==='state'){this.state={...data,v:1,seq};this.at=this.clock();this.emit('state',this.snapshot());this.emit('telemetry',this.snapshot());}
  else if(data.type==='ack'){
   const pending=this.pending.get(data.cmd);if(!pending)return true;
   clearTimeout(pending.timer);this.pending.delete(data.cmd);
   if(data.ok&&pending.data.cmd==='heartbeat')this.quietUntil=this.clock()+this.heartbeatQuietMs;
   queueMicrotask(()=>this.flush());
   if(this.state){this.state={...this.state,pumps:[...data.pumps],modo:data.modo};this.emit('state',this.snapshot());}
   if(data.ok)pending.resolve(data);else pending.reject(Object.assign(new Error('Comando bloqueado pelo controlador: '+(blockedReasons[data.code]||'trava de segurança')+' (código '+data.code+').'),{status:409,code:data.code}));
  }
  return true;
 }
 snapshot(){
  const connected=!!this.state&&this.clock()-this.at<=this.staleMs;
  const visible={...this.state};
  if(!connected){for(const key of ['solo','solo_bruto','temperatura','umidade_ar','caixa','caixa_mm','poco_mm','rio','poco','modo','alertas'])visible[key]=null;visible.boias=[null,null,null,null,null];if(visible.boias_max)visible.boias_max=[null,null];}
  return {...visible,connected,receivedAt:this.at,pumps:connected?this.state.pumps:[null,null,null],rejected:this.rejected};
 }
 cancelWaiting(predicate,message='Comando cancelado por uma parada prioritária.',status=409){
  const keep=[];for(const job of this.waiting){if(predicate(job.data))job.reject(Object.assign(new Error(message),{status}));else keep.push(job);}this.waiting=keep;
 }
 command(data,{priority=false}={}){
  if(this.waiting.length>=16)return Promise.reject(Object.assign(new Error('Fila de comandos cheia.'),{status:429}));
  return new Promise((resolve,reject)=>{const job={data,resolve,reject};if(priority)this.waiting.unshift(job);else this.waiting.push(job);this.flush();});
 }
 flush(){
  if(this.pending.size||!this.waiting.length)return;
  const quiet=this.quietUntil-this.clock();if(quiet>0){if(!this.quietTimer){this.quietTimer=setTimeout(()=>{this.quietTimer=null;this.flush();},quiet);this.quietTimer.unref();}return;}
  const {data,resolve,reject}=this.waiting.shift(),seq=this.seq=(this.seq+1)>>>0;
  const timer=setTimeout(()=>{this.pending.delete(seq);reject(Object.assign(new Error('Arduino não confirmou o comando; estado físico não presumido.'),{status:504}));this.cancelWaiting(d=>!(d.cmd==='pump'&&!d.on),'Confirmação perdida; novo acionamento exige dados recentes.');this.state=null;this.at=0;this.emit('state',this.snapshot());this.flush();},this.ackMs);timer.unref();
  this.pending.set(seq,{resolve,reject,timer,data});
  try{this.send(encode(seq,data));}catch(error){clearTimeout(timer);this.pending.delete(seq);reject(error);queueMicrotask(()=>this.flush());}
 }
 reset(message='Conexão serial interrompida.'){
  clearTimeout(this.quietTimer);this.quietTimer=null;this.quietUntil=0;this.hardwareConfigHash=null;this.testOnly=false;this.baudRate=null;
  for(const pending of this.pending.values()){clearTimeout(pending.timer);pending.reject(Object.assign(new Error(message),{status:503}));}
  for(const pending of this.waiting)pending.reject(Object.assign(new Error(message),{status:503}));this.waiting=[];
  this.pending.clear();this.lastSeq=null;this.state=null;this.at=0;this.manualSafe=false;this.physicalProfile=null;this.physicalFloatCount=null;this.emit('state',this.snapshot());
 }
 close(){this.reset('Conexão encerrada.');this.removeAllListeners();}
}
module.exports={DeviceLink};
