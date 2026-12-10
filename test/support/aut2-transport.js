'use strict';
// Adaptador de domínio SOMENTE EM TESTES. Não implementa UART nem persistência de boot.
const {IsolatedController}=require('./aut2-controller');
class IsolatedTransport {
 constructor({deviceNow,sensors}){this.deviceNow=deviceNow;this.sensors=sensors;this.boot=1;this.link=0;this.sequence=0;this.heartbeatSequence=0;this.engine=new IsolatedController(deviceNow());this.sent=[];}
 capabilities(){
  this.link++;if(this.link>0xffffffff)throw new Error('Sessão esgotada');
  if(!this.engine.connect(this.boot,this.link,1,this.deviceNow()))throw new Error('Reconciliação local recusada');
  this.session=this.boot.toString(16).padStart(8,'0')+this.link.toString(16).padStart(8,'0');this.sequence=0;this.heartbeatSequence=0;
  return {version:2,suspension:true,fresh:true,session:this.session,profile:'00000001'};
 }
 restart(){this.boot++;this.link=0;this.engine=new IsolatedController(this.deviceNow());}
 heartbeat(){if(!this.engine.heartbeat(this.boot,this.link,this.deviceNow()))return null;return {version:2,session:this.session,sequence:++this.heartbeatSequence};}
 evidence(type,extra={}){const s=this.engine.snapshot();return {version:2,type,session:this.session,revision:s.revision,sequence:++this.sequence,profile:'00000001',policy:s.policy,mode:s.mode,pumps:s.pumps,...extra};}
 state(){this.engine.tick(this.sensors(),this.deviceNow());return this.evidence('state');}
 async send(c,{signal}={}){
  if(signal?.aborted||c.session!==this.session)throw new Error('Lease inválido');
  this.sent.push(structuredClone(c));const q=this.sequence+1,now=this.deviceNow(),s=this.sensors();let ok;
  if(c.kind==='suspend')ok=this.engine.suspend(true,this.boot,this.link,c.revision,q,now);
  else if(c.kind==='resume')ok=this.engine.resume(true,this.boot,this.link,c.revision,q,1,s,now);
  else if(c.kind==='manual')ok=this.engine.manual(true,this.boot,this.link,c.revision,q,c.pump,c.on,c.durationMs,s,now);
  else throw new Error('Agendamento condicionado no controlador ainda não implementado.');
  return this.evidence('ack',{id:c.id,ok,applied:ok});
 }
}
module.exports={IsolatedTransport};
