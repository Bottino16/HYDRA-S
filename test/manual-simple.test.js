'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {SimulatedBoard}=require('../src/simulated-board'),{limits}=require('../src/pump-control'),{encode,decode}=require('../src/protocol');
test('MANUAL virtual livre: ignora maximas, fonte, solo, sensores e prazo; seis comandos confirmados',()=>{
 let now=0,seq=0;const frames=[],b=new SimulatedBoard(line=>frames.push(decode(line).data),{clock:()=>now,automatic:false});b.physicsPaused=true;b.soil=10;b.well=50;b.box=60;now=6000;
 const command=data=>{b.write(encode(++seq,data));return frames.at(-1);};
 for(const id of [1,2,3])assert.equal(command({cmd:'pump',id,on:true}).pumps[id-1],true);
 assert.deepEqual(b.control.pumps,[true,true,true]);assert.equal(b.control.alerts&128,0);
 assert.equal(command({cmd:'pump',id:2,on:false}).pumps[1],false);assert.equal(command({cmd:'pump',id:2,on:true}).pumps[1],true);
 b.well=95;b.box=95;b.river=0;b.soil=100;b.faults={dht:true,soil:true,ultra:true,validFloats:0};
 now+=600000;b.tick();assert.deepEqual(b.control.pumps,[true,true,true]);
 for(const id of [1,2,3])assert.equal(command({cmd:'pump',id,on:false}).pumps[id-1],false);
 assert.deepEqual(b.control.pumps,[false,false,false]);assert.equal(b.control.mode,'MANUAL');b.close();
});
test('simulacao AUTO conserva limites; MANUAL estrito recusa fila e nao parte depois',()=>{
 let now=0,seq=0;const frames=[],b=new SimulatedBoard(line=>frames.push(decode(line).data),{clock:()=>now,automatic:false,manualFlexible:false});b.physicsPaused=true;b.soil=10;b.well=50;b.box=60;now=6000;
 const command=data=>{b.write(encode(++seq,data));return frames.at(-1);};
 assert.equal(command({cmd:'pump',id:1,on:true}).ok,true);assert.equal(command({cmd:'pump',id:2,on:true}).ok,false);assert.equal(b.control.requested[1],false);
 command({cmd:'pump',id:1,on:false});now+=31000;b.control.heartbeat(now);b.tick();assert.equal(b.control.pumps[1],false);b.close();
});
test('HTTP: seis comandos retornam 200 com destino cheio, fonte seca e sensores invalidos no MANUAL virtual',async t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),request=require('supertest');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-free-')),password=crypto.randomBytes(20).toString('hex')+'Q!';
 Object.assign(process.env,{SIMULATE:'true',HYDRA_DIAGNOSTIC:'false',HYDRA_NGROK:'false',DB_MODE:'memory',HOST:'127.0.0.1',COOKIE_SECURE:'false',ADMIN_USER:'free_manual',ADMIN_PASSWORD:password,SESSION_SECRET:crypto.randomBytes(32).toString('hex'),RESERVOIR_MONITOR_MODE:'off'});
 const cfg={...require('../src/config').config(),settingsFile:path.join(dir,'settings.json'),scheduleJournalDir:path.join(dir,'journal')};let now=0,board;
 const app=await require('../server').createApplication({config:cfg,deviceOptions:{transportFactory:receive=>(board=new SimulatedBoard(receive,{clock:()=>now,automatic:false}))}});
 t.after(async()=>{await app.close();fs.rmSync(dir,{recursive:true,force:true});});
 const agent=request.agent(app.app),csrf0=(await agent.get('/api/auth/csrf')).body.csrfToken;
 const login=await agent.post('/api/login').set('X-CSRF-Token',csrf0).send({user:'free_manual',pass:password});assert.equal(login.status,200);const csrf=login.body.csrfToken;
 const post=(url,body)=>agent.post(url).set('X-CSRF-Token',csrf).send(body);
 board.river=0;board.well=100;board.box=100;board.soil=100;board.faults={dht:true,soil:true,ultra:true,validFloats:0};now=6000;board.tick();board.telemetry();
 for(const id of [1,2,3]){const r=await post('/api/bombas/'+id,{on:true});assert.equal(r.status,200,r.body.mensagem);assert.equal(r.body.ack.pumps[id-1],true);}
 now+=600000;board.tick();board.telemetry();assert.deepEqual(app.device.snapshot().pumps,[true,true,true]);
 for(const id of [1,2,3]){const r=await post('/api/bombas/'+id,{on:false});assert.equal(r.status,200,r.body.mensagem);assert.equal(r.body.ack.pumps[id-1],false);}
 assert.equal(app.device.snapshot().modo,'MANUAL');assert.equal(app.device.snapshot().manualSimulationFree,true);
 await post('/api/bombas/1',{on:true});const stop=await post('/api/parada-emergencia',{});assert.equal(stop.status,200);assert.deepEqual(stop.body.ack.pumps,[false,false,false]);
 const auto=await post('/api/modo',{mode:'AUTO'});assert.equal(auto.status,200);board.tick();board.telemetry();assert.deepEqual(app.device.snapshot().pumps,[false,false,false]);assert.equal(app.device.snapshot().manualSimulationFree,false);
});
