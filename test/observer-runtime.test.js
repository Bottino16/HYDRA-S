'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {EventEmitter}=require('node:events'),request=require('supertest'),{JSDOM}=require('jsdom');
const {ObserverRuntime,reviewProfile}=require('../src/monitoring/observer-runtime');
const {ObserverSerial,portName}=require('../src/monitoring/observer-serial');
const {encodeAnnouncement,announcement}=require('../src/monitoring/observer-identity');
const {encodeFixture,ReservoirObserver}=require('../src/monitoring/reservoir-observer');
const {ReservoirMonitoring}=require('../src/services/reservoir-monitoring');
const {emptyCalibration}=require('../src/monitoring/reservoir-model');
const calibration=(id,capacityL)=>({...emptyCalibration(),sensorId:id,model:'HC-SR04-TEST',emptyMm:500,fullMm:100,minMm:20,maxMm:4000,orientation:'above_down',capacityL,usefulHeightMm:400,geometry:'constant'});
function fixture(t,{calibrated=true}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-observer-runtime-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 let now=0,port=null,opened=0,seq=0,start=0,boot=1,ch=0,base=0;
 class VirtualPort extends EventEmitter {constructor(options){super();this.options=options;this.isOpen=false;port=this;}open(cb){opened++;this.isOpen=true;cb();}close(cb){this.isOpen=false;this.emit('close');cb?.();}write(){throw Error('PROHIBITED_OUTPUT');}set(){throw Error('PROHIBITED_CONTROL_LINES');}}
 const profile={schema:1,approved:true,source:'TEST',build:'MON-HW-7',deviceId:'MON_TEST',sensorIds:['P_TEST','C_TEST'],pins:{pocoTrig:17,pocoEcho:18,caixaTrig:16,caixaEcho:15},sensorVariantVerified:true,pinMapApproved:true,powerLoadsIsolated:true,eepromLayoutApproved:true,maxTransportDelayMs:0,maxClockDriftPpm:0};
 const monitor=new ReservoirMonitoring();if(calibrated)monitor.save({...monitor.get(),reservoirs:{poco:calibration('P_TEST',25),caixa:calibration('C_TEST',6)}});
 const runtime=new ObserverRuntime({monitor,leaseDirectory:path.join(dir,'leases'),clock:()=>now,wallClock:()=>1800000000000+now,virtual:{Port:VirtualPort,profile}});t.after(()=>runtime.disconnect());
 const hello=(newBoot=boot)=>{boot=newBoot;start=0;seq=0;ch=0;base=now;const m={namespace:'HYDRA_MON_INFO',version:2,type:'boot',source:'TEST',build:'MON-HW-7',deviceId:'MON_TEST',boot,session:'T'+boot.toString(16).padStart(8,'0'),sensors:['P_TEST','C_TEST'],rawUnit:'us',distanceUnit:'mm',emittedUs:0};const line=encodeAnnouncement(m);port.emit('data',line.slice(0,40));port.emit('data',line.slice(40));return line;};
 function sample(extra={}){const m={namespace:'HYDRA_MON_TEST',version:2,source:'TEST',deviceId:'MON_TEST',session:'T'+boot.toString(16).padStart(8,'0'),boot,sequence:seq++,sensorId:ch?'C_TEST':'P_TEST',channel:ch,startedUs:start,pulseUs:ch?2000:1000,riseDelayUs:100,...extra};now=base+Math.ceil((m.startedUs+(m.pulseUs===null?30000:m.pulseUs+m.riseDelayUs))/1000);const line=encodeFixture(m);port.emit('data',Buffer.from(line));start=m.startedUs+(m.pulseUs===null?30000:m.pulseUs+m.riseDelayUs)+70000;ch=1-ch;return line;}
 const snapshot=()=>runtime.snapshot(monitor.snapshot({simulate:true,connected:true,receivedAt:Date.now(),poco:99,caixa:99}));
 return {runtime,monitor,profile,VirtualPort,dir,hello,sample,snapshot,get opened(){return opened;},get port(){return port;},get now(){return now;},set now(n){now=n;},async connect(){return runtime.connect({port:'COM987',confirmUsbReset:true});},stable(){for(let i=0;i<6;i++)sample();}};
}
test('runtime inerte, conexão explícita e transporte virtual exclusivo sem bytes de saída',async t=>{
 const f=fixture(t);assert.equal(f.opened,0);assert.equal(f.snapshot().reservoirs.poco.percent,null);await assert.rejects(f.runtime.connect({port:'COM987'}),/Confirme/);assert.equal(f.opened,0);
 await f.connect();assert.equal(f.opened,1);assert.deepEqual(f.port.options,{path:'COM987',baudRate:115200,autoOpen:false,lock:true});assert.equal(f.runtime.status().connection,'WAIT_IDENTITY');
 const other=new ObserverSerial({directory:path.join(f.dir,'leases2'),Port:f.VirtualPort,virtual:true});await assert.rejects(other.open('COM987',()=>{}),/reservada/);assert.equal(f.opened,1);
 f.hello();f.stable();const dto=f.snapshot();assert.equal(dto.mode,'TEST');assert.equal(dto.reservoirs.poco.source,'TEST');assert.equal(dto.reservoirs.poco.physical,false);assert.equal(dto.reservoirs.poco.percent,82.5);assert.equal(dto.reservoirs.poco.litres,20.625);assert.equal(dto.reservoirs.caixa.percent,40);assert.ok(Math.abs(dto.reservoirs.caixa.litres-2.4)<1e-10);assert.equal(dto.reservoirs.poco.reference.capacityL,25);assert.equal(dto.reservoirs.caixa.reference.capacityL,6);
 assert.equal(dto.river.percent,50);assert.equal(dto.river.source,'ILLUSTRATIVE_SIMULATION');assert.equal(typeof f.runtime.transport.write,'undefined');
 await f.runtime.disconnect();assert.equal(f.snapshot().reservoirs.poco.percent,null);assert.equal(fs.readdirSync(path.join(f.dir,'leases')).length,0);
});
test('perfil físico pendente impede criar porta; configuração default não abre COM',async t=>{
 const f=fixture(t),pending=require('../docs/observer-hardware.example.json');assert.throws(()=>reviewProfile(pending),/pendente/);
 for(const extra of [{approved:false},{pins:{a:2,b:3,c:4,d:5}},{maxTransportDelayMs:null},{maxClockDriftPpm:null},{powerLoadsIsolated:false}])assert.throws(()=>reviewProfile({...f.profile,...extra},{virtual:true}));
 const runtime=new ObserverRuntime({monitor:f.monitor,mode:'hardware',profileFile:path.join(f.dir,'missing.json'),leaseDirectory:path.join(f.dir,'leases')});await assert.rejects(runtime.connect({port:'COM987',confirmUsbReset:true}),/bloqueado/);assert.equal(runtime.transport.port,null);assert.equal(f.opened,0);
 const off=new ObserverRuntime({monitor:f.monitor,leaseDirectory:f.dir});await assert.rejects(off.connect({port:'COM987',confirmUsbReset:true}),/não habilitado/);
 for(const port of ['auto','COM01','COM0','\\\\.\\COM1','/dev/ttyUSB0','COM1;echo'])assert.throws(()=>portName(port));assert.equal(portName('com3'),'COM3');
});
test('anúncio íntegro e identidade esperada; origem de teste não se promove a física',async t=>{
 const f=fixture(t);await f.connect();const line=f.hello();const m=JSON.parse(line);assert.equal(announcement(line,f.profile).boot,1);
 for(const extra of [{source:'HARDWARE'},{version:1},{sensors:['C_TEST','P_TEST']},{deviceId:'outro'},{rawUnit:'mm'}])assert.throws(()=>announcement(encodeAnnouncement({...m,...extra}),f.profile));
 assert.throws(()=>announcement(line.replace('MON_TEST','BAD_TEST'),f.profile));f.stable();assert.equal(f.snapshot().reservoirs.poco.valid,true);
 f.port.emit('data',line);assert.equal(f.snapshot().reservoirs.poco.valid,false);assert.equal(f.runtime.status().connection,'FAULT');
});
test('perda, reinício, replay, reconexão e mensagens incompatíveis não restauram leitura antiga',async t=>{
 const f=fixture(t);await f.connect();f.hello();f.stable();const old=f.sample();f.port.emit('data',old);assert.equal(f.runtime.status().lastIssue,'INVALID_OR_REPLAY');
 f.now+=1100;assert.equal(f.snapshot().reservoirs.poco.valid,false);assert.equal(f.runtime.status().connection,'COMMUNICATION_LOST');await f.runtime.disconnect();await f.connect();assert.equal(f.snapshot().reservoirs.poco.percent,null);
 f.hello(2);f.port.emit('data',old);assert.equal(f.runtime.status().lastIssue,'IDENTITY_OR_SESSION');f.stable();assert.equal(f.snapshot().reservoirs.poco.valid,true);
 f.port.emit('error',Error('virtual'));assert.equal(f.snapshot().reservoirs.poco.percent,null);assert.equal(f.runtime.status().connection,'FAULT');assert.equal(f.opened,2);
});
test('timeout independente, ausência de calibração e alteração de configuração ficam indisponíveis',async t=>{
 const f=fixture(t,{calibrated:false});await f.connect();f.hello();f.stable();let s=f.snapshot();assert.equal(s.reservoirs.poco.percent,null);assert.equal(s.reservoirs.poco.distanceMm,170);assert.equal(s.reservoirs.poco.calibration,'MISSING');
 f.sample({pulseUs:null,riseDelayUs:null});s=f.snapshot();assert.equal(s.reservoirs.poco.reason,'TIMEOUT');assert.equal(s.reservoirs.caixa.distanceMm,340);
 f.monitor.save(f.monitor.get());s=f.snapshot();assert.equal(s.reservoirs.poco.percent,null);assert.equal(f.runtime.status().lastIssue,'CALIBRATION_CHANGED');
});
test('receptor HARDWARE requer namespace próprio e ainda não certifica validade física',()=>{
 let now=0;const r=new ReservoirObserver({deviceId:'MON_TEST',sensorIds:['P_TEST','C_TEST'],source:'HARDWARE',config:{poco:calibration('P_TEST',25),caixa:calibration('C_TEST',6)},clock:()=>now});r.connect({session:'T00000001',boot:1});now=2;
 const m={namespace:'HYDRA_MON_HW',version:2,source:'HARDWARE',deviceId:'MON_TEST',session:'T00000001',boot:1,sequence:0,sensorId:'P_TEST',channel:0,startedUs:0,pulseUs:1000,riseDelayUs:100};assert.equal(r.receive(encodeFixture(m)).accepted,true);assert.equal(r.snapshot().reservoirs.poco.physical,false);assert.equal(r.receive(encodeFixture({...m,source:'TEST',namespace:'HYDRA_MON_TEST',sequence:1})).accepted,false);
});
test('arquivo v1 preservado e checksums da cópia identificada correspondem à fonte',()=>{
 const root='firmware/archive/v1-source-2026-12-07',m=JSON.parse(fs.readFileSync(root+'/MANIFEST.json','utf8').replace(/^\uFEFF/,''));for(const e of m.files){const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');assert.equal(hash(root+'/'+e.file),e.sha256);if(!['Config.h','Control.h','sda.ino'].includes(e.file))assert.equal(hash('firmware/sda/'+e.file),e.sha256);}assert.equal(require('../src/protocol').VERSION,1);
});
test('fechamento durante abertura mantém lease até concluir o driver, sem abrir segundo proprietário',async t=>{
 const f=fixture(t);let complete,instance;
 class DelayedPort extends EventEmitter{constructor(){super();instance=this;this.isOpen=false;}open(cb){complete=()=>{this.isOpen=true;cb();};}close(cb){this.isOpen=false;this.emit('close');cb();}}
 const transport=new ObserverSerial({directory:path.join(f.dir,'delay'),Port:DelayedPort,virtual:true});
 const opening=transport.open('COM986',()=>{});await new Promise(r=>setImmediate(r));const closing=transport.close();
 assert.equal(fs.existsSync(path.join(f.dir,'delay','COM986.lock')),true);
 const other=new ObserverSerial({directory:path.join(f.dir,'other'),Port:DelayedPort,virtual:true});await assert.rejects(other.open('COM986',()=>{}),/reservada/);
 complete();const results=await Promise.allSettled([opening,closing]);assert.equal(results[0].status,'rejected');assert.equal(results[1].status,'fulfilled');assert.equal(instance.isOpen,false);assert.equal(fs.existsSync(path.join(f.dir,'delay','COM986.lock')),false);
});
test('zero válido não vira ausente e revogação do perfil invalida a observação',async t=>{
 const f=fixture(t);await f.connect();f.hello();for(let i=0;i<6;i++)f.sample({pulseUs:2941});assert.equal(f.snapshot().reservoirs.poco.percent,0);assert.equal(f.snapshot().reservoirs.poco.litres,0);
 f.profile.approved=false;assert.equal(f.snapshot().reservoirs.poco.percent,null);assert.equal(f.runtime.status().lastIssue,'PROFILE_CHANGED');
});
test('configuração rejeita modo desconhecido antes da criação do backend',()=>{
 const secret=process.env.SESSION_SECRET,mode=process.env.RESERVOIR_MONITOR_MODE;
 try{process.env.SESSION_SECRET=crypto.randomBytes(32).toString('hex');process.env.RESERVOIR_MONITOR_MODE='auto';assert.throws(()=>require('../src/config').config(),/RESERVOIR_MONITOR_MODE/);}
 finally{if(secret===undefined)delete process.env.SESSION_SECRET;else process.env.SESSION_SECRET=secret;if(mode===undefined)delete process.env.RESERVOIR_MONITOR_MODE;else process.env.RESERVOIR_MONITOR_MODE=mode;}
});
test('serial virtual → sessão/CSRF/backend → Water Experience; CLIENTE só consulta conexão',async t=>{
 const f=fixture(t);Object.assign(process.env,{DB_MODE:'memory',SIMULATE:'true',ADMIN_USER:'observer_master',ADMIN_PASSWORD:crypto.randomBytes(20).toString('hex')+'Q!',SESSION_SECRET:crypto.randomBytes(32).toString('hex'),WEATHER_OFFLINE:'true'});
 const cfg={...require('../src/config').config(),reservoirMonitorMode:'off',settingsFile:path.join(f.dir,'flows.json'),scheduleJournalDir:path.join(f.dir,'occurrences')};
 const app=await require('../server').createApplication({config:cfg,observerOptions:{virtual:{Port:f.VirtualPort,profile:f.profile},clock:()=>f.now,wallClock:()=>Date.now()}});t.after(()=>app.close());
 const master=request.agent(app.app),client=request.agent(app.app),login=async(a,user,pass)=>{const token=(await a.get('/api/auth/csrf')).body.csrfToken;return a.post('/api/login').set('X-CSRF-Token',token).send({user,pass});};
 assert.equal((await request(app.app).get('/api/reservatorios')).status,401);const signed=await login(master,process.env.ADMIN_USER,process.env.ADMIN_PASSWORD),csrf=signed.body.csrfToken;
 assert.equal((await master.post('/api/reservatorios/conexao').send({action:'connect',port:'COM987',confirmUsbReset:true})).status,403);
 const c=(await master.get('/api/reservatorios/configuracao')).body;c.reservoirs={poco:calibration('P_TEST',25),caixa:calibration('C_TEST',6)};assert.equal((await master.put('/api/reservatorios/configuracao').set('X-CSRF-Token',csrf).send(c)).status,200);
 const pass=crypto.randomBytes(20).toString('hex')+'Q!';assert.equal((await master.post('/api/usuarios').set('X-CSRF-Token',csrf).send({usuario:'observer_client',nome:'Teste',senha:pass,nivel:'cliente',ativo:true,plano:'basico'})).status,201);
 const cl=await login(client,'observer_client',pass);assert.equal((await client.post('/api/reservatorios/conexao').set('X-CSRF-Token',cl.body.csrfToken).send({action:'connect',port:'COM987',confirmUsbReset:true})).status,403);
 assert.equal((await client.post('/api/bombas/3').set('X-CSRF-Token',cl.body.csrfToken).send({on:true,ms:1000})).status,403);
 assert.equal((await master.post('/api/reservatorios/conexao').set('X-CSRF-Token',csrf).send({action:'connect',port:'COM987',confirmUsbReset:true})).status,200);f.hello();f.stable();
 const result=await client.get('/api/reservatorios');assert.equal(result.status,200);assert.equal(result.headers['cache-control'],'no-store');assert.equal(result.body.reservoirs.poco.source,'TEST');assert.equal(result.body.reservoirs.poco.valid,true,JSON.stringify(result.body));
 const dom=new JSDOM('<main><section id="overview-section"></section><section id="settings-section"><div class="settings-grid"></div></section></main>',{url:'http://localhost:3000',runScripts:'outside-only'});t.after(()=>dom.window.close());const w=dom.window;w.structuredClone=structuredClone;w.matchMedia=()=>({matches:true,addEventListener(){}});w.confirm=()=>true;
 const state={connected:false,simulate:true,receivedAt:Date.now(),modo:'MANUAL',rio:null,poco:null,caixa:null,solo:null,pumps:[false,false,false],boias:[false,true,false,true,false],alertas:0};
 const responses=[];w.sdaReady=Promise.resolve({usuario:{id:42,nivel:'cliente'},simulate:true});w.sdaSocket={on(){}};w.sdaRequest=async url=>{if(url==='/api/estado')return{ok:true,json:async()=>state};const r=await client.get(url);responses.push({url,status:r.status,body:r.body});return{ok:r.status===200,json:async()=>r.body};};
 for(const file of ['settings-view.js','digital-twin.js','reservoir-monitoring.js'])w.eval(fs.readFileSync('public/'+file,'utf8'));let controller;const original=w.HydraReservoirUI.attach;w.HydraReservoirUI.attach=args=>(controller=original(args));w.eval(fs.readFileSync('public/maquete.js','utf8'));for(let i=0;i<40&&!responses.length;i++)await new Promise(r=>setTimeout(r,25));assert.ok(responses.length,'HTTP do monitoramento não terminou');assert.equal(responses[0].status,200,JSON.stringify(responses));
 const d=w.document;assert.equal(d.querySelector('#circuit-level-0').textContent,'50%');assert.equal(d.querySelector('#circuit-level-1').textContent,'82,5%',d.querySelector('[data-monitor-id=poco]').textContent);assert.match(d.querySelector('[data-monitor-id=poco]').textContent,/TESTE.*170 mm/);
 const unit=d.querySelector('[aria-label="Unidade de Poço"]');unit.value='litres';unit.dispatchEvent(new w.Event('change'));assert.equal(d.querySelector('#circuit-level-1').textContent,'20,63 L');assert.equal(d.querySelector('#circuit-level-2').textContent,'40%');assert.equal(d.querySelectorAll('.pump-start').length,3);assert.equal(d.querySelectorAll('.float-pill').length,5);assert.equal(d.querySelector('.reservoir-serial').hidden,true);
 await master.post('/api/reservatorios/conexao').set('X-CSRF-Token',csrf).send({action:'disconnect'});controller.update();await new Promise(r=>setTimeout(r,70));assert.equal(d.querySelector('#circuit-level-1').textContent,'Sem dados');assert.equal(d.querySelector('#circuit-level-0').textContent,'50%');
 assert.equal((await master.post('/api/reservatorios/telemetria').set('X-CSRF-Token',csrf).send({source:'HARDWARE'})).status,404);
});
