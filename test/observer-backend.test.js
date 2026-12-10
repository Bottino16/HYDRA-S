'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const express=require('express'),request=require('supertest'),{JSDOM}=require('jsdom');
const {ObserverBackend}=require('../src/monitoring/observer-backend');
const {observerPreviewRoutes}=require('../src/routes/observer-preview-routes');
const {encodeFixture}=require('../src/monitoring/reservoir-observer');
const {emptyCalibration}=require('../src/monitoring/reservoir-model');
const calibration=id=>({...emptyCalibration(),sensorId:id,model:'HC-SR04-TEST',orientation:'above_down',minMm:20,maxMm:4000,fullMm:100,emptyMm:500,usefulHeightMm:400,capacityL:20,geometry:'constant'});
function fixture(config={poco:calibration('P_TEST'),caixa:calibration('C_TEST')}){
 let now=0,anchor=0,at=0,seq=0,ch=0,boot=1,session=1,listener=null,subscriptions=0;
 const backend=new ObserverBackend({deviceId:'MON_TEST',sensorIds:['P_TEST','C_TEST'],config,clock:()=>now});
 const input={kind:'VIRTUAL_RX_ONLY',subscribe(fn){subscriptions++;listener=fn;return ()=>{listener=null;};}};
 const event=m=>listener?.(m);
 const connect=(newBoot=boot)=>{boot=newBoot;anchor=now;at=0;seq=0;ch=0;event({type:'connect',anchor:{session:'SESSION_'+session++,boot,controllerUs:0}});};
 function send(extra={}){const m={namespace:'HYDRA_MON_TEST',version:2,source:'TEST',deviceId:'MON_TEST',session:'SESSION_'+(session-1),boot,sequence:seq++,channel:ch,sensorId:ch?'C_TEST':'P_TEST',startedUs:at,pulseUs:ch?2000:1000,riseDelayUs:ch?400:250,...extra};
  const end=m.startedUs+(m.pulseUs===null?30000:m.riseDelayUs+m.pulseUs);now=anchor+Math.ceil(end/1000);const line=encodeFixture(m);
  for(const part of [line.slice(0,35),line.slice(35,100),line.slice(100)])event({type:'data',text:part});
  at=end+70000;ch=1-ch;return {line,result:backend.lastResult};
 }
 return {backend,input,event,connect,send,get subscriptions(){return subscriptions;},get now(){return now;},set now(n){now=n;},stable(){for(let i=0;i<6;i++)assert.equal(send().result[0].accepted,true);}};
}

