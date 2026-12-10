'use strict';
// AUT-2C: armazenamento opt-in. Não é instanciado pelo servidor v1.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const digest=data=>crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
const uint=v=>Number.isInteger(v)&&v>=0&&v<=0xffffffff;
const statuses=['QUEUED','SENT','ACCEPTED_PENDING','CONFIRMED','REFUSED','CANCELLED','UNKNOWN'];
function validate(data){
 if(!data||data.schema!==1||data.source!=='SIMULATION'||!uint(data.revision)||!['SUSPENDED','ENABLED'].includes(data.desired)||!Array.isArray(data.commands)||!Array.isArray(data.events)||!Array.isArray(data.occurrences))throw new Error('Política operacional inválida.');
 const ids=new Set();
 for(const c of data.commands){if(!c||typeof c.id!=='string'||!/^[a-f0-9]{16}$/.test(c.id)||ids.has(c.id)||!statuses.includes(c.status)||!['suspend','resume','manual','schedule'].includes(c.kind)||!uint(c.revision)||c.revision>data.revision||!Number.isSafeInteger(c.actor)||c.actor<1)throw new Error('Registro de comando inválido.');ids.add(c.id);}
 if(data.occurrences.some(k=>typeof k!=='string'||!k||k.length>180)||new Set(data.occurrences).size!==data.occurrences.length)throw new Error('Ocorrências inválidas.');
 return data;
}
class AutomationPolicyStore {
 constructor({directory,fault=()=>{}}){
  if(!directory)throw new Error('Diretório privado explícito obrigatório.');
  this.directory=path.resolve(directory);this.fault=fault;this.healthy=true;this.closed=false;this.highestRevision=0;
  const publicDir=path.resolve(__dirname,'../../public');
  const inside=(root,target)=>{const rel=path.relative(root,target);return rel===''||(!rel.startsWith('..')&&!path.isAbsolute(rel));};
  if(inside(publicDir,this.directory))throw new Error('Política não pode ficar em public.');
  fs.mkdirSync(this.directory,{recursive:true});
  if(inside(fs.realpathSync(publicDir),fs.realpathSync(this.directory)))throw new Error('Diretório público não permitido.');
  this.file=path.join(this.directory,'policy.json');this.lock=path.join(this.directory,'writer.lock');
  this.fd=fs.openSync(this.lock,'wx',0o600);
  try{fs.writeFileSync(this.fd,JSON.stringify({pid:process.pid}));fs.fsyncSync(this.fd);}catch(error){this.close();throw error;}
 }
 read(){
  if(this.closed)throw new Error('Armazenamento encerrado.');
  if(!fs.existsSync(this.file)){if(this.highestRevision>0){this.healthy=false;throw new Error('Arquivo de política desapareceu.');}return {schema:1,source:'SIMULATION',revision:0,desired:'SUSPENDED',commands:[],events:[],occurrences:[]};}
  try{
   if(fs.statSync(this.file).size>2*1024*1024)throw new Error('Política excede limite de leitura.');
   const envelope=JSON.parse(fs.readFileSync(this.file,'utf8'));
   if(envelope.hash!==digest(envelope.data))throw new Error('Integridade da política inválida.');
   validate(envelope.data);if(envelope.data.revision<this.highestRevision)throw new Error('Revisão antiga detectada.');
   this.highestRevision=envelope.data.revision;return structuredClone(envelope.data);
  }catch(error){this.healthy=false;throw error;}
 }
 save(data){
  if(this.closed||!this.healthy)throw new Error('Persistência indisponível.');
  this.read();if(data.revision<this.highestRevision){this.healthy=false;throw new Error('Revisão regressiva.');}
  validate(data);const text=JSON.stringify({data,hash:digest(data)});
  if(Buffer.byteLength(text)>2*1024*1024)throw new Error('Limite do diário atingido; manutenção necessária.');
  const temp=path.join(this.directory,'policy-'+crypto.randomBytes(8).toString('hex')+'.tmp');let fd;
  try{
   this.fault('beforeWrite');fd=fs.openSync(temp,'wx',0o600);fs.writeFileSync(fd,text);this.fault('afterWrite');fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
   this.fault('beforeRename');fs.renameSync(temp,this.file);this.fault('afterRename');
   // Diretório: fsync quando suportado. Windows não garante esse recurso.
   try{const dir=fs.openSync(this.directory,'r');try{fs.fsyncSync(dir);}finally{fs.closeSync(dir);}}catch(error){if(!['EPERM','EACCES','EINVAL','EISDIR','EBADF'].includes(error.code))throw error;}
   this.highestRevision=data.revision;return {persisted:true};
  }catch(error){this.healthy=false;throw error;}finally{if(fd!==undefined)fs.closeSync(fd);if(fs.existsSync(temp))fs.unlinkSync(temp);}
 }
 close(){if(this.closed)return;this.closed=true;if(this.fd!==undefined){fs.closeSync(this.fd);this.fd=undefined;fs.unlinkSync(this.lock);}}
}
module.exports={AutomationPolicyStore};
