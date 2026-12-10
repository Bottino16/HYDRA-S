const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {initial,transition:t,validateMessage}=require('./support/aut2-contract');
const session='0000000000000001', profile='1234abcd';
const request=(kind,id,extra={})=>({type:'request',kind,id,role:'master',authorized:true,actor:'internal-1',profile,...extra});
const message=(s,extra={})=>({version:2,type:'state',session:s.session,revision:s.revision,sequence:s.lastEvidence+1,mode:'MANUAL',policy:'SUSPENDED',pumps:[false,false,false],profile,...extra});
const observe=(s,extra={})=>t(s,{type:'evidence',message:message(s,extra)});
function ready(){return observe(t(initial(),{type:'connect',session}));}
function ack(s,id,extra={}){return observe(s,{type:'ack',id,ok:true,applied:true,reason:'OK',...extra});}
function sent(s,kind,id,extra={}){return t(t(s,request(kind,id,extra)),{type:'send',id});}
function enabled(){return ack(sent(ready(),'resume','resume',{conditionsValid:true}),'resume',{mode:'AUTO',policy:'ENABLED'});}
const manual={pump:3,on:true,durationMs:4000,blockers:[],conditionsValid:true};

test('boot/reconciliação: desconhecido não é OFF nem AUTO',()=>{
 const s=initial();assert.deepEqual(s.pumps,[null,null,null]);assert.equal(s.confirmed,'UNKNOWN');
 assert.equal(t(s,request('manual','m',manual)).commands[0].reason,'NOT_RECONCILED');
 assert.equal(ready().confirmed,'SUSPENDED');
});
test('M07/M14: suspensão cancela partidas não enviadas, sem inventar OFF',()=>{
 let s=t(ready(),request('manual','m',manual));s=observe(s,{pumps:[false,false,true]});
 s=t(s,request('suspend','stop'));assert.equal(s.commands[0].status,'CANCELLED');assert.equal(s.pumps[2],true);
 assert.equal(s.desired,'SUSPENDED');assert.equal(s.commands[1].status,'QUEUED');
 assert.throws(()=>t(s,{type:'send',id:'m'}));
 s=t(s,{type:'send',id:'stop'});s=ack(s,'stop');assert.equal(s.commands[1].status,'CONFIRMED');
});
test('M07: partida transmitida vira incerta; parada segue após liberação do canal',()=>{
 let s=sent(ready(),'manual','m',manual);s=t(s,request('suspend','stop'));
 assert.equal(s.commands[0].status,'UNKNOWN');s=t(s,{type:'send',id:'stop'});
 assert.equal(s.commands[1].status,'SENT');
});
test('M17: retomada explícita exige condições e ACK aplicado',()=>{
 assert.equal(t(ready(),request('resume','r')).commands[0].status,'REFUSED');
 let s=sent(ready(),'resume','r',{conditionsValid:true});assert.equal(s.confirmed,'SUSPENDED');assert.equal(s.resume,'REQUESTED');
 s=ack(s,'r',{policy:'ENABLED',mode:'AUTO',applied:false});assert.equal(s.resume,'REQUESTED');
 s=ack(s,'r',{policy:'ENABLED',mode:'AUTO'});assert.equal(s.resume,'CONFIRMED');assert.equal(s.confirmed,'ENABLED');
});
test('M14: parada nova vence retomada antiga e ACK atrasado',()=>{
 let s=sent(ready(),'resume','r',{conditionsValid:true});const old=message(s,{type:'ack',id:'r',ok:true,applied:true,reason:'OK',policy:'ENABLED',mode:'AUTO'});
 s=t(s,request('suspend','stop'));s=t(s,{type:'evidence',message:old});assert.equal(s.desired,'SUSPENDED');assert.equal(s.resume,'NOT_REQUESTED');
 assert.equal(s.commands[0].status,'UNKNOWN');
});
test('M04/M05/M12/M13: manual novo mantém suspensão e respeita cada bloqueio',()=>{
 for(const reason of ['SOIL_WET','SENSOR','SOURCE_EMPTY','DEST_FULL','COOLDOWN','MAX_TIME','CAPACITY','START_GAP','BOOT']){
  const s=t(ready(),request('manual','m',{...manual,blockers:[reason]}));assert.equal(s.commands[0].reason,reason);
 }
 let s=sent(ready(),'manual','m',manual);assert.equal(s.pumps[2],false);
 s=ack(s,'m',{pumps:[false,false,true]});assert.equal(s.commands[0].status,'CONFIRMED');assert.equal(s.confirmed,'SUSPENDED');
});
test('M16: sensores/perfil/saídas insuficientes não autorizam retomada',()=>{
 assert.equal(t(ready(),request('manual','m',{...manual,conditionsValid:false})).commands[0].reason,'SENSOR_UNAVAILABLE');
 assert.equal(t(ready(),request('manual','m',{...manual,profile:'87654321'})).commands[0].reason,'NOT_RECONCILED');
 assert.equal(t(observe(ready(),{pumps:[true,false,false]}),request('resume','r',{conditionsValid:true})).commands[0].reason,'RESUME_CONDITIONS');
});
test('M08/M09/M15: ocorrência impedida não é reproduzida após retomada',()=>{
 let s=t(ready(),request('schedule','occ1',{...manual,occurrence:'plant-1:date:time'}));assert.equal(s.commands[0].reason,'AUTOMATION_SUSPENDED');
 s=ack(sent(s,'resume','r',{conditionsValid:true}),'r',{policy:'ENABLED',mode:'AUTO'});
 s=t(s,request('schedule','occ2',{...manual,occurrence:'plant-1:date:time'}));assert.equal(s.commands.at(-1).reason,'OCCURRENCE_SEEN');
});
test('M15: agendamento AUTO não duplica ciclo ativo e duração é limitada',()=>{
 let s=observe(enabled(),{mode:'AUTO',policy:'ENABLED',pumps:[false,false,true]});
 s=t(s,request('schedule','s',{...manual,occurrence:'one'}));assert.equal(s.commands.at(-1).reason,'ALREADY_RUNNING');
 assert.throws(()=>t(ready(),request('manual','m',{...manual,durationMs:60001})));
});
test('T05: ACK positivo sem saída desejada é aceito pendente; NACK não é timeout',()=>{
 let s=ack(sent(ready(),'manual','m',manual),'m');assert.equal(s.commands[0].status,'ACCEPTED_PENDING');
 s=ack(s,'m',{ok:false,reason:'SOIL_WET'});assert.equal(s.commands[0].status,'REFUSED');assert.equal(s.commands[0].reason,'SOIL_WET');
});
test('T06: timeout não é recusa; telemetria posterior não inventa ACK',()=>{
 let s=t(sent(ready(),'manual','m',manual),{type:'timeout',id:'m'});assert.equal(s.commands[0].status,'UNKNOWN');
 s=observe(s,{pumps:[false,false,true]});assert.equal(s.pumps[2],true);assert.equal(s.commands[0].status,'UNKNOWN');
 s=ack(s,'m',{pumps:[false,false,true]});assert.equal(s.commands[0].status,'UNKNOWN');
});
test('M10/M11: perda/reinício mantém intenção suspensa e não reaproveita fila',()=>{
 for(const type of ['disconnect','restart']){
  let s=t(sent(ready(),'manual','m',manual),{type});assert.equal(s.desired,'SUSPENDED');assert.deepEqual(s.pumps,[null,null,null]);
  assert.equal(s.commands[0].status,'UNKNOWN');s=t(s,{type:'connect',session:'0000000000000002'});
  assert.equal(s.commands[0].status,'UNKNOWN');assert.equal(s.confirmed,'UNKNOWN');
 }
 assert.equal(initial({revision:12,desired:'SUSPENDED'}).revision,12);
});
test('sessão/revisão/sequência incompatíveis não confirmam nada',()=>{
 const s=sent(ready(),'manual','m',manual);
 for(const extra of [{session:'0000000000000002'},{revision:1},{sequence:s.lastEvidence}]){
  assert.deepEqual(observe(s,{type:'ack',id:'m',ok:true,applied:true,reason:'OK',pumps:[false,false,true],...extra}),s);
 }
 assert.throws(()=>validateMessage({...message(s),version:1}));
 for(const pumps of [[null,false,false],[true],['false',false,false]])assert.throws(()=>validateMessage(message(s,{pumps})));
});
test('M18: cliente e pedido não autorizado não geram comando transmitível',()=>{
 for(const extra of [{role:'cliente'},{authorized:false},{actor:null}]){
  const s=t(ready(),request('suspend','stop',extra));assert.equal(s.commands[0].reason,'UNAUTHORIZED');assert.equal(s.revision,0);
 }
});
test('transições inválidas, duplicidade e canal ocupado são rejeitados sem mutação',()=>{
 const s=ready(),copy=structuredClone(s);assert.throws(()=>t(s,{type:'invalid'}));assert.deepEqual(s,copy);
 const pending=sent(s,'manual','m',manual);assert.throws(()=>t(pending,request('manual','m',manual)));
 const second=t(pending,request('manual','m2',manual));assert.throws(()=>t(second,{type:'send',id:'m2'}));
 assert.throws(()=>t(s,{type:'timeout',id:'missing'}));
});
test('revisão não faz wrap; esgotamento não autoriza retomada',()=>{
 const s={...ready(),revision:0xffffffff};assert.throws(()=>t(s,request('resume','r',{conditionsValid:true})));
});
test('R08: contrato global não aceita suspensão individual',()=>{
 assert.throws(()=>t(ready(),request('suspend-pump','s',{pump:3})));
});
test('corrupção persistida, reuso de sessão e agendamento sem reconciliação',()=>{
 for(const durable of [{revision:null},{revision:-1,desired:'SUSPENDED'},{revision:1,desired:'ENABLED'}])assert.throws(()=>initial(durable));
 const s=t(ready(),{type:'disconnect'});assert.throws(()=>t(s,{type:'connect',session}));
 const scheduled=t(s,request('schedule','s',{...manual,occurrence:'offline'}));assert.deepEqual(scheduled.occurrences,['offline']);
 assert.equal(scheduled.commands[0].status,'REFUSED');
 assert.throws(()=>t(ready(),request('schedule','off',{...manual,on:false,occurrence:'bad'})));
});
test('candidato compacto v2: orçamento máximo RX/TX sem mudar parser ativo',()=>{
 const frame=(sequence,data)=>{
  const raw=JSON.stringify(data);let checksum=0;for(const byte of Buffer.from(`2|${sequence}|${raw}`))checksum=(checksum+byte)&65535;
  return JSON.stringify({v:2,seq:sequence,data,checksum})+'\n';
 };
 const command=['m','f'.repeat(16),0xffffffff,0xffffffff,3,1,120000,'f'.repeat(8)];
 const evidence=['a','f'.repeat(16),0xffffffff,0xffffffff,1,1,0,7,'f'.repeat(8),511,9];
 assert.ok(Buffer.byteLength(frame(0xffffffff,command))<192);
 assert.ok(Buffer.byteLength(frame(0xffffffff,evidence))<360);
});
test('isolamento: fontes operacionais não importam o modelo AUT-2A',()=>{
 function visit(dir){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const p=dir+'/'+entry.name;if(entry.isDirectory())visit(p);else if(/\.(js|html)$/.test(p))assert.doesNotMatch(fs.readFileSync(p,'utf8'),/aut2-contract|support\/aut2/);}}
 visit('src');visit('public');assert.doesNotMatch(fs.readFileSync('server.js','utf8'),/aut2-contract/);
 assert.equal(require('../src/protocol').VERSION,1);
});