test('backend não conecta sozinho; só aceita entrada virtual sem open/write',()=>{
 const f=fixture();assert.equal(f.subscriptions,0);assert.equal(f.backend.snapshot().connection,'DISCONNECTED');
 for(const input of [{kind:'SERIAL',subscribe(){}},{...f.input,write(){}},{...f.input,open(){}}])assert.throws(()=>f.backend.attachVirtual(input),/VIRTUAL_RX_ONLY/);
 f.backend.attachVirtual(f.input);assert.equal(f.subscriptions,1);assert.throws(()=>f.backend.attachVirtual(f.input),/ALREADY/);f.backend.detach();assert.equal(f.backend.snapshot().reservoirs.poco.percent,null);
});
test('versão observadora 2 usa atraso real de subida, dois canais e cálculo existente',()=>{
 const f=fixture();f.backend.attachVirtual(f.input);f.connect();f.stable();const s=f.backend.snapshot();
 assert.equal(s.reservoirs.poco.distanceMm,170);assert.equal(s.reservoirs.caixa.distanceMm,340);assert.equal(s.reservoirs.poco.percent,82.5);assert.equal(s.reservoirs.caixa.litres,8);assert.ok(s.reservoirs.poco.sampleAgeMs>=0);assert.equal(s.mode,'TEST');f.backend.detach();
});
test('perfil observador v2 limita identificadores/contadores e mede tamanho ASCII',()=>{
 for(const extra of [{session:'S'.repeat(17)},{sequence:0x100000000},{boot:0x100000000}]){const f=fixture();f.backend.attachVirtual(f.input);f.connect();assert.equal(f.send(extra).result[0].reason,'V2_PROFILE_LIMIT');f.backend.detach();}
 const m={namespace:'HYDRA_MON_TEST',version:2,source:'TEST',deviceId:'D'.repeat(16),session:'S'.repeat(16),boot:0xffffffff,sequence:0xffffffff,sensorId:'C'.repeat(16),channel:1,startedUs:Number.MAX_SAFE_INTEGER-100000,pulseUs:23529,riseDelayUs:1000};assert.ok(Buffer.byteLength(encodeFixture(m))<=512);
});
test('v2 rejeita temporização inválida e não aceita fonte física por alteração do rótulo',()=>{
 for(const extra of [{riseDelayUs:null},{riseDelayUs:9},{riseDelayUs:30000},{source:'HARDWARE'},{namespace:'HYDRA_MON_HARDWARE'},{pulseUs:null,riseDelayUs:250}]){
  const f=fixture();f.backend.attachVirtual(f.input);f.connect();assert.equal(f.send(extra).result[0].accepted,false);assert.equal(f.backend.snapshot().reservoirs.poco.percent,null);f.backend.detach();
 }
});
test('v2 timeout independente, inválidos e ruído não geram leitura plausível',()=>{
 const f=fixture();f.backend.attachVirtual(f.input);f.connect();for(let i=0;i<6;i++)f.send(i%2?{}:{pulseUs:null,riseDelayUs:null});let s=f.backend.snapshot();assert.equal(s.reservoirs.poco.reason,'TIMEOUT');assert.equal(s.reservoirs.caixa.valid,true);f.backend.detach();
 const g=fixture();g.backend.attachVirtual(g.input);g.connect();g.send({pulseUs:100});assert.equal(g.backend.snapshot().reservoirs.poco.reason,'OUT_OF_RANGE');g.backend.detach();
});
test('snapshot HTTP repetido não altera o processamento de mensagens atrasadas',()=>{
 const f=fixture();f.backend.attachVirtual(f.input);f.connect();f.send();f.now=100;for(let i=0;i<3;i++)f.backend.snapshot();
 const m={namespace:'HYDRA_MON_TEST',version:2,source:'TEST',deviceId:'MON_TEST',session:'SESSION_1',boot:1,sequence:1,channel:1,sensorId:'C_TEST',startedUs:71250,pulseUs:2000,riseDelayUs:400};f.event({type:'data',text:encodeFixture(m)});assert.equal(f.backend.lastResult[0].accepted,true);f.backend.detach();
});
test('vencimento, erro, reconexão e reinício descartam dados antigos e fragmentos',()=>{
 const f=fixture();f.backend.attachVirtual(f.input);f.connect();f.stable();const old=f.send().line;f.now+=1100;assert.equal(f.backend.snapshot().connection,'COMMUNICATION_LOST');assert.equal(f.backend.snapshot().reservoirs.caixa.percent,null);
 f.connect(2);assert.equal(f.backend.snapshot().connection,'RESTARTED');f.event({type:'data',text:old});assert.equal(f.backend.lastResult[0].accepted,false);f.stable();assert.equal(f.backend.snapshot().reservoirs.poco.valid,true);
 f.event({type:'error'});assert.equal(f.backend.snapshot().connection,'TRANSPORT_ERROR');f.backend.detach();
});
test('distância filtrada permanece disponível sem inventar calibração e capacidade',()=>{
 const f=fixture({poco:emptyCalibration(),caixa:{...calibration('C_TEST'),capacityL:null}});f.backend.attachVirtual(f.input);f.connect();f.stable();const s=f.backend.snapshot();assert.equal(s.reservoirs.poco.distanceMm,170);assert.equal(s.reservoirs.poco.percent,null);assert.equal(s.reservoirs.poco.reason,'CALIBRATION_REQUIRED');assert.equal(s.reservoirs.caixa.percent,40);assert.equal(s.reservoirs.caixa.litres,null);f.backend.detach();
});
test('transporte com erro de assinatura falha fechado e eventos após detach são ignorados',()=>{
 const f=fixture();let old;f.backend.attachVirtual({kind:'VIRTUAL_RX_ONLY',subscribe(fn){old=fn;return ()=>{};}});f.backend.detach();old({type:'connect',anchor:{session:'F',boot:1}});assert.equal(f.backend.snapshot().connection,'DISCONNECTED');
 assert.throws(()=>f.backend.attachVirtual({kind:'VIRTUAL_RX_ONLY',subscribe(){throw Error('falha');}}));assert.equal(f.backend.snapshot().reservoirs.poco.percent,null);
});
test('callback da assinatura antiga não altera sessão nova após reconexão',()=>{const f=fixture();let old;f.backend.attachVirtual({kind:'VIRTUAL_RX_ONLY',subscribe(fn){old=fn;return ()=>{};}});f.backend.detach();f.backend.attachVirtual(f.input);f.connect();f.stable();old({type:'disconnect'});assert.equal(f.backend.snapshot().connection,'CONNECTED');f.backend.detach();});

