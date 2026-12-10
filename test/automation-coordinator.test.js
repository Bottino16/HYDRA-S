const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {AutomationPolicyStore}=require('../src/services/automation-policy-store');
const {AutomationCoordinator}=require('../src/services/automation-coordinator');
const {IsolatedController}=require('./support/aut2-controller');
const session='0000000100000001',profile='00000001';
function setup(t,{directory=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-aut2c-')),transport:custom,fault}={}){
 const identities=new WeakMap(),master={},client={},fake={role:'master',active:true,id:1};identities.set(master,{role:'master',active:true,id:1});identities.set(client,{role:'cliente',active:true,id:2});
 const sent=[];let seq=0;const transport=custom||{capabilities:()=>({version:2,suspension:true,fresh:true,session,profile}),send:async c=>{sent.push(c);return {version:2,type:'ack',session:c.session,revision:c.revision,sequence:++seq,id:c.id,profile,ok:true,applied:true,policy:c.kind==='resume'?'ENABLED':'SUSPENDED',mode:c.kind==='resume'?'AUTO':'MANUAL',pumps:c.kind==='manual'&&c.on?[false,false,true]:[false,false,false]};}};
 const store=new AutomationPolicyStore({directory,fault}),authorize=async ctx=>identities.get(ctx),service=new AutomationCoordinator({store,authorize,transport,clock:()=>1000});
 t.after(()=>{if(!store.closed)service.close();});
 return {service,store,master,client,fake,sent,directory,transport,identities,authorize};
}
function reconcile(s,extra={}){return s.receive({version:2,type:'state',session,revision:s.snapshot().revision,sequence:0,profile,policy:'SUSPENDED',mode:'MANUAL',pumps:[false,false,false],...extra});}
async function resume(x){const c=await x.service.request('resume',x.master,{profile,conditionsValid:true});await x.service.flush();return c;}
const manual={pump:3,on:true,durationMs:1000,profile,conditionsValid:true,blockers:[]};

test('MASTER: pedido persistido não é suspensão confirmada nem OFF',async t=>{
 const x=setup(t);x.service.connect();const c=await x.service.request('suspend',x.master);
 assert.equal(c.status,'QUEUED');assert.deepEqual(x.service.snapshot().pumps,[null,null,null]);assert.equal(x.service.snapshot().phase,'SUSPENSION_REQUESTED');
 const saved=JSON.parse(fs.readFileSync(path.join(x.directory,'policy.json'))).data;assert.equal(saved.desired,'SUSPENDED');assert.equal(saved.commands[0].actor,1);
 await x.service.flush();assert.equal(x.service.snapshot().phase,'SUSPENSION_CONFIRMED');
});
test('CLIENTE, contexto falso e sessão revogada não autorizam envio',async t=>{
 const x=setup(t);x.service.connect();reconcile(x.service);
 for(const ctx of [x.client,x.fake,{}])await assert.rejects(x.service.request('suspend',ctx),e=>e.status===403);
 await x.service.request('manual',x.master,manual);x.identities.set(x.master,{role:'master',active:false,id:1});
 await x.service.flush();assert.equal(x.sent.length,0);assert.equal(x.service.snapshot().commands[0].reason,'AUTHORIZATION_REVOKED');
});
test('retomada requer ACK correlacionado; estado isolado não libera AUTO',async t=>{
 const x=setup(t);x.service.connect();reconcile(x.service);await resume(x);
 assert.equal(x.service.snapshot().phase,'RESUME_CONFIRMED');assert.equal(x.service.snapshot().mode,'AUTO');
});
test('pedidos concorrentes: barreira cancela espera e tem prioridade local',async t=>{
 const x=setup(t);x.service.connect();reconcile(x.service);
 const [a,b]=await Promise.all([x.service.request('manual',x.master,manual),x.service.request('suspend',x.master)]);
 assert.equal(x.service.snapshot().commands.find(c=>c.id===a.id).status,'CANCELLED');
 await x.service.flush();assert.equal(x.sent[0].id,b.id);assert.equal(x.sent.length,1);
});
test('suspensão durante envio não interrompe frame nem confirma ACK antigo',async t=>{
 let finish;const sent=[],transport={capabilities:()=>({version:2,suspension:true,fresh:true,session,profile}),send:c=>{sent.push(c);return new Promise(r=>{finish=r;});}};
 const x=setup(t,{transport});x.service.connect();reconcile(x.service);await x.service.request('manual',x.master,manual);const sending=x.service.flush();await new Promise(setImmediate);
 const stop=await x.service.request('suspend',x.master);assert.equal(await x.service.flush(),false);assert.equal(sent.length,1);
 finish({version:2,type:'ack',session,revision:0,sequence:1,profile,id:sent[0].id,ok:true,applied:true,mode:'MANUAL',policy:'SUSPENDED',pumps:[false,false,true]});await sending;
 assert.equal(x.service.snapshot().commands[0].status,'UNKNOWN');assert.equal(x.service.snapshot().commands.find(c=>c.id===stop.id).status,'QUEUED');
});
test('ACK perdido/timeout é UNKNOWN; ACK tardio não ressuscita pedido',async t=>{
 const x=setup(t);x.transport.send=async()=>{throw new Error('timeout virtual');};x.service.connect();const c=await x.service.request('suspend',x.master);await x.service.flush();
 assert.equal(x.service.snapshot().phase,'SUSPENSION_UNKNOWN');
 x.service.receive({version:2,type:'ack',session,revision:c.revision,sequence:1,profile,id:c.id,ok:true,applied:true,policy:'SUSPENDED',mode:'MANUAL',pumps:[false,false,false]});
 assert.equal(x.service.snapshot().commands[0].status,'UNKNOWN');assert.deepEqual(x.service.snapshot().pumps,[false,false,false]);
});
test('reinício com pedido pendente conserva intenção, autoria e não reenvia',async t=>{
 const x=setup(t);x.service.connect();const c=await x.service.request('suspend',x.master,{key:'stop-1'});x.service.close();
 const y=setup(t,{directory:x.directory});y.service.connect();assert.equal(y.service.snapshot().commands[0].status,'CANCELLED');
 const repeat=await y.service.request('suspend',y.master,{key:'stop-1'});assert.equal(repeat.id,c.id);await y.service.flush();assert.equal(y.sent.length,0);
});
test('reinício com intenção ENABLED exige nova reconciliação/retomada',async t=>{
 const x=setup(t);x.service.connect();reconcile(x.service);await resume(x);x.service.close();const y=setup(t,{directory:x.directory});
 assert.equal(y.service.snapshot().desired,'SUSPENDED');assert.equal(y.service.snapshot().confirmed,'UNKNOWN');assert.deepEqual(y.service.snapshot().pumps,[null,null,null]);
});
test('integridade, versão e escritor concorrente falham fechados',t=>{
 const x=setup(t);assert.throws(()=>new AutomationPolicyStore({directory:x.directory}),/EEXIST/);
 x.service.close();fs.writeFileSync(path.join(x.directory,'policy.json'),'broken');
 const store=new AutomationPolicyStore({directory:x.directory});t.after(()=>store.close());
 assert.throws(()=>new AutomationCoordinator({store,authorize:x.authorize,transport:x.transport}),/JSON|Unexpected/);
});
test('falha de gravação não anuncia persistência e mantém barreira em memória',async t=>{
 let fail=false;const x=setup(t,{fault:stage=>{if(fail&&stage==='beforeRename')throw new Error('disco simulado');}});
 x.service.connect();reconcile(x.service);fail=true;await x.service.request('suspend',x.master);
 assert.equal(x.service.snapshot().persisted,false);assert.equal(x.service.snapshot().desired,'SUSPENDED');
 assert.equal(x.service.snapshot().persistedStateStale,true);assert.equal(x.service.snapshot().lastPersisted.revision,0);
 await x.service.flush();assert.equal(x.sent[0].kind,'suspend');
 const c=await x.service.request('manual',x.master,manual);assert.equal(c.reason,'PERSISTENCE_UNAVAILABLE');
});
test('agendamento impedido é identificável e não acumula após retomada/reinício',async t=>{
 const x=setup(t);x.service.connect();reconcile(x.service);
 const blocked=await x.service.request('schedule',x.master,{...manual,occurrence:'sim:1:2026-12-02:10:00'});assert.equal(blocked.reason,'AUTOMATION_SUSPENDED');
 await resume(x);const again=await x.service.request('schedule',x.master,{...manual,occurrence:'sim:1:2026-12-02:10:00'});assert.equal(again.reason,'OCCURRENCE_SEEN');
});
test('v1 incompatível não recebe nenhum comando ou fallback',async t=>{
 const sent=[],x=setup(t,{transport:{capabilities:()=>({version:1}),send:async c=>sent.push(c)}});
 assert.equal(x.service.connect(),false);await x.service.request('suspend',x.master);assert.equal(await x.service.flush(),false);assert.equal(sent.length,0);
 assert.equal(x.service.snapshot().phase,'CONTROLLER_UNAVAILABLE');
});
test('estado divergente não é normalização positiva',t=>{
 const x=setup(t);x.service.connect();reconcile(x.service,{mode:'AUTO'});assert.equal(x.service.snapshot().phase,'STATE_INCONSISTENT');
});
test('integração isolada com AUT-2B usa guardas reais, sem parser/serial',async t=>{
 const engine=new IsolatedController();engine.connect(1,1,1,5000);let sequence=0;
 const sensors={floats:[true,true,false,true,false],validFloats:31,soil:40,boxPercent:50,soilValid:true,ultraValid:true,dhtValid:true,floatAt:5000,soilAt:5000,ultraAt:5000,dhtAt:5000};
 const transport={capabilities:()=>({version:2,suspension:true,fresh:true,session,profile}),send:async c=>{
  const q=++sequence;let ok;
  if(c.kind==='suspend')ok=engine.suspend(true,1,1,c.revision,q,5000);
  else if(c.kind==='manual')ok=engine.manual(true,1,1,c.revision,q,c.pump,c.on,c.durationMs,sensors,5000);
  else ok=engine.resume(true,1,1,c.revision,q,1,sensors,5000);
  const s=engine.snapshot();return {version:2,type:'ack',id:c.id,session,revision:c.revision,sequence:q,profile,ok,applied:true,policy:s.policy,mode:s.mode,pumps:s.pumps};
 }};
 const x=setup(t,{transport});x.service.connect();await x.service.request('suspend',x.master);await x.service.flush();assert.equal(x.service.snapshot().phase,'SUSPENSION_CONFIRMED');
 const c=await x.service.request('manual',x.master,manual);await x.service.flush();assert.equal(x.service.snapshot().commands.find(v=>v.id===c.id).status,'REFUSED');assert.equal(engine.snapshot().reasons[2],9);
});
test('isolamento: fontes ativas não importam coordenador/persistência novos',()=>{
 for(const file of ['server.js','src/services/device-service.js','src/services/scheduler.js','src/device-link.js'])assert.doesNotMatch(fs.readFileSync(file,'utf8'),/automation-coordinator|automation-policy-store/);
 assert.equal(require('../src/protocol').VERSION,1);
});
test('etapas de gravação interrompidas não recuperam ON antigo',async t=>{
 for(const stage of ['beforeWrite','afterWrite','beforeRename','afterRename']){
  let fail=false;const x=setup(t,{fault:p=>{if(fail&&p===stage)throw new Error('falha '+stage);}});x.service.connect();reconcile(x.service);
  fail=true;await x.service.request('manual',x.master,{...manual,key:'once'});assert.equal(x.service.snapshot().persisted,false);x.service.close();
  const y=setup(t,{directory:x.directory});y.service.connect();await y.service.flush();assert.equal(y.sent.length,0);assert.equal(y.service.snapshot().desired,'SUSPENDED');
 }
});
test('schema futuro com integridade válida continua incompatível',t=>{
 const crypto=require('node:crypto'),x=setup(t);x.service.close();const file=path.join(x.directory,'policy.json'),e=JSON.parse(fs.readFileSync(file));
 e.data.schema=2;e.hash=crypto.createHash('sha256').update(JSON.stringify(e.data)).digest('hex');fs.writeFileSync(file,JSON.stringify(e));
 const store=new AutomationPolicyStore({directory:x.directory});t.after(()=>store.close());assert.throws(()=>store.read(),/inválida/);
});
test('mesma chave não é enviada duas vezes; revalidação pode revogar pedido',async t=>{
 const x=setup(t);x.service.connect();reconcile(x.service);
 const a=await x.service.request('manual',x.master,{...manual,key:'manual-1'}),b=await x.service.request('manual',x.master,{...manual,key:'manual-1'});assert.equal(a.id,b.id);
 await Promise.all([x.service.flush(),x.service.flush()]);assert.equal(x.sent.length,1);
});
test('ACK incompatível, parcial e de revisão anterior não confirma retomada',async t=>{
 let finish;const x=setup(t);x.transport.send=c=>new Promise(r=>{finish=r;});x.service.connect();reconcile(x.service);
 const c=await x.service.request('resume',x.master,{profile,conditionsValid:true}),sending=x.service.flush();await new Promise(setImmediate);
 const ack={version:2,type:'ack',session,revision:c.revision,sequence:1,profile,id:c.id,ok:true,applied:true,policy:'ENABLED',mode:'AUTO',pumps:[false,false,false]};
 for(const bad of [{version:1},{session:'0000000200000001'},{revision:0},{pumps:[null,false,false]}])assert.equal(x.service.receive({...ack,...bad}),false);
 assert.notEqual(x.service.snapshot().confirmed,'ENABLED');finish({...ack,applied:false});await sending;
 assert.equal(x.service.snapshot().commands[0].status,'ACCEPTED_PENDING');
});
test('pedido enviado recuperado após reinício é UNKNOWN, não sucesso ou replay',async t=>{
 const x=setup(t);x.service.connect();await x.service.request('suspend',x.master);let reject;
 x.transport.send=()=>new Promise((_,r)=>{reject=r;});const task=x.service.flush();await new Promise(setImmediate);x.service.close();
 const y=setup(t,{directory:x.directory});assert.equal(y.service.snapshot().commands[0].status,'UNKNOWN');y.service.connect();await y.service.flush();assert.equal(y.sent.length,0);
 reject(new Error('fim do transporte falso'));await task;
});
test('arquivo não guarda senha/token/campos extras do navegador',async t=>{
 const x=setup(t);x.service.connect();await x.service.request('suspend',x.master,{senha:'secret-not-for-disk',cookie:'cookie-not-for-disk'});
 const saved=fs.readFileSync(path.join(x.directory,'policy.json'),'utf8');assert.doesNotMatch(saved,/secret-not-for-disk|cookie-not-for-disk|senha|cookie/);
 assert.equal(JSON.parse(saved).data.source,'SIMULATION');
});
test('política durável é recuperada por outro processo Node sem replay',async t=>{
 const cp=require('node:child_process'),x=setup(t);x.service.connect();await x.service.request('suspend',x.master);x.service.close();
 const script=`const {AutomationPolicyStore}=require('./src/services/automation-policy-store');const {AutomationCoordinator}=require('./src/services/automation-coordinator');const store=new AutomationPolicyStore({directory:process.argv[1]});const c=new AutomationCoordinator({store,authorize:async()=>null,transport:{capabilities:()=>({version:1})}});console.log(JSON.stringify({desired:c.snapshot().desired,status:c.snapshot().commands[0].status,pumps:c.snapshot().pumps}));c.close();`;
 const result=JSON.parse(cp.execFileSync(process.execPath,['-e',script,x.directory],{encoding:'utf8'}));
 assert.deepEqual(result,{desired:'SUSPENDED',status:'CANCELLED',pumps:[null,null,null]});
});
test('reconexão com sessão reutilizada permanece incompatível',t=>{
 const x=setup(t);assert.equal(x.service.connect(),true);assert.equal(x.service.connect(),false);assert.equal(x.service.snapshot().phase,'CONTROLLER_UNAVAILABLE');
});
test('mudança de estado entre admissão e envio impede comando antigo',async t=>{
 const x=setup(t);x.service.connect();reconcile(x.service);await x.service.request('manual',x.master,manual);
 reconcile(x.service,{sequence:1,policy:'ENABLED',mode:'AUTO'});await x.service.flush();
 assert.equal(x.sent.length,0);assert.equal(x.service.snapshot().commands[0].reason,'STATE_CHANGED');
});
