const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {AutomationPolicyStore}=require('../src/services/automation-policy-store');
const {AutomationCoordinator}=require('../src/services/automation-coordinator');
const {IsolatedTransport}=require('./support/aut2-transport');
const {IsolatedController}=require('./support/aut2-controller');
const {PumpControl}=require('../src/pump-control');
const profile='00000001';
function fixture(t,options={}){
 let now=-6000,id=0;const jobs=new Map(),master={},principals=new WeakMap([[master,{id:1,role:'master',active:true}]]);
 const sensors=()=>{const at=(now+6000)>>>0;return {floats:[true,true,false,true,false],validFloats:31,soil:10,boxPercent:50,soilValid:true,ultraValid:true,dhtValid:true,floatAt:at,soilAt:at,ultraAt:at,dhtAt:at};};
 const transport=new IsolatedTransport({deviceNow:()=>((now+6000)>>>0),sensors});now=0;
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-aut2d-'));
 const timers={setTimeout:(fn,delay)=>{jobs.set(++id,{fn,at:now+delay});return id;},clearTimeout:id=>jobs.delete(id)};
 const create=()=>new AutomationCoordinator({store:new AutomationPolicyStore({directory}),authorize:async ctx=>principals.get(ctx),transport,clock:()=>100000+now,monotonic:()=>now,timers,...options});
 const instances=[];let c=create();instances.push(c);assert.equal(c.connect(),true);c.receive(transport.state());
 t.after(()=>{for(const c of instances)c.close();});
 return {get c(){return c;},transport,master,sensors,directory,jobs,
  advance(ms){now+=ms;for(const [id,job]of [...jobs])if(job.at<=now){jobs.delete(id);job.fn();}},
  setClock(value){now=value;},
  restartBackend(){c.close();c=create();instances.push(c);return c;},
  async suspend(){const q=await c.request('suspend',master);await c.flush();return q;},
  async resume(){const q=await c.request('resume',master,{profile,conditionsValid:true});await c.flush();return q;}};
}
const manual={profile,conditionsValid:true,blockers:[],pump:3,on:true,durationMs:1000};
const turn=()=>new Promise(setImmediate);