test('rota isolada usa sessão real existente, sem ingestão HTTP, comandos ou montagem ativa',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-mon5-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 Object.assign(process.env,{DB_MODE:'memory',SIMULATE:'true',ADMIN_USER:'mon5_master',ADMIN_PASSWORD:crypto.randomBytes(20).toString('hex')+'Q!',SESSION_SECRET:crypto.randomBytes(32).toString('hex'),WEATHER_OFFLINE:'true'});
 const {config}=require('../src/config'),{createApplication}=require('../server');
 const instance=await createApplication({config:{...config(),settingsFile:path.join(dir,'flows.json'),scheduleJournalDir:path.join(dir,'schedule')}});t.after(()=>instance.close());
 const f=fixture();f.backend.attachVirtual(f.input);f.connect();f.stable();t.after(()=>f.backend.detach());
 // Harness delega a autorização ao /api/me ativo, sem inventar uma nova autenticação.
 const auth=async(req,res,next)=>{const r=await request(instance.app).get('/api/me').set('Cookie',req.headers.cookie||'');if(r.status!==200)return res.sendStatus(r.status);req.user=r.body.usuario;next();};
 const app=express();app.use('/observer',observerPreviewRoutes({backend:f.backend},auth));
 assert.throws(()=>observerPreviewRoutes({backend:f.backend}),/AUTH/);assert.equal((await request(app).get('/observer')).status,401);
 const agent=request.agent(instance.app);const csrf=(await agent.get('/api/auth/csrf')).body.csrfToken;
 const signed=await agent.post('/api/login').set('X-CSRF-Token',csrf).send({user:process.env.ADMIN_USER,pass:process.env.ADMIN_PASSWORD});const cookie=signed.headers['set-cookie'].map(s=>s.split(';')[0]).join('; ');
 const dto=(await request(app).get('/observer').set('Cookie',cookie));assert.equal(dto.status,200);assert.equal(dto.headers['cache-control'],'no-store');assert.equal(dto.body.reservoirs.poco.source,'TEST');
 assert.equal((await request(app).post('/observer').set('Cookie',cookie).send({on:true})).status,404);
 assert.equal((await agent.get('/api/monitoramento-observador')).status,404);
 const pass=crypto.randomBytes(20).toString('hex')+'Q!';await agent.post('/api/usuarios').set('X-CSRF-Token',signed.body.csrfToken).send({usuario:'mon5_cliente',nome:'Teste',senha:pass,nivel:'cliente',plano:'basico',ativo:true});
 const client=request.agent(instance.app),csrf2=(await client.get('/api/auth/csrf')).body.csrfToken;const cl=await client.post('/api/login').set('X-CSRF-Token',csrf2).send({user:'mon5_cliente',pass});const cookie2=cl.headers['set-cookie'].map(s=>s.split(';')[0]).join('; ');
 assert.equal((await request(app).get('/observer').set('Cookie',cookie2)).status,200);assert.equal((await client.post('/api/bombas/3').set('X-CSRF-Token',cl.body.csrfToken).send({on:true,ms:1000})).status,403);
 await agent.post('/api/logout').set('X-CSRF-Token',signed.body.csrfToken);assert.equal((await request(app).get('/observer').set('Cookie',cookie)).status,401);
});

