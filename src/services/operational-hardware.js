'use strict';
const fs=require('node:fs'),path=require('node:path');
const BUILD='UNO_2P_REVIEWED';
const REAL_BUILD='UNO_3P_2F_DUAL';
const PIN_MAP={floats:[2,3,8,9,10],relays:[7,5,4],buzzer:6,dht:11,soil:14,boxTrig:16,boxEcho:15};
function validateProfile(p){
 if(p?.build===require('./integrated-hardware').BUILD)return require('./integrated-hardware').validateIntegrated(p);
 if(p?.build===REAL_BUILD)throw Error('Perfil de três bombas/duas boias bloqueado: definir pinos, funções/polaridades e política de proteção sem substituir sensores ausentes.');
 if(!p||p.schema!==1||p.approved!==true||p.board!=='UNO_ATMEGA328P'||p.build!==BUILD||p.pinsReviewed!==true||p.electricalReviewed!==true||p.sensorsReviewed!==true||JSON.stringify(p.pumpOutputs)!=='[false,true,true]'||JSON.stringify(p.pinMap)!==JSON.stringify(PIN_MAP))throw Error('Perfil operacional físico pendente de aprovação técnica.');
 return structuredClone(p);
}
function loadProfile(file){
 try{if(!file)throw Error();const real=fs.realpathSync(file),root=path.resolve(__dirname,'../../public'),rel=path.relative(root,real);if(!rel||!rel.startsWith('..')&&!path.isAbsolute(rel)||fs.statSync(real).size>8192)throw Error();return validateProfile(JSON.parse(fs.readFileSync(real,'utf8')));}catch{return null;}
}
module.exports={BUILD,REAL_BUILD,PIN_MAP,validateProfile,loadProfile};
