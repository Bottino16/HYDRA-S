'use strict';
// Controlador experimental em computador. Nenhuma rota/transporte o importa.
const {PumpControl,limits,R,A}=require('../../src/pump-control');
const uint=v=>Number.isInteger(v)&&v>=0&&v<=0xffffffff;
const elapsed=(now,before)=>(now-before)>>>0;
function typedInput(s,raw,now){
 const validTime=(at,max)=>uint(at)&&elapsed(raw,at)<=max;
 const floats=Array.isArray(s?.floats)&&s.floats.length===5?s.floats:[null,null,null,null,null];
 let validFloats=uint(s?.validFloats)&&s.validFloats<=31?s.validFloats:0;
 for(let i=0;i<5;i++)if(typeof floats[i]!=='boolean')validFloats&=~(1<<i);
 if(!validTime(s?.floatAt,limits.floatStale))validFloats=0;
 const stamps=Object.fromEntries(['floatAt','soilAt','ultraAt','dhtAt'].map(key=>[key,uint(s?.[key])?now-elapsed(raw,s[key]):0]));
 return {...s,...stamps,floats,validFloats,
  soilValid:s?.soilValid===true&&Number.isInteger(s.soil)&&s.soil>=0&&s.soil<=100&&validTime(s.soilAt,limits.soilStale),
  ultraValid:s?.ultraValid===true&&Number.isInteger(s.boxPercent)&&s.boxPercent>=0&&s.boxPercent<=100&&validTime(s.ultraAt,limits.ultraStale),
  dhtValid:s?.dhtValid===true&&validTime(s.dhtAt,limits.dhtStale)};
}
class IsolatedController {
 #core; #boot=0; #link=0; #profile=0; #revision=0; #sequence=0; #connected=false; #peer=0; #policy='UNKNOWN'; #raw; #now=0;
 constructor(now=0){if(!uint(now))throw new Error('Invalid device clock');this.#raw=now;this.#core=new PumpControl(0);this.#core.setMode('MANUAL',0);}
 #time(raw){
  if(!uint(raw)||elapsed(raw,this.#raw)>=0x80000000){this.#connected=false;this.#hold(this.#now,'UNKNOWN');throw new Error('Ambiguous device clock');}
  this.#now+=elapsed(raw,this.#raw);this.#raw=raw;return this.#now;
 }
 snapshot(){return {policy:this.#policy,connected:this.#connected,boot:this.#boot,link:this.#link,profile:this.#profile,revision:this.#revision,sequence:this.#sequence,mode:this.#core.mode,pumps:[...this.#core.pumps],reasons:[...this.#core.reasons],alerts:this.#core.alerts,requested:[...this.#core.requested]};}
 #hold(now,policy){this.#core.setMode('MANUAL',now);this.#core.clearAutoDemand();this.#policy=policy;}
 connect(boot,link,profile,now){
  now=this.#time(now);
  if(!uint(boot)||!uint(link)||!uint(profile)||!boot||!link||!profile||boot<this.#boot||(boot===this.#boot&&link<=this.#link))return false;
  this.#hold(now,'SUSPENDED');this.#boot=boot;this.#link=link;this.#profile=profile;this.#sequence=0;this.#peer=now;this.#connected=true;return true;
 }
 #valid(auth,boot,link,revision,sequence,advance){return auth===true&&this.#connected&&boot===this.#boot&&link===this.#link&&uint(revision)&&uint(sequence)&&sequence>this.#sequence&&(advance?revision>this.#revision:revision===this.#revision);}
 #expire(now){if(this.#connected&&now-this.#peer>=limits.heartbeat){this.#connected=false;this.#hold(now,'UNKNOWN');}}
 heartbeat(boot,link,now){now=this.#time(now);this.#expire(now);if(!this.#connected||boot!==this.#boot||link!==this.#link)return false;this.#peer=now;return true;}
 disconnect(now){now=this.#time(now);this.#connected=false;this.#hold(now,'UNKNOWN');}
 suspend(auth,boot,link,revision,sequence,now){
  now=this.#time(now);
  this.#expire(now);
  if(!this.#valid(auth,boot,link,revision,sequence,true))return false;
  this.#revision=revision;this.#sequence=sequence;this.#peer=now;this.#hold(now,'SUSPENDED');return true;
 }
 resume(auth,boot,link,revision,sequence,profile,s,now){
  const raw=now;now=this.#time(now);
  this.#expire(now);
  if(!this.#valid(auth,boot,link,revision,sequence,true)||revision===0xffffffff||sequence===0xffffffff||profile!==this.#profile||this.#policy!=='SUSPENDED'||this.#core.pumps.some(Boolean))return false;
  // Reutiliza as guardas reais numa cópia, sem alterar temporizadores do motor.
  const probe=Object.assign(new PumpControl(),structuredClone(this.#core));probe.heartbeat(now);probe.step(typedInput(s,raw,now),now);
  if(probe.reasons.some(r=>r===R.SENSOR||r===R.BOOT))return false;
  this.#revision=revision;this.#sequence=sequence;this.#peer=now;this.#core.clearAutoDemand();this.#core.setMode('AUTO',now);this.#policy='ENABLED';return true;
 }
 manual(auth,boot,link,revision,sequence,id,on,ms,s,now){
  const raw=now;now=this.#time(now);
  this.#expire(now);
  if(!this.#valid(auth,boot,link,revision,sequence,false)||sequence===0xffffffff||(on&&revision===0xffffffff)||this.#policy!=='SUSPENDED'||!Number.isInteger(id)||id<1||id>3||typeof on!=='boolean'||!uint(ms)||(on&&(!ms||ms>limits.cycles[id-1])))return false;
  this.#sequence=sequence;this.#peer=now;
  if(!this.#core.request(id,on,now,ms))return false;
  this.#tick(s,raw,now);const reason=this.#core.reasons[id-1];
  if(on&&reason!==R.OK&&reason!==R.CAPACITY&&reason!==R.START_GAP){this.#core.request(id,false,now);return false;}
  return true; // Aceitação local; saída pode aguardar capacidade/gap. Não é ACK serial.
 }
 tick(s,now){
  return this.#tick(s,now,this.#time(now));
 }
 #tick(s,raw,now){
  this.#expire(now);
  // O guardião local decide a perda antes deste refresh interno do motor v1.
  // Não é heartbeat de rede nem prova de comunicação disponível.
  this.#core.heartbeat(now);this.#core.step(typedInput(s,raw,now),now);
  if(this.#policy!=='ENABLED')this.#core.clearAutoDemand();
  if(!this.#connected)this.#core.alerts|=A.LINK_LOST;
  return this.snapshot();
 }
}
module.exports={IsolatedController};