async function browser(t,f,{source=null,level='cliente',delayMs=0}={}){
 const dom=new JSDOM('<main><section id="overview-section"></section><section id="settings-section"><div class="settings-grid"></div></section></main>',{url:'http://localhost:3000',runScripts:'outside-only'});t.after(()=>dom.window.close());
 const w=dom.window,handlers={},calls=[];w.structuredClone=structuredClone;w.confirm=()=>true;w.matchMedia=()=>({matches:true,addEventListener(){}});
 // Estado operacional separado, deliberadamente sem leitura percentual utilizável.
 const state={connected:false,simulate:true,receivedAt:Date.now(),modo:'MANUAL',rio:null,poco:null,caixa:null,solo:null,pumps:[false,false,false],boias:[false,true,false,true,false],alertas:0};
 w.sdaReady=Promise.resolve({usuario:{id:42,nivel:level},simulate:true});w.sdaSocket={on:(n,fn)=>handlers[n]=fn};
 w.sdaRequest=async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>url==='/api/estado'?state:{}};};
 for(const file of ['settings-view.js','digital-twin.js','reservoir-monitoring.js'])w.eval(fs.readFileSync('public/'+file,'utf8'));
 let controller;const original=w.HydraReservoirUI.attach;w.HydraReservoirUI.attach=args=>(controller=original({...args,observerPreview:async()=>{const dto=f.backend.snapshot();if(source)dto.reservoirs.poco.source=source;if(delayMs){const arrivedAt=w.Date.now()+delayMs;w.Date.now=()=>arrivedAt;}return dto;}}));
 w.eval(fs.readFileSync('public/maquete.js','utf8'));await new Promise(r=>setTimeout(r,60));
 return {w,d:w.document,calls,state,handlers,async update(){controller.update();await new Promise(r=>setTimeout(r,10));}};
}
test('Water Experience real recebe DTO de TESTE: distância, unidades e controles preservados',async t=>{
 const f=fixture();f.backend.attachVirtual(f.input);f.connect();f.stable();t.after(()=>f.backend.detach());const b=await browser(t,f);
 assert.equal(b.d.querySelector('#circuit-level-0').textContent,'50%');assert.equal(b.d.querySelector('#circuit-level-1').textContent,'82,5%');assert.match(b.d.querySelector('[data-monitor-id=poco]').textContent,/TESTE.*170 mm/);
 const select=b.d.querySelector('[aria-label="Unidade de Poço"]');select.value='litres';select.dispatchEvent(new b.w.Event('change'));assert.equal(b.d.querySelector('#circuit-level-1').textContent,'16,5 L');assert.equal(b.d.querySelector('#circuit-level-2').textContent,'40%');
 assert.equal(JSON.parse(b.w.localStorage.getItem('hydra.reservoir.units.42')).poco,'litres');assert.equal(b.d.querySelectorAll('.pump-start').length,3);assert.equal(b.d.querySelectorAll('.float-pill').length,5);assert.deepEqual(b.state.pumps,[false,false,false]);assert.ok(b.calls.every(x=>x.url==='/api/estado'));
 f.now+=1100;await b.update();assert.equal(b.d.querySelector('#circuit-level-1').textContent,'Sem dados');assert.equal(b.d.querySelector('#circuit-level-0').textContent,'50%');
});
test('prévia recusa origem física e não habilita gravação nem mostra falso zero',async t=>{
 const f=fixture();f.backend.attachVirtual(f.input);f.connect();f.stable();t.after(()=>f.backend.detach());const b=await browser(t,f,{source:'HARDWARE',level:'master'});
 assert.equal(b.d.querySelector('#circuit-level-1').textContent,'Sem dados');assert.match(b.d.querySelector('[data-monitor-id=poco]').textContent,/TESTE/);assert.ok([...b.d.querySelectorAll('[data-field]')].every(x=>x.disabled));assert.ok(b.calls.every(x=>!x.options?.method));
});
test('distância sem calibração é informativa; percentual e litros seguem indisponíveis',async t=>{const f=fixture({poco:emptyCalibration(),caixa:emptyCalibration()});f.backend.attachVirtual(f.input);f.connect();f.stable();t.after(()=>f.backend.detach());const b=await browser(t,f);assert.equal(b.d.querySelector('#circuit-level-1').textContent,'Sem dados');assert.match(b.d.querySelector('[data-monitor-id=poco]').textContent,/170 mm.*necessária/);});
test('atraso de entrega ao navegador não renova idade da leitura',async t=>{const f=fixture();f.backend.attachVirtual(f.input);f.connect();f.stable();t.after(()=>f.backend.detach());const b=await browser(t,f,{delayMs:2000});assert.equal(b.d.querySelector('#circuit-level-1').textContent,'Sem dados');assert.doesNotMatch(b.d.querySelector('[data-monitor-id=poco]').textContent,/170 mm/);});
test('integração importa receptor somente para monitoramento, sem conectá-lo ao controle operacional',()=>{
 const visited=new Set();function walk(file){file=require.resolve(file);if(visited.has(file)||file.includes('node_modules'))return;visited.add(file);const src=fs.readFileSync(file,'utf8');for(const match of src.matchAll(/require\(['"](\.[^'"]+)['"]\)/g)){const target=path.resolve(path.dirname(file),match[1]);walk(target);}}
 walk(path.resolve('server.js'));for(const file of ['src/monitoring/reservoir-observer.js','src/monitoring/hc-sr04-monitor.js'])assert.ok(visited.has(path.resolve(file)),file);
 assert.ok(!visited.has(path.resolve('src/routes/observer-preview-routes.js')));
 for(const file of ['src/services/device-service.js','src/pump-control.js','src/simulated-board.js'])assert.doesNotMatch(fs.readFileSync(file,'utf8'),/observer-runtime|reservoir-observer|observer-serial/);
 for(const file of ['src/monitoring/reservoir-observer.js','src/monitoring/hc-sr04-monitor.js','src/monitoring/observer-backend.js'])assert.doesNotMatch(fs.readFileSync(file,'utf8'),/SerialPort|serial-transport|device-service|pump-control|\.write\(|\.command\(|heartbeat\(/);
});