test('estado vence mesmo com heartbeat válido; último conhecido não é atual',t=>{
 const x=fixture(t);x.advance(4999);assert.equal(x.c.heartbeat(x.transport.heartbeat()),true);
 x.advance(1);assert.equal(x.c.snapshot().confirmed,'UNKNOWN');assert.deepEqual(x.c.snapshot().pumps,[null,null,null]);
 assert.deepEqual(x.c.snapshot().lastKnown.pumps,[false,false,false]);assert.equal(x.c.snapshot().reconciliation,'STATE_STALE');
});
test('heartbeat perdido vence apesar de estados recentes; heartbeat tardio não reconecta',t=>{
 const x=fixture(t,{stateStaleMs:20000,heartbeatMs:10000});x.advance(9999);x.c.receive(x.transport.state());
 x.advance(1);assert.equal(x.c.snapshot().reconciliation,'HEARTBEAT_LOST');assert.equal(x.c.heartbeat({version:2,session:'0000000100000001',sequence:2}),false);
});
test('ACK não renova telemetria e heartbeat duplicado não renova prazo',async t=>{
 const x=fixture(t);x.advance(4990);await x.suspend();x.advance(10);assert.equal(x.c.snapshot().reconciliation,'STATE_STALE');
 const y=fixture(t,{stateStaleMs:20000});const h=y.transport.heartbeat();assert.equal(y.c.heartbeat(h),true);y.advance(9000);assert.equal(y.c.heartbeat(h),false);
 y.advance(1000);assert.equal(y.c.snapshot().reconciliation,'HEARTBEAT_LOST');
});
test('ACK nunca entregue é limitado por prazo, invalida lease e rejeita retorno antigo',async t=>{
 const x=fixture(t);let finish,signal;x.transport.send=(c,options)=>{signal=options.signal;return new Promise(r=>{finish=r;});};
 const q=await x.c.request('suspend',x.master),running=x.c.flush();await turn();x.advance(2500);await running;
 assert.equal(signal.aborted,true);assert.equal(x.c.snapshot().reconciliation,'ACK_TIMEOUT');assert.equal(x.c.snapshot().commands[0].status,'UNKNOWN');
 finish({version:2,type:'ack',session:'0000000100000001',revision:q.revision,sequence:1,profile,id:q.id,ok:true,applied:true,policy:'SUSPENDED',mode:'MANUAL',pumps:[false,false,false]});await turn();
 assert.equal(x.c.snapshot().confirmed,'UNKNOWN');assert.equal(x.jobs.size,0);
});
test('ACK inválido não deixa comando eternamente SENT',async t=>{
 const x=fixture(t);x.transport.send=async()=>({version:1});await x.suspend();assert.equal(x.c.snapshot().commands[0].reason,'ACK_NOT_CORRELATED');
});
test('aceito pendente expira separadamente da recepção do ACK',async t=>{
 const x=fixture(t,{stateStaleMs:20000,heartbeatMs:20000});
 x.transport.send=async c=>({version:2,type:'ack',session:'0000000100000001',revision:c.revision,sequence:2,profile,id:c.id,ok:true,applied:false,policy:'SUSPENDED',mode:'MANUAL',pumps:[false,false,false]});
 await x.suspend();assert.equal(x.c.snapshot().commands[0].status,'ACCEPTED_PENDING');x.advance(5000);x.c.tick();assert.equal(x.c.snapshot().reconciliation,'COMMAND_CONFIRMATION_TIMEOUT');
});
test('reinício somente backend não restaura confirmação ou comando; consulta pode confirmar suspensão',async t=>{
 const x=fixture(t);await x.suspend();const c=x.restartBackend();assert.equal(c.snapshot().confirmed,'UNKNOWN');assert.equal(c.connect(),true);
 assert.equal(c.receive(x.transport.state()),true);assert.equal(c.snapshot().reconciliation,'MATCHED_SUSPENDED');assert.equal(await c.flush(),false);
});
test('reinício somente controlador exige sessão nova e nova suspensão explícita',async t=>{
 const x=fixture(t);await x.resume();x.transport.restart();x.c.disconnect('CONTROLLER_RESTART');assert.equal(x.c.connect(),true);
 const state=x.transport.state();assert.equal(x.c.receive(state),false);assert.equal(x.c.snapshot().confirmed,'UNKNOWN');
 await x.suspend();assert.equal(x.c.snapshot().confirmed,'SUSPENDED');assert.equal(x.transport.engine.snapshot().pumps[2],false);
});
test('reinício simultâneo preserva intenção conservadora, sem retomada implícita',async t=>{
 const x=fixture(t);await x.suspend();x.transport.restart();const c=x.restartBackend();c.connect();c.receive(x.transport.state());
 assert.equal(c.snapshot().desired,'SUSPENDED');assert.notEqual(c.snapshot().confirmed,'ENABLED');assert.equal(await c.flush(),false);
});
test('reinício em suspensão/retomada aguardando ACK não repete pedido',async t=>{
 for(const kind of ['suspend','resume']){
  const x=fixture(t);x.transport.send=()=>new Promise(()=>{});
  await x.c.request(kind,x.master,{profile,conditionsValid:true});const running=x.c.flush();await turn();const c=x.restartBackend();await running;
  c.connect();assert.equal(c.snapshot().commands[0].status,'UNKNOWN');assert.equal(c.snapshot().desired,'SUSPENDED');assert.equal(await c.flush(),false);
 }
});
test('AUTO informado sem retomada autorizada não reconcilia positivamente',async t=>{
 const x=fixture(t);const m=x.transport.state();m.policy='ENABLED';m.mode='AUTO';x.c.receive(m);
 assert.equal(x.c.snapshot().phase,'STATE_INCONSISTENT');assert.equal(x.c.snapshot().reconciliation,'UNAUTHORIZED_ENABLE');
 const q=await x.c.request('schedule',x.master,{...manual,occurrence:'blocked'});assert.equal(q.status,'REFUSED');
});
test('revisão superior não é adotada como liberação; MASTER pode criar barreira posterior',async t=>{
 const x=fixture(t),m=x.transport.state();m.revision=50;m.policy='ENABLED';m.mode='AUTO';assert.equal(x.c.receive(m),false);
 assert.equal(x.c.snapshot().reconciliation,'REVISION_MISMATCH');const q=await x.c.request('suspend',x.master);assert.equal(q.revision,51);
 await x.c.flush();assert.equal(x.c.snapshot().confirmed,'SUSPENDED');
});
test('duplicação e mensagens antigas não renovam evidência nem refazem comando',async t=>{
 const x=fixture(t);await x.suspend();const m=x.transport.state();assert.equal(x.c.receive(m),true);x.advance(4999);assert.equal(x.c.receive(m),false);
 const old={...m,sequence:m.sequence+1,revision:0};assert.equal(x.c.receive(old),false);x.advance(1);assert.equal(x.c.snapshot().confirmed,'UNKNOWN');
});
test('relógio do backend regressivo impede confirmação atual',t=>{
 const x=fixture(t);x.advance(10);x.c.tick();x.setClock(5);assert.equal(x.c.snapshot().reconciliation,'CLOCK_UNCERTAIN');
});
test('rollback de arquivo em processo ativo e revisão contraditória são rejeitados',async t=>{
 const x=fixture(t),file=path.join(x.directory,'policy.json'),old=fs.readFileSync(file);await x.suspend();fs.writeFileSync(file,old);
 assert.throws(()=>x.c.store.read(),/antiga/);assert.equal(x.c.store.healthy,false);
 const y=fixture(t);await y.suspend();const f=path.join(y.directory,'policy.json'),data=JSON.parse(fs.readFileSync(f)).data;data.revision=0;
 fs.writeFileSync(f,JSON.stringify({data,hash:crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex')}));assert.throws(()=>y.c.store.read(),/inválido|antiga/);
});
test('reprodução legada e correção isolada de boot ao atravessar uint32',()=>{
 const boot=0xfffff000,now=(boot+5000)>>>0;
 const s={floats:[true,true,false,true,false],validFloats:31,soil:10,boxPercent:50,soilValid:true,ultraValid:true,dhtValid:true,floatAt:now,soilAt:now,ultraAt:now,dhtAt:now};
 const old=new PumpControl(boot);old.step(s,now);assert.equal(old.reasons[2],1);
 const c=new IsolatedController(boot);c.connect(1,1,1,now);assert.equal(c.resume(true,1,1,1,1,1,s,now),true);assert.equal(c.tick(s,now).pumps[2],true);
});
test('relógio ambíguo no componente isolado falha fechado; não corrige v1 silenciosamente',()=>{
 const c=new IsolatedController();c.connect(1,1,1,5000);assert.throws(()=>c.tick({},4999),/Ambiguous/);assert.equal(c.snapshot().policy,'UNKNOWN');assert.deepEqual(c.snapshot().pumps,[false,false,false]);
});
test('crash com lock residual impede segundo escritor e preserva histórico',t=>{
 const cp=require('node:child_process'),directory=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-aut2d-orphan-'));
 const script=`const {AutomationPolicyStore}=require('./src/services/automation-policy-store');const s=new AutomationPolicyStore({directory:process.argv[1]});s.save(s.read());process.exit(0);`;
 cp.execFileSync(process.execPath,['-e',script,directory]);assert.throws(()=>new AutomationPolicyStore({directory}),/EEXIST/);
 assert.equal(fs.existsSync(path.join(directory,'policy.json')),true);assert.equal(fs.existsSync(path.join(directory,'writer.lock')),true);
});
test('temporizadores e conexão v1 operacionais permanecem inalterados',()=>{
 const files=['server.js','src/device-link.js','src/services/device-service.js','src/services/scheduler.js','firmware/sda/sda.ino'];
 for(const file of files)assert.doesNotMatch(fs.readFileSync(file,'utf8'),/automation-coordinator|automation-policy-store|aut2-transport|Aut2Control/);
 assert.equal(require('../src/protocol').VERSION,1);
});
