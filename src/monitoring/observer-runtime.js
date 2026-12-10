'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {ReservoirObserver}=require('./reservoir-observer');
const {ObserverSerial,portName}=require('./observer-serial');
const {announcement}=require('./observer-identity');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=message=>Object.assign(new Error(message),{status:409});
const names=['poco','caixa'];
function reviewProfile(p,{virtual=false}={}){
 if(!p||p.schema!==1||p.approved!==true||p.source!==(virtual?'TEST':'HARDWARE')||!p.deviceId||!p.build||!Array.isArray(p.sensorIds)||p.sensorIds.length!==2||p.sensorIds[0]===p.sensorIds[1]||![p.deviceId,...p.sensorIds].every(x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,16}$/.test(x)))throw fail('Perfil observador pendente de revisão técnica.');
 if(!Number.isFinite(p.maxTransportDelayMs)||p.maxTransportDelayMs<0||p.maxTransportDelayMs>250||!Number.isFinite(p.maxClockDriftPpm)||p.maxClockDriftPpm<0||p.maxClockDriftPpm>10000)throw fail('Limites de tempo do transporte ainda não verificados.');
 const pins=p.pins&&Object.values(p.pins);
 if(!p.pins||Object.keys(p.pins).sort().join()!=='caixaEcho,caixaTrig,pocoEcho,pocoTrig')throw fail('Mapa explícito dos quatro sinais obrigatório.');
 if(!pins||pins.length!==4||new Set(pins).size!==4||!pins.every(n=>Number.isInteger(n)&&n>=12&&n<=19&&n!==14)||p.sensorVariantVerified!==true||p.pinMapApproved!==true||p.powerLoadsIsolated!==true||p.eepromLayoutApproved!==true)throw fail('Instalação, pinagem, variante e isolamento precisam de conferência técnica.');
 return structuredClone(p);
}
function privateFile(file){
 const absolute=path.resolve(file),root=path.resolve(__dirname,'../../public');
 for(const candidate of [absolute,fs.existsSync(absolute)?fs.realpathSync(absolute):absolute,fs.existsSync(path.dirname(absolute))?fs.realpathSync(path.dirname(absolute)):path.dirname(absolute)]){
  const rel=path.relative(root,candidate);if(!rel||!rel.startsWith('..')&&!path.isAbsolute(rel))throw fail('Configuração observadora deve permanecer privada.');
 }return absolute;
}
class ObserverRuntime {
 constructor({monitor,simulate=true,mode='off',profileFile,leaseDirectory,clock=()=>performance.now(),wallClock=Date.now,virtual=null}={}){
  if(!['off','hardware'].includes(mode))throw Error('RESERVOIR_MONITOR_MODE deve ser off ou hardware.');
  this.monitor=monitor;this.simulate=simulate;this.mode=mode;this.profileFile=profileFile;this.clock=clock;this.wallClock=wallClock;this.virtual=virtual;
  this.transport=new ObserverSerial({directory:leaseDirectory,Port:virtual?.Port,virtual:!!virtual});
  this.receiver=null;this.state='DISCONNECTED';this.lastIssue=null;this.lastValid={};this.highestBoot=0;this.busy=false;this.generation=0;
 }
 get selected(){return this.mode==='hardware'||!!this.virtual;}
 profile(){
  if(this.virtual)return reviewProfile(this.virtual.profile,{virtual:true});
  try{const file=privateFile(this.profileFile);if(fs.statSync(file).size>8192)throw Error();return reviewProfile(JSON.parse(fs.readFileSync(file,'utf8')));}catch{throw fail('Perfil físico bloqueado: conferência técnica e configuração privada pendentes.');}
 }
 status(){let ready=false;try{this.profile();ready=true;}catch{}
  return {selected:this.selected,mode:this.virtual?'TEST':this.selected?'HARDWARE':'OFF',connection:this.state,profileReady:ready,port:this.name??null,lastIssue:this.lastIssue,readOnly:true,physicalValidated:false};
 }
 async connect({port,confirmUsbReset}={}){
  if(!this.selected)throw fail('Monitoramento observador não habilitado na configuração local.');
  if(!this.simulate)throw fail('Mantenha SIMULATE=true: o transporte operacional v1 não pode disputar a porta.');
  if(confirmUsbReset!==true)throw fail('Confirme o possível reset USB e a substituição do programa da placa.');
  if(this.busy||this.transport.port||this.transport.closing)throw fail('Conexão já aberta ou em andamento.');
  const profile=this.profile(),name=portName(port),config=this.monitor.get();
  this.busy=true;this.lastIssue=null;this.state='CONNECTING';this.name=name;this.lastValid={};this.profileActive=profile;this.calibrationDigest=digest(config);const generation=++this.generation;
  this.receiver=new ReservoirObserver({deviceId:profile.deviceId,sensorIds:profile.sensorIds,config:config.reservoirs,clock:this.clock,source:profile.source,clockRate:1+profile.maxClockDriftPpm/1000000,onAnnouncement:line=>this.identify(line)});
  try{
   if(!this.virtual){const evidence=privateFile(this.profileFile+'.boot.json');this.evidence=evidence;
    if(fs.existsSync(evidence)){const data=JSON.parse(fs.readFileSync(evidence,'utf8'));if(data.deviceId!==profile.deviceId||!Number.isInteger(data.boot)||data.boot<1)throw fail('Registro de identidade inválido; preserve-o para revisão.');this.highestBoot=Math.max(this.highestBoot,data.boot);}}
   await this.transport.open(name,event=>{
    if(generation!==this.generation)return;
    if(event.type==='data'){
     const results=this.receiver.receiveChunk(event.text);
     for(const result of results){if(!result.accepted)this.lastIssue=result.reason;else if(result.reason==='ACCEPTED')this.state='CONNECTED';}
    }else{this.receiver.disconnect(event.type==='error'?'TRANSPORT_ERROR':'DISCONNECTED');this.state=event.type==='error'?'FAULT':'DISCONNECTED';}
   });
   if(this.state==='CONNECTING')this.state='WAIT_IDENTITY';
  }catch(error){this.receiver.disconnect('TRANSPORT_ERROR');this.state='FAULT';this.lastIssue='OPEN_FAILED';await this.transport.close();throw fail(error.status?error.message:'Não foi possível abrir a porta observadora. Verifique exclusividade e conexão.');}
  finally{this.busy=false;}
  return this.status();
 }
 identify(line){
  try{
   const m=announcement(line,this.profileActive);if(m.boot<=this.highestBoot)throw Error('OLD_BOOT_OR_DUPLICATE_ANNOUNCEMENT');
   // O perfil deve conter limites conservadores MEDIDOS para USB/deriva. Não há
   // relógio autenticado: checksum detecta corrupção, não prova identidade física.
   if(!this.virtual){const next={deviceId:m.deviceId,boot:m.boot};const temporary=this.evidence+'.tmp';const fd=fs.openSync(temporary,'wx',0o600);try{fs.writeFileSync(fd,JSON.stringify(next));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}fs.renameSync(temporary,this.evidence);}
   this.highestBoot=m.boot;this.lastValid={};
   const accepted=this.receiver.connect({session:m.session,boot:m.boot,controllerUs:m.emittedUs+Math.ceil(this.profileActive.maxTransportDelayMs*1000)});
   if(!accepted)throw Error('CLOCK_OR_SESSION_REJECTED');this.state='WAIT_SAMPLES';return {accepted:true,reason:'IDENTIFIED'};
  }catch(error){this.receiver.disconnect('IDENTITY_REJECTED');this.state='FAULT';this.lastIssue=error.message;return {accepted:false,reason:error.message};}
 }
 async disconnect(){this.generation++;this.receiver?.disconnect();this.state='DISCONNECTED';this.lastValid={};await this.transport.close();return this.status();}
 snapshot(fallback){
  if(!this.selected)return {...fallback,observer:this.status()};
  if(!this.receiver){const p=fallback;return {...p,mode:this.virtual?'TEST':'HARDWARE',observer:this.status(),reservoirs:Object.fromEntries(names.map(id=>[id,{...p.reservoirs[id],valid:false,percent:null,litres:null,distanceMm:null,sampleAgeMs:null,source:this.virtual?'TEST':'UNAVAILABLE',physical:false,connected:false,reason:'DISCONNECTED'}]))};}
  let configMatches=false;try{configMatches=digest(this.monitor.get())===this.calibrationDigest;}catch{}
  if(!configMatches){this.receiver.disconnect('CALIBRATION_CHANGED');this.state='FAULT';this.lastIssue='CALIBRATION_CHANGED';}
  let profileMatches=false;try{profileMatches=digest(this.profile())===digest(this.profileActive);}catch{}
  if(!profileMatches){this.receiver.disconnect('PROFILE_CHANGED');this.state='FAULT';this.lastIssue='PROFILE_CHANGED';void this.transport.close();}
  const dto=this.receiver.snapshot();
  if(['COMMUNICATION_LOST','CLOCK_UNCERTAIN'].includes(dto.connection)){this.state=dto.connection;void this.transport.close();}
  dto.mode=this.virtual?'TEST':'HARDWARE';dto.observer=this.status();dto.generatedAt=this.wallClock();
  for(const id of names){const m=dto.reservoirs[id],review=this.profileActive?.calibrationReview?.[id];
   const reviewed=review?.configurationDigest===this.calibrationDigest&&review?.installationVerified===true&&review?.minimumRangeVerified===true;
   m.physical=!this.virtual&&m.connected&&this.state==='CONNECTED';m.source=this.virtual?'TEST':m.physical?'HARDWARE':'UNAVAILABLE';m.physicalValidated=false;
   m.calibrationReviewed=reviewed;
   if(!this.virtual&&!reviewed){m.valid=false;m.percent=null;m.litres=null;m.value=null;m.reason='INSTALLATION_OR_CALIBRATION_PENDING';}
   if(m.valid&&Number.isFinite(m.sampleAgeMs)){this.lastValid[id]=dto.generatedAt-m.sampleAgeMs;}
   m.lastValidAt=this.lastValid[id]??null;
  }
  return dto;
 }
}
module.exports={ObserverRuntime,reviewProfile,digest};
