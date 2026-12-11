'use strict';
// Um único contrato gera a configuração compilada e valida o backend.
const crypto=require('node:crypto');
const BUILD='UNO_3P_2F_INTEGRATED';
const fail=message=>{throw Error('Perfil integrado: '+message);};
function validateIntegrated(p,{test=false}={}){
 if(!p||p.schema!==3||p.build!==BUILD||p.board!=='UNO_ATMEGA328P'||p.approved!==true||p.testOnly===true&&!test)fail('aprovação física pendente ou perfil exclusivamente virtual.');
 if(p.pinsReviewed!==true||p.relayActiveLow!==true||![9600,115200].includes(p.baudRate))fail('revisão da pinagem/polaridade/baud pendente (9600 ou 115200).');
 if(!Array.isArray(p.pumpOutputs)||p.pumpOutputs.length!==3||p.pumpOutputs.some(x=>typeof x!=='boolean'))fail('máscara das três saídas inválida.');
 const isolated=p.isolatedOutputTest===true;
 if(isolated&&(p.loadsIsolatedConfirmed!==true||p.supervisionConfirmed!==true))fail('teste de saídas exige cargas isoladas e supervisão.');
 if(!isolated&&p.pumpOutputs.some(Boolean)&&(p.electricalReviewed!==true||p.sensorsReviewed!==true||p.ultrasonicDisconnectReviewed!==true))fail('habilitar bombas exige revisão elétrica/sensores e ensaio de desconexão dos ECHOs.');
 const expected={floats:[2,3],relays:[10,12,11],buzzer:null,dht:9,soil:14,boxTrig:6,boxEcho:7,pocoTrig:4,pocoEcho:5};
 if(JSON.stringify(p.pinMap)!==JSON.stringify(expected)||JSON.stringify(p.floatActiveLevels)!=='[0,0]'||JSON.stringify(p.floatRoles)!=='["max","max"]')fail('pinagem definitiva exige B01=D10, B02=D12, B03=D11 e máximas LOW em D2/D3.');
 if(!isolated&&p.pumpOutputs.some(Boolean)&&p.bootResetReviewed!==true)fail('saídas físicas exigem validação elétrica de boot/reset.');
 if(isolated)return structuredClone(p); // Somente ensaio de GPIO, nunca operação com cargas.
 const used=[...expected.floats,...expected.relays,9,14,6,7,4,5],source=p.sourceB01Protection;
 if(source!==null&&source!==undefined){
  if(!Number.isInteger(source.pin)||source.pin<2||source.pin>19||used.includes(source.pin)||source.activeLevel!==0||source.reviewed!==true||source.openCircuitBlocks!==true)fail('proteção da origem B01 inválida (INPUT_PULLUP exige contato LOW com água e aberto bloqueado).');
 }
 if(p.pumpOutputs[0]&&!source)fail('B01 sem sensor físico de água na origem.');
 if(!p.reservoirs)fail('configuração dos reservatórios ausente.');
 for(const id of ['poco','caixa']){
  const c=p.reservoirs[id];
  const required=id==='poco'?p.pumpOutputs[0]||p.pumpOutputs[1]:p.pumpOutputs[1]||p.pumpOutputs[2];
  if(!required&&(!c||c.reviewed!==true))continue;
  if(!c||![c.fullMm,c.emptyMm,c.minMm,c.maxMm,c.minimumPercent].every(Number.isInteger)||c.minMm<20||c.maxMm>4000||c.minMm>c.fullMm||c.fullMm>=c.emptyMm||c.emptyMm>c.maxMm||c.minimumPercent<1||c.minimumPercent>=90||c.reviewed!==true)fail('calibração/nível mínimo de '+id+' pendente.');
 }
 if(!/^[a-f0-9]{64}$/.test(p.reservoirConfigSha256||''))fail('hash da configuração de monitoramento ausente.');
 if((p.pumpOutputs[2]||p.soil?.reviewed===true)&&(!p.soil||![p.soil.dryRaw,p.soil.wetRaw].every(Number.isInteger)||p.soil.dryRaw<5||p.soil.dryRaw>1018||p.soil.wetRaw<5||p.soil.wetRaw>1018||Math.abs(p.soil.dryRaw-p.soil.wetRaw)<51||p.soil.reviewed!==true))fail('B03: calibração real do solo pendente.');
 return structuredClone(p);
}
function profileHash(p){return crypto.createHash('sha256').update(JSON.stringify(p)).digest('hex');}
function monitorMatches(p,monitor,pumpId){
 if(!monitor?.healthy)return false;const c=monitor.get();
 const pumps=pumpId?[pumpId]:[1,2,3].filter(id=>p.pumpOutputs[id-1]);
 const ids=new Set(pumps.flatMap(id=>id===1?['poco']:id===2?['poco','caixa']:['caixa']));
 return [...ids].every(id=>c.reservoirs[id].orientation==='above_down'&&c.reservoirs[id].sensorId&&c.reservoirs[id].model&&p.reservoirs[id]?.reviewed===true&&['fullMm','emptyMm','minMm','maxMm'].every(key=>c.reservoirs[id][key]===p.reservoirs[id][key]));
}
module.exports={BUILD,validateIntegrated,profileHash,monitorMatches};
