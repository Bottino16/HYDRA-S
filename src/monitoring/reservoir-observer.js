'use strict';
// MON-HW-4: contrato experimental exclusivamente de fixtures. Sem transporte de saída.
const {createHash}=require('node:crypto');
const {HcSr04Monitor,estimatedLevel,OPTIONS}=require('./hc-sr04-monitor');
const {validateCalibration,calibrationState,reservoirReference}=require('./reservoir-model');
const IDS=['poco','caixa'];
const KEYS=['namespace','version','source','deviceId','session','boot','sequence','sensorId','channel','startedUs','pulseUs'];
const keysFor=m=>m.version===2?[...KEYS,'riseDelayUs']:KEYS;
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const identifier=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(s);
const digest=m=>createHash('sha256').update(JSON.stringify(keysFor(m).map(k=>m[k]))).digest('hex');
// Encoder de fixtures; não está conectado a dispositivo, socket, servidor ou serial.
function encodeFixture(message){return JSON.stringify({...message,checksum:digest(message)})+'\n';}
class ReservoirObserver {
 #pending='';#discard=false;#source;#rate;#announcement;
 #config;#device;#sensors;#clock;#stale;#lastNow=null;#link=null;#sessions=new Set();#boot=0;#core=null;#coreUs=0;#lastFrame=null;#seq=-1;#next=0;#nextUs=0;#received=null;#state='DISCONNECTED';
 constructor({deviceId,sensorIds,config,clock=()=>performance.now(),staleMs=1000,source='TEST',clockRate=1,onAnnouncement=null}){
  if(!['TEST','HARDWARE'].includes(source)||!Number.isFinite(clockRate)||clockRate<1||clockRate>1.01)throw Error('SOURCE_OR_CLOCK_INVALID');
  this.#source=source;this.#rate=clockRate;this.#announcement=onAnnouncement;
  if(!identifier(deviceId)||!Array.isArray(sensorIds)||sensorIds.length!==2||!sensorIds.every(identifier)||sensorIds[0]===sensorIds[1]||!Number.isFinite(staleMs)||staleMs<=0||staleMs>1000)throw Error('OPTIONS_INVALID');
  this.#device=deviceId;this.#sensors=[...sensorIds];this.#config=IDS.map(id=>validateCalibration(config[id]));this.#clock=clock;this.#stale=staleMs;
 }
 #now(){const now=this.#clock();if(!Number.isFinite(now)||now<0||this.#lastNow!==null&&now<this.#lastNow){this.disconnect('CLOCK_UNCERTAIN');return null;}this.#lastNow=now;return now;}
 // Âncora temporal e identidade são pré-condições de fixture confiável, não campos web.
 connect({session,boot,controllerUs=0}){
  const now=this.#now();if(now===null||!identifier(session)||this.#sessions.has(session)||this.#sessions.size>=1024||!integer(boot)||boot<1||boot<this.#boot||!integer(controllerUs))return false;
  const restart=this.#boot!==0&&boot>this.#boot;this.#boot=boot;this.#sessions.add(session);this.#pending='';this.#discard=false;this.#link={session,boot,controllerUs,hostMs:now};this.#core=new HcSr04Monitor(controllerUs>>>0);this.#coreUs=controllerUs;this.#seq=-1;this.#next=0;this.#nextUs=controllerUs;this.#lastFrame=null;this.#received=null;this.#state=restart?'RESTARTED':'CONNECTING';return true;
 }
 disconnect(reason='DISCONNECTED'){this.#pending='';this.#discard=false;this.#link=null;this.#core=null;this.#lastFrame=null;this.#received=null;this.#state=reason;}
 receiveChunk(chunk){
  if(typeof chunk!=='string'||Buffer.byteLength(chunk)>8192)return [{accepted:false,reason:'INVALID_CHUNK'}];
  const results=[];
  for(const char of chunk){
   if(this.#discard){if(char==='\n')this.#discard=false;continue;}
   this.#pending+=char;
   if(Buffer.byteLength(this.#pending)>2048){this.#pending='';this.#discard=char!=='\n';results.push({accepted:false,reason:'FRAME_TOO_LARGE'});continue;}
   if(char==='\n'){const line=this.#pending;this.#pending='';let info=false;try{info=JSON.parse(line)?.namespace==='HYDRA_MON_INFO';}catch{}results.push(info&&this.#announcement?this.#announcement(line):this.receive(line));}
  }
  return results;
 }
 receive(line){
  const now=this.#now();if(now===null||!this.#link)return {accepted:false,reason:'DISCONNECTED'};
  this.#expire(now);if(!this.#link)return {accepted:false,reason:'COMMUNICATION_LOST'};
  let m;try{if(typeof line!=='string'||Buffer.byteLength(line)>2048||!line.endsWith('\n')||line.slice(0,-1).includes('\n'))throw Error();m=JSON.parse(line);}catch{return {accepted:false,reason:'INVALID_FRAME'};}
  const reject=reason=>({accepted:false,reason});
  if(!m||Array.isArray(m)||Object.keys(m).sort().join()!==[...keysFor(m),'checksum'].sort().join())return reject('INVALID_SCHEMA');
  if(m.namespace!==(this.#source==='TEST'?'HYDRA_MON_TEST':'HYDRA_MON_HW')||![1,2].includes(m.version)||m.source!==this.#source||this.#source==='HARDWARE'&&m.version!==2)return reject('INCOMPATIBLE_SOURCE_OR_VERSION');
  if(m.version===2&&(![m.deviceId,m.session,m.sensorId].every(s=>identifier(s)&&s.length<=16)||!integer(m.boot)||m.boot<1||m.boot>0xffffffff||!integer(m.sequence)||m.sequence>0xffffffff))return reject('V2_PROFILE_LIMIT');
  if(m.deviceId!==this.#device||m.session!==this.#link.session||m.boot!==this.#link.boot)return reject('IDENTITY_OR_SESSION');
  if(![0,1].includes(m.channel)||m.sensorId!==this.#sensors[m.channel])return reject('SENSOR_ID');
  if(typeof m.checksum!=='string'||m.checksum!==digest(m))return reject('INTEGRITY');
  if(!integer(m.sequence)||m.sequence<=this.#seq||!integer(m.startedUs)||m.startedUs<this.#link.controllerUs||m.pulseUs!==null&&(!integer(m.pulseUs)||m.pulseUs>OPTIONS.timeoutUs))return reject('INVALID_OR_REPLAY');
  const delay=m.version===2?m.riseDelayUs:100;
  if(m.version===2&&(m.pulseUs===null?delay!==null:!integer(delay)||delay<10||delay+m.pulseUs>=OPTIONS.timeoutUs))return reject('INVALID_ECHO_TIMING');
  const end=m.startedUs+(m.pulseUs===null?OPTIONS.timeoutUs:delay+m.pulseUs);
  const owner=this.#link.controllerUs+(now-this.#link.hostMs)*1000*this.#rate;
  if(!Number.isSafeInteger(end)||end>owner||owner-end>=this.#stale*1000)return reject('STALE_OR_FUTURE');
  if(m.channel!==this.#next||m.startedUs<this.#nextUs||m.startedUs<this.#coreUs||m.startedUs-this.#coreUs>=0x80000000)return reject('ACQUISITION_ORDER_OR_CLOCK');
  const t=this.#core.arm(m.startedUs>>>0);if(!t||t.sensor!==m.channel)return reject('ACQUISITION_REJECTED');
  if(m.pulseUs!==null){this.#core.edge(t.sensor,t.ticket,true,(m.startedUs+delay)>>>0);this.#core.edge(t.sensor,t.ticket,false,end>>>0);}else this.#core.step(end>>>0);
  this.#coreUs=end;this.#seq=m.sequence;this.#next=1-m.channel;this.#nextUs=end+OPTIONS.quietUs;this.#lastFrame=end;this.#received=now;this.#state='CONNECTED';return {accepted:true,reason:'ACCEPTED'};
 }
 #expire(now){if(this.#link&&now-(this.#received??this.#link.hostMs)>=this.#stale)this.disconnect('COMMUNICATION_LOST');}
 snapshot(preferences={}){
  const now=this.#now();if(now!==null)this.#expire(now);
  const owner=this.#link&&now!==null?this.#link.controllerUs+(now-this.#link.hostMs)*1000*this.#rate:null;
  if(owner!==null&&(!Number.isSafeInteger(Math.floor(owner))||owner-this.#coreUs>=0x80000000))this.disconnect('CLOCK_UNCERTAIN');
  // Consulta não avança a aquisição: um frame atrasado ainda pode ser válido.
  const view=this.#core&&Object.assign(Object.create(HcSr04Monitor.prototype),structuredClone(this.#core));
  const readings=view?.snapshot(owner>>>0).channels;
  return {mode:this.#source,label:this.#source==='TEST'?'TELEMETRIA DE TESTE · sem leitura física':'MONITORAMENTO OBSERVADOR · validação física pendente',connection:this.#state,generatedAt:now,staleMs:this.#stale,
   river:{percent:50,source:'ILLUSTRATIVE_SIMULATION',illustrative:true,valid:false,label:'SIMULADO · 50% ilustrativos'},
   reservoirs:Object.fromEntries(IDS.map((id,i)=>{
    const reading=readings?.[i],c=this.#config[i];let level=estimatedLevel(reading,c);
    if(c.sensorId!==null&&c.sensorId!==this.#sensors[i])level={valid:false,percent:null,litres:null,reason:'CALIBRATION_SENSOR_MISMATCH'};
    if(!this.#link)level={valid:false,percent:null,litres:null,reason:this.#state};
    const unit=preferences[id]==='litres'?'litres':'percent',value=level.valid?level[unit]:null;
    const sampleAgeMs=reading?.status==='OK'?(((owner>>>0)-reading.sampledAtUs)>>>0)/1000:null;
   return [id,{...level,distanceMm:this.#link?reading?.distanceMm??null:null,reservoirId:id,reference:reservoirReference(id),sensorId:this.#sensors[i],source:this.#source,physical:false,estimated:true,connected:!!this.#link,calibration:calibrationState(c),sampledAtUs:reading?.sampledAtUs??null,sampleAgeMs,unit,value:value??null,label:value===null?'Sem dados':`${value} ${unit==='litres'?'L':'%'}`,volumeLabel:'ESTIMATIVA de água armazenada — não é consumo'}];
   }))};
 }
}
module.exports={ReservoirObserver,encodeFixture};
