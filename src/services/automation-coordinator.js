'use strict';
// Opt-in experimental AUT-2C. Não importado por server/device-service/scheduler v1.
const crypto=require('node:crypto');
const {limits}=require('../pump-control');
const error=(status,message)=>Object.assign(new Error(message),{status});
const pending=c=>['QUEUED','SENT','ACCEPTED_PENDING'].includes(c.status);
class AutomationCoordinator {
 constructor({store,authorize,transport,clock=Date.now,monotonic=()=>performance.now(),ackMs=2500,confirmationMs=5000,stateStaleMs=5000,heartbeatMs=10000,timers={setTimeout,clearTimeout}}){
  if(typeof authorize!=='function'||!store||!transport)throw new Error('Dependências explícitas obrigatórias.');
  if([ackMs,confirmationMs,stateStaleMs,heartbeatMs].some(v=>!Number.isFinite(v)||v<=0))throw new Error('Prazos inválidos.');
  this.store=store;this.authorize=authorize;this.transport=transport;this.clock=clock;this.contexts=new Map();this.inFlight=null;
  this.monotonic=monotonic;this.ackMs=ackMs;this.confirmationMs=confirmationMs;this.confirmationDeadlines=new Map();this.stateStaleMs=stateStaleMs;this.heartbeatMs=heartbeatMs;this.timers=timers;this.closed=false;
  this.linkAt=null;this.stateAt=null;this.heartbeatAt=null;this.lastHeartbeat=-1;this.lastMonotonic=null;this.reconciliation='UNAVAILABLE';this.lastKnown=null;this.controllerRevision=null;
  this.session=null;this.profile=null;this.compatible=false;this.confirmed='UNKNOWN';this.pumps=[null,null,null];this.mode=null;this.lastEvidence=-1;this.degraded=false;this.seenSessions=new Set();
  this.data=store.read();
  this.lastPersisted={desired:this.data.desired,revision:this.data.revision,at:null};
  for(const c of this.data.commands)if(pending(c)){c.status=c.status==='QUEUED'?'CANCELLED':'UNKNOWN';c.reason='PROCESS_RESTART';}
  if(this.data.desired==='ENABLED'){if(this.data.revision===0xffffffff)throw new Error('Revisão esgotada.');this.data.revision++;}
  this.data.desired='SUSPENDED';this.record('RECOVERY',null,null);this.persist();
 }
 record(type,actor,id){this.data.events.push({type,actor,id,at:this.clock()});}
 persist(){try{this.store.save(this.data);this.lastPersisted={desired:this.data.desired,revision:this.data.revision,at:this.clock()};return true;}catch{this.degraded=true;return false;}}
 snapshot(){
  this.tick();
  const last=[...this.data.commands].reverse().find(c=>['suspend','resume'].includes(c.kind));
  let phase='STATE_UNKNOWN';
  if(last?.status==='QUEUED')phase=last.kind==='suspend'?'SUSPENSION_REQUESTED':'RESUME_REQUESTED';
  else if(last&&['SENT','ACCEPTED_PENDING'].includes(last.status))phase=last.kind==='suspend'?'SUSPENSION_WAITING':'RESUME_WAITING';
  else if(last?.status==='UNKNOWN')phase=last.kind==='suspend'?'SUSPENSION_UNKNOWN':'RESUME_UNKNOWN';
  else if(this.confirmed==='SUSPENDED'&&this.pumps.every(v=>v===false))phase='SUSPENSION_CONFIRMED';
  else if(this.confirmed==='ENABLED')phase='RESUME_CONFIRMED';
  if(this.confirmed==='SUSPENDED'&&this.mode==='AUTO'&&!last?.status?.match(/QUEUED|SENT|ACCEPTED_PENDING/))phase='STATE_INCONSISTENT';
  if(['REVISION_MISMATCH','UNAUTHORIZED_ENABLE','POLICY_MISMATCH'].includes(this.reconciliation))phase='STATE_INCONSISTENT';
  if(this.degraded)phase='PERSISTENCE_UNAVAILABLE';else if(!this.compatible)phase='CONTROLLER_UNAVAILABLE';
  return {phase,reconciliation:this.reconciliation,desired:this.data.desired,confirmed:this.confirmed,pumps:[...this.pumps],mode:this.mode,session:this.session,revision:this.data.revision,persisted:!this.degraded,lastPersisted:{...this.lastPersisted},lastKnown:structuredClone(this.lastKnown),persistedStateStale:this.degraded||this.lastPersisted.revision!==this.data.revision||this.lastPersisted.desired!==this.data.desired,commands:structuredClone(this.data.commands),events:structuredClone(this.data.events)};
 }
 tick(){
  if(!this.store.healthy)this.degraded=true;
  if(this.closed||!this.compatible)return false;
  const now=this.monotonic();
  if(!Number.isFinite(now)||(this.lastMonotonic!==null&&now<this.lastMonotonic)){this.disconnect('CLOCK_UNCERTAIN');return false;}
  this.lastMonotonic=now;
  for(const c of this.data.commands)if(c.status==='ACCEPTED_PENDING'&&now>=(this.confirmationDeadlines.get(c.id)??Infinity)){
   this.disconnect('COMMAND_CONFIRMATION_TIMEOUT');return false;
  }
  if(now-(this.stateAt??this.linkAt)>=this.stateStaleMs){this.disconnect('STATE_STALE');return false;}
  if(now-this.heartbeatAt>=this.heartbeatMs){this.disconnect('HEARTBEAT_LOST');return false;}
  return true;
 }
 heartbeat(message){
  if(!this.tick()||message?.version!==2||message.session!==this.session||!Number.isInteger(message.sequence)||message.sequence<=this.lastHeartbeat||message.sequence>0xffffffff)return false;
  this.lastHeartbeat=message.sequence;this.heartbeatAt=this.monotonic();return true;
 }
 async actor(context){
  // Resolver do servidor deve consultar sessão/usuário atuais, não req.body.
  const principal=await this.authorize(context);
  if(!principal||principal.role!=='master'||principal.active!==true||!Number.isSafeInteger(principal.id)||principal.id<1)throw error(403,'Operação exclusiva do MASTER autorizado.');
  return principal.id;
 }
 connect(){
  if(this.closed)return false;
  const cap=this.transport.capabilities();this.disconnect('CONNECTION_CHANGED');
  if(cap?.version!==2||cap.suspension!==true||cap.fresh!==true||typeof cap.session!=='string'||!/^[a-f0-9]{16}$/.test(cap.session)||this.seenSessions.has(cap.session)||typeof cap.profile!=='string'||!/^[a-f0-9]{8}$/.test(cap.profile))return false;
  const now=this.monotonic();if(!Number.isFinite(now))return false;
  this.seenSessions.add(cap.session);this.compatible=true;this.session=cap.session;this.profile=cap.profile;this.lastEvidence=-1;this.lastHeartbeat=-1;
  this.linkAt=this.heartbeatAt=this.lastMonotonic=now;this.stateAt=null;this.controllerRevision=null;this.reconciliation='AWAITING_STATE';return true;
 }
 disconnect(reason='LINK_LOST'){
  this.record(reason,null,null);
  for(const c of this.data.commands)if(pending(c)){c.status=c.status==='QUEUED'?'CANCELLED':'UNKNOWN';c.reason=reason;this.record(c.status,c.actor,c.id);}
  if(this.data.desired==='ENABLED'&&this.data.revision<0xffffffff)this.data.revision++;
  this.data.desired='SUSPENDED';this.compatible=false;this.session=null;this.profile=null;this.confirmed='UNKNOWN';this.pumps=[null,null,null];this.mode=null;this.reconciliation=reason;this.persist();
 }
 async request(kind,context,options={}){
  if(!['suspend','resume','manual','schedule'].includes(kind))throw error(400,'Tipo inválido.');
  const actor=await this.actor(context);
  if(this.closed)throw error(503,'Coordenador encerrado.');this.tick();
  if(options.key!==undefined&&(typeof options.key!=='string'||!/^[a-zA-Z0-9:_.-]{1,120}$/.test(options.key)))throw error(400,'Chave inválida.');
  const previous=options.key&&this.data.commands.find(c=>c.actor===actor&&c.key===options.key);
  if(previous)return structuredClone(previous); // Nunca reenviar o pedido recuperado.
  const c={id:crypto.randomBytes(8).toString('hex'),kind,actor,key:options.key??null,session:this.session,revision:this.data.revision,status:'QUEUED',reason:null,at:this.clock(),profile:this.profile};
  const refuse=reason=>{c.status='REFUSED';c.reason=reason;this.data.commands.push(c);this.record('REFUSED',actor,c.id);this.persist();return structuredClone(c);};
  if(kind==='schedule'){
   if(typeof options.occurrence!=='string'||!options.occurrence||options.occurrence.length>180)throw error(400,'Ocorrência obrigatória.');
   if(this.data.occurrences.includes(options.occurrence))return refuse('OCCURRENCE_SEEN');
   this.data.occurrences.push(options.occurrence);
  }
  if(kind==='suspend'){
   const floor=Math.max(this.data.revision,this.controllerRevision??0);
   if(floor===0xffffffff)return refuse('REVISION_EXHAUSTED');
   this.data.revision=floor+1;c.revision=this.data.revision;this.data.desired='SUSPENDED';
   for(const old of this.data.commands)if(pending(old)){old.status=old.status==='QUEUED'?'CANCELLED':'UNKNOWN';old.reason='SUSPENSION_BARRIER';this.record(old.status,old.actor,old.id);}
  }else{
   if(this.degraded)return refuse('PERSISTENCE_UNAVAILABLE');
   if(!this.compatible||!this.profile||this.confirmed==='UNKNOWN'||options.profile!==this.profile)return refuse('NOT_RECONCILED');
   if(this.data.commands.some(old=>pending(old)&&['suspend','resume'].includes(old.kind)))return refuse('POLICY_PENDING');
   if(kind==='resume'){
    if(this.confirmed!=='SUSPENDED'||this.mode!=='MANUAL'||!this.pumps.every(v=>v===false)||options.conditionsValid!==true||this.data.revision>=0xfffffffe)return refuse('RESUME_CONDITIONS');
    this.data.revision++;c.revision=this.data.revision;this.data.desired='ENABLED';
   }else{
    if(!Number.isInteger(options.pump)||options.pump<1||options.pump>3||typeof options.on!=='boolean')throw error(400,'Bomba inválida.');
    c.pump=options.pump;c.on=options.on;c.durationMs=options.durationMs??0;
    if(kind==='schedule'){
     if(c.pump!==3||!c.on)return refuse('INVALID_OCCURRENCE');
     if(this.data.desired!=='ENABLED'||this.confirmed!=='ENABLED'||this.mode!=='AUTO')return refuse('AUTOMATION_SUSPENDED');
     if(this.pumps[2]||this.data.commands.some(old=>pending(old)&&old.pump===3))return refuse('ALREADY_RUNNING');
    }else if(this.confirmed!=='SUSPENDED'||this.mode!=='MANUAL')return refuse('MANUAL_NOT_CONFIRMED');
    if(c.on){
     if(!Number.isInteger(c.durationMs)||c.durationMs<1||c.durationMs>limits.cycles[c.pump-1])throw error(400,'Duração inválida.');
     if(options.conditionsValid!==true||!Array.isArray(options.blockers))return refuse('CONDITIONS_UNKNOWN');
     if(options.blockers.length)return refuse('CONTROLLER_GUARD');
    }
   }
  }
  this.data.commands.push(c);this.contexts.set(c.id,context);this.record('REQUESTED',actor,c.id);this.persist();return structuredClone(c);
 }
 async flush(){
  this.tick();if(this.closed)return false;
  if(this.inFlight||!this.compatible)return false;
  const c=this.data.commands.find(c=>c.kind==='suspend'&&c.status==='QUEUED')||this.data.commands.find(c=>c.status==='QUEUED');
  if(!c)return false;
  // Reserva canal antes do await de autorização para não haver dois envios.
  this.inFlight=c.id;
  try{
   const actor=await this.actor(this.contexts.get(c.id));
   this.tick();
   if(c.status!=='QUEUED'||c.revision!==this.data.revision||c.session!==this.session)return false;
   if(actor!==c.actor)throw error(403,'Autor mudou antes do envio.');
   const policyValid=c.kind==='suspend'||(c.profile===this.profile&&(c.kind==='schedule'
    ?this.data.desired==='ENABLED'&&this.confirmed==='ENABLED'&&this.mode==='AUTO'&&this.pumps[2]===false
    :this.confirmed==='SUSPENDED'&&this.mode==='MANUAL'&&(c.kind!=='resume'||this.pumps.every(v=>v===false))));
   if(!policyValid){c.status='REFUSED';c.reason='STATE_CHANGED';this.record('REFUSED',c.actor,c.id);this.persist();return false;}
   if(this.degraded&&c.kind!=='suspend'){c.status='REFUSED';c.reason='PERSISTENCE_UNAVAILABLE';return false;}
   c.status='SENT';this.record('SENT',c.actor,c.id);const saved=this.persist();
   if(!saved&&c.kind!=='suspend'){c.status='UNKNOWN';c.reason='PERSISTENCE_UNAVAILABLE';return false;}
   let timer;const abort=new AbortController();this.activeAbort=()=>abort.abort();
   let rejectDeadline;
   const deadline=new Promise((_,reject)=>{rejectDeadline=reject;timer=this.timers.setTimeout(()=>{abort.abort();this.disconnect('ACK_TIMEOUT');reject(error(504,'ACK não confirmado no prazo.'));},this.ackMs);});
   // Abortar o lease não comprova que o comando transmitido deixou de executar.
   this.cancelWait=()=>rejectDeadline(error(503,'Coordenador encerrado.'));
   let ack;try{ack=await Promise.race([Promise.resolve(this.transport.send(structuredClone(c),{signal:abort.signal})),deadline]);}
   finally{this.timers.clearTimeout(timer);this.activeAbort=null;this.cancelWait=null;}
   this.receive(ack);
   if(c.status==='SENT'){c.status='UNKNOWN';c.reason='ACK_NOT_CORRELATED';this.uncertainObservation();this.record('UNKNOWN',c.actor,c.id);this.persist();}
   return true;
  }catch(e){if(pending(c)){const transmitted=c.status!=='QUEUED';c.status=e.status===403?'REFUSED':'UNKNOWN';c.reason=e.status===403?'AUTHORIZATION_REVOKED':'ACK_UNAVAILABLE';if(transmitted&&e.status!==403)this.uncertainObservation();this.record(c.status,c.actor,c.id);if(!this.closed)this.persist();}return false;}
  finally{this.inFlight=null;}
 }
 receive(m){
  this.tick();if(this.closed)return false;
  const uint=v=>Number.isInteger(v)&&v>=0&&v<=0xffffffff;
  if(!this.compatible||!m||m.version!==2||m.session!==this.session||!uint(m.revision)||m.revision<this.data.revision||!uint(m.sequence)||m.sequence<=this.lastEvidence||!['AUTO','MANUAL'].includes(m.mode)||!['SUSPENDED','ENABLED'].includes(m.policy)||m.profile!==this.profile||!Array.isArray(m.pumps)||m.pumps.length!==3||m.pumps.some(v=>typeof v!=='boolean'))return false;
  if(!['state','ack'].includes(m.type)||(m.type==='ack'&&(typeof m.ok!=='boolean'||typeof m.applied!=='boolean')))return false;
  this.lastEvidence=m.sequence;this.pumps=[...m.pumps];this.mode=m.mode;
  this.lastKnown={pumps:[...m.pumps],mode:m.mode,session:m.session,revision:m.revision,receivedAt:this.clock()};
  this.controllerRevision=m.revision;if(m.type==='state')this.stateAt=this.monotonic();
  if(m.revision!==this.data.revision){this.confirmed='UNKNOWN';this.reconciliation='REVISION_MISMATCH';this.invalidateStarts();return false;}
  if(m.policy==='SUSPENDED')this.confirmed='SUSPENDED';
  else if(this.data.desired==='SUSPENDED')this.confirmed='UNKNOWN';
  const c=m.type==='ack'&&this.data.commands.find(c=>c.id===m.id&&c.session===m.session&&c.revision===m.revision&&['SENT','ACCEPTED_PENDING'].includes(c.status));
  if(c){
   const matches=c.kind==='suspend'?m.policy==='SUSPENDED'&&m.mode==='MANUAL'&&m.pumps.every(v=>v===false):c.kind==='resume'?m.policy==='ENABLED'&&m.mode==='AUTO':m.pumps[c.pump-1]===c.on;
   c.status=!m.ok?'REFUSED':m.applied&&matches?'CONFIRMED':'ACCEPTED_PENDING';c.reason=!m.ok?'CONTROLLER_REFUSED':null;
   if(c.status==='ACCEPTED_PENDING'&&!this.confirmationDeadlines.has(c.id))this.confirmationDeadlines.set(c.id,this.monotonic()+this.confirmationMs);
   if(c.kind==='resume'&&c.status==='CONFIRMED')this.confirmed='ENABLED';
   if(c.kind==='resume'&&c.status==='REFUSED')this.data.desired='SUSPENDED';
   this.record(c.status,c.actor,c.id);this.persist();
  }
  const pendingResume=this.data.commands.some(c=>c.kind==='resume'&&pending(c));
  this.reconciliation=m.policy==='ENABLED'&&this.data.desired==='SUSPENDED'?'UNAUTHORIZED_ENABLE'
   :m.policy==='SUSPENDED'&&this.data.desired==='ENABLED'&&!pendingResume?'POLICY_MISMATCH'
    :m.policy==='SUSPENDED'&&m.mode==='MANUAL'?'MATCHED_SUSPENDED'
     :this.confirmed==='ENABLED'&&m.mode==='AUTO'?'MATCHED_ENABLED':'AWAITING_CONFIRMATION';
  if(['UNAUTHORIZED_ENABLE','POLICY_MISMATCH'].includes(this.reconciliation)){this.confirmed='UNKNOWN';this.invalidateStarts();}
  return true;
 }
 invalidateStarts(){for(const c of this.data.commands)if(pending(c)&&c.kind!=='suspend'){c.status=c.status==='QUEUED'?'CANCELLED':'UNKNOWN';c.reason='STATE_CHANGED';this.record(c.status,c.actor,c.id);}this.persist();}
 uncertainObservation(){this.confirmed='UNKNOWN';this.pumps=[null,null,null];this.mode=null;this.reconciliation='RESULT_UNKNOWN';}
 close(){if(this.closed)return;this.closed=true;this.activeAbort?.();this.cancelWait?.();this.store.close();}
}
module.exports={AutomationCoordinator};
