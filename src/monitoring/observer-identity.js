'use strict';
const {createHash}=require('node:crypto');
const keys=['namespace','version','type','source','build','deviceId','boot','session','sensors','rawUnit','distanceUnit','emittedUs'];
const hash=m=>createHash('sha256').update(JSON.stringify(keys.map(k=>m[k]))).digest('hex');
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,16}$/.test(x);
function encodeAnnouncement(m){return JSON.stringify({...m,checksum:hash(m)})+'\n';}
function announcement(line,profile){
 let m;try{m=JSON.parse(line);}catch{throw Error('INVALID_ANNOUNCEMENT');}
 if(!m||Object.keys(m).sort().join()!==[...keys,'checksum'].sort().join()||m.namespace!=='HYDRA_MON_INFO'||m.version!==2||m.type!=='boot'||m.rawUnit!=='us'||m.distanceUnit!=='mm'||m.source!==profile.source||m.build!==profile.build||m.deviceId!==profile.deviceId||!Array.isArray(m.sensors)||JSON.stringify(m.sensors)!==JSON.stringify(profile.sensorIds)||!id(m.deviceId)||!id(m.session)||!m.sensors.every(id)||!Number.isInteger(m.boot)||m.boot<1||m.boot>0xffffffff||!Number.isSafeInteger(m.emittedUs)||m.emittedUs<0||m.checksum!==hash(m))throw Error('INCOMPATIBLE_IDENTITY');
 return m;
}
module.exports={announcement,encodeAnnouncement};
