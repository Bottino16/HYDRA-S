'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{EventEmitter}=require('node:events');
const request=require('supertest'),{JSDOM}=require('jsdom');
const {BUILD,PIN_MAP,validateProfile}=require('../src/services/operational-hardware');
const {ReservoirMonitoring}=require('../src/services/reservoir-monitoring'),{emptyCalibration}=require('../src/monitoring/reservoir-model');
const {encode,decode}=require('../src/protocol');
const approved=()=>({schema:1,approved:true,board:'UNO_ATMEGA328P',build:BUILD,pinsReviewed:true,electricalReviewed:true,sensorsReviewed:true,pumpOutputs:[false,true,true],pinMap:structuredClone(PIN_MAP),reservoirConfigSha256:null});
test('perfil físico permanece bloqueado; aprovação, mapa e portas explícitas são exigidos',()=>{
 const example=require('../docs/operational-hardware.example.json');assert.throws(()=>validateProfile(example));for(const extra of [{approved:false},{sensorsReviewed:false},{pumpOutputs:[true,true,true]},{build:'OBSERVADOR'},{pinMap:{}}])assert.throws(()=>validateProfile({...approved(),...extra}));assert.equal(validateProfile(approved()).pumpOutputs[0],false);
});
test('distância operacional é validada no v1; ausência e calibração não viram nível inventado',()=>{
 const monitor=new ReservoirMonitoring(),state={simulate:false,connected:true,firmwareManualCompativel:true,receivedAt:Date.now(),caixa:90,caixa_mm:130};
 let dto=monitor.snapshot(state);assert.equal(dto.reservoirs.caixa.percent,null);assert.equal(dto.reservoirs.caixa.distanceMm,130);assert.equal(dto.reservoirs.poco.percent,null);
 for(const distance of [-1,0,19,4001,'130'])assert.throws(()=>decode(encode(1,{type:'state',solo:10,temperatura:29,umidade_ar:60,caixa:50,caixa_mm:distance,boias:[true,true,false,true,false],pumps:[false,false,false],modo:'MANUAL',alertas:0})));
 dto=monitor.snapshot({...state,receivedAt:Date.now()-6000});assert.equal(dto.reservoirs.caixa.distanceMm,null);
});
test('núcleo C++ duas saídas: B01 inibida, B02/B03 manuais e heartbeat conservador',()=>{
 const r=require('../scripts/check-firmware').execute({source:'firmware/tests/two_physical_tests.cpp',vectorsExpected:0,tag:'two-physical'});assert.equal(r.failures,0);
});
test('transporte serial virtual operacional: comandos e sensores simultâneos, B01 sem saída e DTO no painel',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-physical-path-'));let now=0,board,port;const writes=[];const profile=approved();
 const monitor=new ReservoirMonitoring({file:path.join(dir,'reservoirs.json')});const c={...emptyCalibration(),sensorId:'BOX_FIXTURE',model:'HC-SR04-TEST',emptyMm:180,fullMm:80,minMm:20,maxMm:4000,usefulHeightMm:100,capacityL:6,geometry:'constant',orientation:'above_down'};
 monitor.save({...monitor.get(),reservoirs:{poco:emptyCalibration(),caixa:c}});profile.reservoirConfigSha256=crypto.createHash('sha256').update(JSON.stringify(monitor.get())).digest('hex');
 class Port extends EventEmitter{constructor(opts){super();this.options=opts;this.isOpen=false;port=this;}open(cb){this.isOpen=true;cb();queueMicrotask(()=>{board=new (require('../src/simulated-board').SimulatedBoard)(line=>{const f=decode(line),d=f.data;if(d.type==='boot')d.profile=BUILD;if(d.type==='state'){delete d.rio;delete d.poco;d.caixa_mm=d.caixa===null?null:130;}this.emit('data',Buffer.from(encode(f.seq,d)));},{clock:()=>now,automatic:false});});}write(line,cb){writes.push(decode(line,{command:true}).data);board.write(line);cb();}close(){this.isOpen=false;this.emit('close');}}
 Object.assign(process.env,{DB_MODE:'memory',SIMULATE:'true',ADMIN_USER:'physical_path_test',ADMIN_PASSWORD:crypto.randomBytes(20).toString('hex')+'Q!',SESSION_SECRET:crypto.randomBytes(32).toString('hex'),WEATHER_OFFLINE:'true'});
 const cfg={...require('../src/config').config(),simulate:false,serialPath:'COM777',reservoirMonitorMode:'off',settingsFile:path.join(dir,'settings.json'),reservoirSettingsFile:path.join(dir,'reservoirs.json'),scheduleJournalDir:path.join(dir,'journal')};
 const app=await require('../server').createApplication({config:cfg,deviceOptions:{hardwareProfile:profile,transportFactory:(receive,reset)=>new (require('../src/serial-transport').SerialTransport)(receive,reset,{Port,path:'COM777',reconnectMs:100000})}});
 t.after(async()=>{board?.close();await app.close();fs.rmSync(dir,{recursive:true,force:true});});await new Promise(r=>setImmediate(r));assert.equal(port.options.lock,true);assert.equal(app.device.snapshot().simulate,false);assert.equal(app.observer.transport.port,null);
 now=6000;board.control.heartbeat(now);board.tick();board.telemetry();await app.device.drain();
 const agent=request.agent(app.app),csrf0=(await agent.get('/api/auth/csrf')).body.csrfToken,signed=await agent.post('/api/login').set('X-CSRF-Token',csrf0).send({user:process.env.ADMIN_USER,pass:process.env.ADMIN_PASSWORD}),csrf=signed.body.csrfToken;
 const post=(url,body)=>agent.post(url).set('X-CSRF-Token',csrf).send(body);
 assert.equal((await post('/api/modo',{mode:'MANUAL'})).status,200);
 assert.equal((await post('/api/bombas/1',{on:true,ms:1000})).status,409);assert.ok(!writes.some(x=>x.cmd==='pump'&&x.id===1));
 for(const id of [2,3]){now+=3000;board.control.heartbeat(now);board.soil=10;board.box=60;board.tick();board.telemetry();const on=await post('/api/bombas/'+id,{on:true,ms:1000});assert.equal(on.status,200,on.body.mensagem);assert.equal(on.body.ack.pumps[id-1],true);assert.equal((await post('/api/bombas/'+id,{on:false})).status,200);}
 board.telemetry();let dto=(await agent.get('/api/reservatorios')).body;assert.equal(dto.reservoirs.caixa.percent,50);assert.equal(dto.reservoirs.caixa.litres,3);assert.equal(dto.reservoirs.caixa.source,'HARDWARE');assert.equal(dto.reservoirs.poco.percent,null);assert.equal(dto.river.percent,50);
 let current=(await agent.get('/api/estado')).body;assert.equal(current.caixa,50);assert.equal(current.poco,null);assert.equal(current.pumpSources[0],'ILLUSTRATIVE_SIMULATION');assert.equal(current.modo,'MANUAL');
 const dom=new JSDOM('<main><section id="overview-section"></section><section id="settings-section"><div class="settings-grid"></div></section></main>',{url:'http://localhost:3000',runScripts:'outside-only'});t.after(()=>dom.window.close());const w=dom.window;w.structuredClone=structuredClone;w.matchMedia=()=>({matches:true,addEventListener(){}});w.sdaReady=Promise.resolve({usuario:{id:7,nivel:'cliente'},simulate:false});w.sdaSocket={on(){}};w.sdaRequest=async url=>({ok:true,json:async()=>url==='/api/estado'?current:dto});for(const f of ['digital-twin.js','reservoir-monitoring.js','maquete.js'])w.eval(fs.readFileSync('public/'+f,'utf8'));await new Promise(r=>setTimeout(r,70));assert.equal(w.document.querySelector('#circuit-level-2').textContent,'50%');assert.equal(w.document.querySelector('#circuit-level-1').textContent,'Sem dados');const unit=w.document.querySelector('[aria-label="Unidade de Caixa d’água"]');unit.value='litres';unit.dispatchEvent(new w.Event('change'));assert.equal(w.document.querySelector('#circuit-level-2').textContent,'3 L');assert.match(w.document.querySelector('[data-monitor-id=caixa]').textContent,/SENSOR FÍSICO/);assert.match(w.document.querySelector('#pump-card-1 .pump-feedback').textContent,/SIMULADA/);
 const config=(await agent.get('/api/reservatorios/configuracao')).body;assert.equal((await agent.put('/api/reservatorios/configuracao').set('X-CSRF-Token',csrf).send(config)).status,200);assert.equal((await agent.get('/api/estado')).body.caixa,null);
 port.emit('close');assert.equal(app.device.snapshot().connected,false);assert.deepEqual(app.device.snapshot().pumps,[null,null,null]);assert.equal(app.device.snapshot().simulate,false);assert.equal((await post('/api/bombas/2',{on:true,ms:1000})).status,503);
});
