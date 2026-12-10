const {test}=require('node:test'),assert=require('node:assert/strict');
const {IsolatedController:C}=require('./support/aut2-controller');
const {limits,R}=require('../src/pump-control');
function input(now=5000,extra={}){return {floats:[true,true,false,true,false],validFloats:31,soil:10,boxPercent:50,soilValid:true,ultraValid:true,dhtValid:true,floatAt:now,soilAt:now,ultraAt:now,dhtAt:now,...extra};}
function ready(){const c=new C();assert.equal(c.connect(1,1,1,5000),true);return c;}
const manual=(c,id=3,now=5000,s=input(now),q=1,ms=4000)=>c.manual(true,1,1,0,q,id,true,ms,s,now);

test('boot desconhecido permanece OFF; conexão não retoma AUTO',()=>{
 const c=new C();for(const now of [0,5000,50000])assert.deepEqual(c.tick(input(now),now).pumps,[false,false,false]);
 assert.equal(c.snapshot().policy,'UNKNOWN');assert.equal(c.connect(1,1,1,50001),true);
 assert.equal(c.tick(input(50001),50001).policy,'SUSPENDED');assert.equal(c.snapshot().mode,'MANUAL');
});
test('suspensão local cancela três saídas/pedidos e comandos de revisão antiga',()=>{
 const c=ready();manual(c,1);manual(c,2,5000,input(),2);manual(c,3,5000,input(),3);
 assert.equal(c.snapshot().pumps.filter(Boolean).length,1);assert.equal(c.snapshot().requested.filter(Boolean).length,3);
 assert.equal(c.suspend(true,1,1,1,4,5001),true);assert.deepEqual(c.snapshot().pumps,[false,false,false]);
 assert.deepEqual(c.snapshot().requested,[false,false,false]);assert.equal(manual(c,3,5002,input(5002),5),false);
 assert.deepEqual(c.tick(input(8000),8000).pumps,[false,false,false]);
});
test('manual novo pode operar sem liberar automação; fim mantém suspensão',()=>{
 const c=ready();assert.equal(c.suspend(true,1,1,1,1,5000),true);
 assert.equal(c.manual(true,1,1,1,2,3,true,1000,input(),5000),true);assert.equal(c.snapshot().pumps[2],true);
 assert.equal(c.tick(input(6000),6000).pumps[2],false);assert.equal(c.snapshot().policy,'SUSPENDED');
});
test('retomada explícita reavalia demanda, sem garantir ON e sem apagar cooldown',()=>{
 const c=ready();assert.equal(c.resume(false,1,1,1,1,1,input(),5000),false);
 assert.equal(c.resume(true,1,1,1,1,2,input(),5000),false);
 assert.equal(c.resume(true,1,1,1,1,1,input(),5000),true);assert.equal(c.snapshot().pumps[2],false);
 assert.equal(c.tick(input(),5000).pumps[2],true);
 c.suspend(true,1,1,2,2,5001);assert.equal(c.resume(true,1,1,3,3,1,input(5002),5002),true);
 assert.equal(c.tick(input(5002),5002).pumps[2],false);assert.equal(c.snapshot().reasons[2],R.COOLDOWN);
});
test('suspensão vence retomada anterior nas duas ordens de concorrência',()=>{
 const c=ready();c.resume(true,1,1,1,1,1,input(),5000);c.suspend(true,1,1,2,2,5000);
 assert.equal(c.resume(true,1,1,1,1,1,input(),5000),false);assert.equal(c.snapshot().policy,'SUSPENDED');
 assert.equal(c.manual(true,1,1,1,3,3,true,1000,input(),5000),false);
});
test('heartbeat perdido/reconexão não libera suspensão nem repete manual',()=>{
 const c=ready();manual(c);assert.deepEqual(c.tick(input(15000),15000).pumps,[false,false,false]);
 assert.equal(c.snapshot().policy,'UNKNOWN');assert.equal(c.heartbeat(1,1,15000),false);
 assert.equal(c.connect(1,1,1,15001),false);assert.equal(c.connect(1,2,1,15001),true);
 assert.equal(c.tick(input(15001),15001).policy,'SUSPENDED');assert.equal(manual(c,3,15002,input(15002),2),false);
});
test('comando recebido sem tick após prazo não ressuscita comunicação',()=>{
 for(const kind of ['manual','resume','heartbeat']){
  const c=ready();const now=15000;
  const ok=kind==='manual'?manual(c,3,now,input(now)):kind==='resume'?c.resume(true,1,1,1,1,1,input(now),now):c.heartbeat(1,1,now);
  assert.equal(ok,false);assert.equal(c.snapshot().policy,'UNKNOWN');
 }
});
test('reinício da instância volta desconhecido e sem saídas, não restaura autorização',()=>{
 let c=ready();manual(c);c.suspend(true,1,1,1,2,5001);c=new C(5002);
 assert.equal(c.snapshot().policy,'UNKNOWN');assert.equal(c.resume(true,1,1,2,3,1,input(10002),10002),false);
 assert.deepEqual(c.tick(input(10002),10002).pumps,[false,false,false]);
});
test('SOIL_WET preservado na igualdade; correção do sensor não repete pedido recusado',()=>{
 const c=ready();assert.equal(manual(c,3,5000,input(5000,{soil:limits.wet})),false);
 assert.equal(c.snapshot().reasons[2],R.SOIL_WET);assert.deepEqual(c.tick(input(5001),5001).pumps,[false,false,false]);
});
test('sensores ausentes, vencidos, contraditórios e fonte seca bloqueiam',()=>{
 for(const extra of [{soilValid:false},{dhtValid:false},{ultraValid:false},{soilAt:0},{floats:[true,true,false,false,true]}]){
  const c=ready();assert.equal(manual(c,3,5000,input(5000,extra)),false);assert.equal(c.snapshot().pumps[2],false);
 }
 const c=ready();assert.equal(manual(c,3,5000,input(5000,{floats:[true,true,false,false,false],boxPercent:0})),false);
 assert.equal(c.snapshot().reasons[2],R.SOURCE_EMPTY);
 assert.equal(ready().resume(true,1,1,1,1,1,input(5000,{dhtValid:false}),5000),false);
});
test('limites de duração, simultaneidade e gap mantidos',()=>{
 const c=ready();assert.equal(manual(c,3,5000,input(),1,60001),false);
 assert.equal(manual(c,1),true);assert.equal(manual(c,2,5000,input(),2),true);assert.equal(c.snapshot().reasons[1],R.CAPACITY);
 c.manual(true,1,1,0,3,1,false,0,input(5001),5001);assert.equal(c.tick(input(5001),5001).pumps[1],false);
 assert.equal(c.tick(input(7000),7000).pumps[1],false);assert.equal(manual(c,2,7000,input(7000),4),true);assert.ok(c.snapshot().pumps.filter(Boolean).length<=limits.max);
});
test('histerese do ciclo interrompido não reaparece entre dry e wet',()=>{
 const c=ready();c.resume(true,1,1,1,1,1,input(),5000);c.tick(input(),5000);c.suspend(true,1,1,2,2,5001);
 c.heartbeat(1,1,35001); // expirado: exige sessão nova
 assert.equal(c.connect(1,2,1,35002),true);
 assert.equal(c.resume(true,1,2,3,1,1,input(35002,{soil:30}),35002),true);
 assert.equal(c.tick(input(35002,{soil:30}),35002).pumps[2],false);
});
test('conjunto de boias completo permanece sujeito às guardas existentes',()=>{
 let count=0;
 for(let mask=0;mask<32;mask++)for(let valid=0;valid<32;valid++)for(let id=1;id<=3;id++){
  const floats=Array.from({length:5},(_,i)=>!!(mask&(1<<i))),s=input(5000,{floats,validFloats:valid,boxPercent:floats[4]?100:floats[3]?50:0}),c=ready();manual(c,id,5000,s);
  const well=(valid&6)===6&&!(floats[2]&&!floats[1]),box=(valid&24)===24&&!(floats[4]&&!floats[3]);
  const expected=id===1?!!((valid&1)&&well&&floats[0]&&!floats[2]):id===2?!!(well&&box&&floats[1]&&!floats[4]):!!(box&&floats[3]);
  assert.equal(c.snapshot().pumps[id-1],expected);count++;
 }assert.equal(count,3072);
});
test('ausência numérica e boia null não viram medição zero/false válida',()=>{
 for(const extra of [{soil:null},{soil:NaN},{boxPercent:null},{floats:[true,true,false,null,false]}]){
  const c=ready();assert.equal(manual(c,3,5000,input(5000,extra)),false);assert.equal(c.snapshot().reasons[2],R.SENSOR);
 }
});
test('máximo de ciclo e cooldown preservados nas três bombas',()=>{
 for(let id=1;id<=3;id++){
  const c=ready(),end=5000+limits.cycles[id-1];assert.equal(manual(c,id,5000,input(),1,limits.cycles[id-1]),true);
  for(let now=14000;now<end;now+=9000){assert.equal(c.heartbeat(1,1,now),true);c.tick(input(now),now);assert.equal(c.snapshot().pumps[id-1],true);}
  c.heartbeat(1,1,end);c.tick(input(end),end);assert.equal(c.snapshot().pumps[id-1],false);assert.equal(c.snapshot().reasons[id-1],R.MAX_TIME);
  assert.equal(manual(c,id,end+1,input(end+1),2),false);assert.equal(c.snapshot().reasons[id-1],R.COOLDOWN);
 }
});
test('isolamento: sketch, backend e transporte v1 não importam os controladores AUT-2B',()=>{
 const fs=require('node:fs');
 for(const p of ['firmware/sda/sda.ino','src/simulated-board.js','src/services/device-service.js','src/protocol.js','server.js'])assert.doesNotMatch(fs.readFileSync(p,'utf8'),/Aut2Control|aut2-controller|IsolatedController/);
 assert.equal(require('../src/protocol').VERSION,1);
});
test('última revisão/sequência reservada à suspensão, sem wrap ou nova energização',()=>{
 const c=ready();assert.equal(c.resume(true,1,1,0xffffffff,1,1,input(),5000),false);
 assert.equal(c.manual(true,1,1,0,0xffffffff,3,true,4000,input(),5000),false);
 assert.equal(c.suspend(true,1,1,0xffffffff,0xffffffff,5000),true);
 assert.equal(c.manual(true,1,1,0xffffffff,0xffffffff,3,true,4000,input(),5000),false);
 assert.deepEqual(c.snapshot().pumps,[false,false,false]);
});
test('AUTO reavalia soil wet e preserva histerese normal até wet',()=>{
 const c=ready();c.resume(true,1,1,1,1,1,input(),5000);c.tick(input(),5000);
 assert.equal(c.tick(input(5001,{soil:30}),5001).pumps[2],true);
 assert.equal(c.tick(input(5002,{soil:limits.wet}),5002).pumps[2],false);
 assert.equal(c.snapshot().reasons[2],R.SOIL_WET);
});
