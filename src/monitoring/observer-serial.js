'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const owners=new Set();
function portName(value){if(typeof value!=='string'||!/^COM[1-9][0-9]{0,3}$/i.test(value))throw Object.assign(new Error('Selecione uma porta COM explícita, sem aliases.'),{status:400});return value.toUpperCase();}
// Não enumera, não reconecta automaticamente e não expõe write/set/heartbeat.
// O lock do SO é complementado por lease exclusiva entre processos do backend.
class ObserverSerial {
 constructor({directory,Port=null,virtual=false,baudRate=115200}={}){if(![9600,115200].includes(baudRate))throw Error('Baud rate inválido.');this.baudRate=baudRate;this.directory=directory;this.Port=Port;this.virtual=virtual;this.port=null;this.release=null;this.opening=null;this.closing=null;this.cancelled=false;}
 async open(name,onEvent){
  name=portName(name);if(this.port||this.closing||owners.has(name))throw Error('Porta já reservada.');this.cancelled=false;
  if(!this.directory)throw Error('Diretório privado de lease obrigatório.');
  const root=path.resolve(this.directory),publicRoot=path.resolve(__dirname,'../../public');
  fs.mkdirSync(root,{recursive:true});const real=fs.realpathSync(root),rel=path.relative(publicRoot,real);
  if(!rel||!rel.startsWith('..')&&!path.isAbsolute(rel))throw Error('Lease não pode ficar na pasta pública.');
  const file=path.join(real,name+'.lock'),nonce=crypto.randomBytes(16).toString('hex');
  const fd=fs.openSync(file,'wx',0o600);try{fs.writeFileSync(fd,JSON.stringify({pid:process.pid,nonce}));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  owners.add(name);this.release=()=>{owners.delete(name);try{if(JSON.parse(fs.readFileSync(file,'utf8')).nonce===nonce)fs.unlinkSync(file);}catch{}};
  try{
   // Único ponto que conhece serialport: alcançado apenas após autorização explícita.
   const Port=this.Port||require('serialport').SerialPort;
   const p=new Port({path:name,baudRate:this.baudRate,autoOpen:false,lock:true});this.port=p;
   p.on('data',data=>{if(this.port===p)onEvent({type:'data',text:Buffer.isBuffer(data)?data.toString('utf8'):String(data)});});
   p.on('error',()=>{if(this.port===p){onEvent({type:'error'});void this.close();}});
   p.on('close',()=>{if(this.port===p){this.port=null;this.release?.();this.release=null;onEvent({type:'disconnect'});}});
   this.opening=new Promise((resolve,reject)=>p.open(error=>error?reject(error):resolve()));
   await this.opening;this.opening=null;
   if(this.cancelled||this.port!==p)throw Error('Conexão encerrada durante a abertura.');
  }catch(error){await this.close();throw error;}
 }
 async close(){
  if(this.closing)return this.closing;this.cancelled=true;
  this.closing=(async()=>{try{await this.opening;}catch{}this.opening=null;const p=this.port;this.port=null;try{if(p?.isOpen)await new Promise(resolve=>p.close(()=>resolve()));}finally{this.release?.();this.release=null;}})();
  try{await this.closing;}finally{this.closing=null;}
 }
}
module.exports={ObserverSerial,portName};
