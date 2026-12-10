'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const request=require('supertest'),{JSDOM}=require('jsdom');
const {emptyCalibration,validateCalibration,calibrationState,convertDistance,volumeAt,IsolatedDistanceMonitor}=require('../src/monitoring/reservoir-model');
const {ReservoirMonitoring}=require('../src/services/reservoir-monitoring');
const calibration=(extra={})=>({...emptyCalibration(),sensorId:'sensor-fixture',model:'MODELO-FICTICIO',emptyMm:500,fullMm:100,minMm:50,maxMm:600,orientation:'above_down',capacityL:20,usefulHeightMm:400,geometry:'constant',...extra});
const message=(extra={})=>({reservoirId:'poco',sensorId:'sensor-fixture',model:'MODELO-FICTICIO',source:'SIMULATION',session:'fixture-1',sequence:1,raw:300,distance:300,unit:'mm',sampledAt:1000,valid:true,status:'OK',...extra});
const temporary=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-mon-hw1-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};
test('distância calibrada: vazio, meio e cheio; unidades explícitas e zero válido',()=>{
 for(const [distance,percent]of [[500,0],[300,50],[100,100]])assert.equal(convertDistance(distance,'mm',calibration()).percent,percent);
 assert.equal(convertDistance(30,'cm',calibration()).percent,50);assert.equal(convertDistance(.3,'m',calibration()).percent,50);
 assert.equal(convertDistance(0,'mm',calibration({emptyMm:400,fullMm:0,minMm:0})).percent,100);
});
test('calibração ausente/inválida, orientação e faixa não inventam percentuais',()=>{
 assert.equal(calibrationState(emptyCalibration()),'MISSING');assert.equal(convertDistance(300,'mm',emptyCalibration()).percent,null);
 for(const c of [{fullMm:500},{minMm:600,maxMm:50},{orientation:'inferida'},{capacityL:-1},{usefulHeightMm:100}])assert.throws(()=>validateCalibration(calibration(c)));
 for(const distance of [null,NaN,Infinity,'300',-1,0,49,99,501,601])assert.equal(convertDistance(distance,'mm',calibration()).valid,false);
 assert.equal(convertDistance(300,'desconhecida',calibration()).valid,false);
});
test('litros em seções constantes respeitam capacidades independentes',()=>{
 assert.equal(volumeAt(50,calibration()),10);assert.equal(volumeAt(50,calibration({capacityL:7})),3.5);
 assert.equal(volumeAt(50,calibration({capacityL:null})),null);assert.equal(volumeAt(50,calibration({usefulHeightMm:null})),null);assert.equal(volumeAt(50,calibration({geometry:'none'})),null);
});
test('recipiente irregular: altura percentual não é percentual de volume',()=>{
 const c=calibration({geometry:'points',points:[{heightMm:0,litres:0},{heightMm:200,litres:4},{heightMm:400,litres:20}]});
 assert.equal(volumeAt(50,c),4);assert.equal(volumeAt(75,c),12);assert.equal(volumeAt(0,c),0);assert.equal(volumeAt(100,c),20);
 assert.throws(()=>validateCalibration({...c,points:[{heightMm:0,litres:0},{heightMm:400,litres:4}]}));
});
test('adaptador isolado distingue fonte, associação e sensores independentes',()=>{
 let now=1000;const adapter=new IsolatedDistanceMonitor({config:{poco:calibration(),caixa:calibration({capacityL:50})},clock:()=>now});adapter.connect('fixture-1');
 assert.equal(adapter.ingest(message()),true);assert.equal(adapter.snapshot('poco').litres,10);assert.equal(adapter.snapshot('caixa').percent,null);
 adapter.ingest(message({reservoirId:'caixa',distance:100}));assert.equal(adapter.snapshot('caixa').litres,50);
 assert.equal(adapter.ingest(message({source:'HARDWARE',sequence:2})),false);assert.equal(adapter.ingest(message({sensorId:'outro',sequence:2})),false);
 assert.equal(adapter.ingest(message()),false);assert.equal(adapter.snapshot('poco').percent,null);assert.equal(adapter.ingest(message({sequence:2})),true);assert.equal(adapter.snapshot('poco').percent,50);
});
test('canal real de fixture recusa dados simulados; não há ingestão HTTP ou serial',()=>{
 const adapter=new IsolatedDistanceMonitor({config:{poco:calibration(),caixa:calibration()},source:'HARDWARE',clock:()=>1000});adapter.connect('fixture-1');
 assert.equal(adapter.ingest(message()),false);assert.equal(adapter.snapshot('poco').percent,null);
 assert.equal(adapter.ingest(message({source:'HARDWARE'})),true); // SOMENTE objeto de teste, não medição real.
});
test('ruído, raw inválido, leitura vencida e desconexão ficam indisponíveis',()=>{
 let now=1000;const adapter=new IsolatedDistanceMonitor({config:{poco:calibration(),caixa:calibration()},clock:()=>now});adapter.connect('fixture-1');
 for(const [i,extra]of [{raw:null},{valid:false},{status:'UNSTABLE'},{distance:900},{sampledAt:null},{sampledAt:1001}].entries()){adapter.ingest(message({...extra,sequence:i+1}));assert.equal(adapter.snapshot('poco').valid,false);}
 adapter.ingest(message({sequence:10}));now=6000;assert.equal(adapter.snapshot('poco').percent,null);assert.equal(adapter.snapshot('poco').reason,'STALE');
 adapter.disconnect();assert.equal(adapter.snapshot('poco').reason,'DISCONNECTED');assert.throws(()=>adapter.connect('fixture-1'));adapter.connect('fixture-2');assert.equal(adapter.snapshot('poco').reason,'NO_READING');
 assert.equal(adapter.ingest(message({sequence:11})),false);
});
test('reinício e regressão do clock não recuperam leitura antiga',()=>{
 let now=1000;const options={config:{poco:calibration(),caixa:calibration()},clock:()=>now};let adapter=new IsolatedDistanceMonitor(options);adapter.connect('fixture-1');adapter.ingest(message());
 now=2000;assert.equal(adapter.snapshot('poco').valid,true);now=1500;assert.equal(adapter.snapshot('poco').valid,false);assert.equal(adapter.snapshot('poco').connected,false);
 adapter=new IsolatedDistanceMonitor(options);adapter.connect('fixture-2');assert.equal(adapter.snapshot('poco').percent,null);
});
test('configuração tem revisão e persistência privada separadas de vazão e política',t=>{
 const file=path.join(temporary(t),'reservoirs.json'),monitor=new ReservoirMonitoring({file});assert.equal(fs.existsSync(file),false);
 const config=monitor.get();config.reservoirs.poco=calibration();const result=monitor.save(config);assert.equal(result.revision,1);assert.equal(new ReservoirMonitoring({file}).get().reservoirs.poco.capacityL,20);
 assert.throws(()=>monitor.save(config),e=>e.status===409);fs.writeFileSync(file,'corrompido');assert.throws(()=>new ReservoirMonitoring({file}).get(),e=>e.status===503);assert.equal(fs.readFileSync(file,'utf8'),'corrompido');
});
test('ponte v1 é somente simulação percentual, sem inferir distância ou modelo',()=>{
 const monitor=new ReservoirMonitoring({clock:()=>1000}),state={simulate:true,connected:true,receivedAt:1000,dataStaleMs:5000,poco:0,caixa:60,rio:0};const original=structuredClone(state);
 const dto=monitor.snapshot(state);assert.equal(dto.river.percent,50);assert.equal(dto.river.valid,false);assert.equal(dto.river.illustrative,true);assert.equal(dto.reservoirs.poco.percent,0);assert.equal(dto.reservoirs.caixa.raw,null);assert.equal(dto.reservoirs.caixa.distanceMm,null);assert.equal(dto.reservoirs.caixa.model,null);assert.deepEqual(state,original);
 assert.equal(monitor.snapshot({...state,simulate:false}).reservoirs.caixa.percent,null);assert.equal(monitor.snapshot({...state,connected:false}).reservoirs.caixa.percent,null);
 assert.equal(monitor.snapshot({...state,receivedAt:-5000}).reservoirs.caixa.percent,null);
});
test('rotas autenticadas: MASTER calibra, CLIENTE não; CSRF e validação preservados',async t=>{
 Object.assign(process.env,{DB_MODE:'memory',SIMULATE:'true',ADMIN_USER:'operador_mon',ADMIN_PASSWORD:crypto.randomBytes(20).toString('hex')+'Q!',SESSION_SECRET:crypto.randomBytes(32).toString('hex'),WEATHER_OFFLINE:'true'});
 const {config}=require('../src/config'),{createApplication}=require('../server'),dir=temporary(t);
 const instance=await createApplication({config:{...config(),settingsFile:path.join(dir,'flows.json'),scheduleJournalDir:path.join(dir,'occurrences')}});t.after(()=>instance.close());
 const master=request.agent(instance.app),client=request.agent(instance.app);
 const login=async(agent,user,pass)=>{const csrf=(await agent.get('/api/auth/csrf')).body.csrfToken;return agent.post('/api/login').set('X-CSRF-Token',csrf).send({user,pass});};
 assert.equal((await request(instance.app).get('/api/reservatorios')).status,401);
 const signed=await login(master,process.env.ADMIN_USER,process.env.ADMIN_PASSWORD),token=signed.body.csrfToken;
 const cfg=(await master.get('/api/reservatorios/configuracao')).body;cfg.reservoirs.poco=calibration();
 assert.equal((await master.put('/api/reservatorios/configuracao').send(cfg)).status,403);
 assert.equal((await master.put('/api/reservatorios/configuracao').set('X-CSRF-Token',token).send(cfg)).status,200);
 assert.equal((await master.put('/api/reservatorios/configuracao').set('X-CSRF-Token',token).send(cfg)).status,409);
 const pass=crypto.randomBytes(20).toString('hex')+'Q!';await master.post('/api/usuarios').set('X-CSRF-Token',token).send({usuario:'cliente_mon',nome:'Cliente teste',senha:pass,nivel:'cliente',plano:'basico',ativo:true});
 const c=await login(client,'cliente_mon',pass);assert.equal((await client.get('/api/reservatorios')).status,200);
 assert.equal((await client.get('/api/reservatorios/configuracao')).status,403);
 assert.equal((await client.put('/api/reservatorios/configuracao').set('X-CSRF-Token',c.body.csrfToken).send(cfg)).status,403);
 assert.equal((await client.post('/api/bombas/3').set('X-CSRF-Token',c.body.csrfToken).send({on:true,ms:1000})).status,403);
 assert.equal((await master.post('/api/reservatorios/leituras').set('X-CSRF-Token',token).send(message())).status,404);
 assert.equal((await request(instance.app).get('/.data/reservoir-monitoring.json')).status,404);
});
async function browser(t,master=true,calibrated=true){
 const dom=new JSDOM('<main><section id="overview-section"></section><section id="settings-section"><div class="settings-grid"></div></section></main>',{url:'http://localhost:3000',runScripts:'outside-only'});t.after(()=>dom.window.close());
 const w=dom.window,handlers={},calls=[];w.structuredClone=structuredClone;w.confirm=()=>true;
 const layoutMedia={matches:true,listeners:[],addEventListener(type,fn){this.listeners.push(fn);}};w.matchMedia=()=>layoutMedia;
 const state={connected:true,simulate:true,receivedAt:Date.now(),modo:'MANUAL',rio:0,poco:50,caixa:25,solo:16,pumps:[false,false,false],boias:[false,true,false,true,false],alertas:0};
 const monitor=new ReservoirMonitoring();if(calibrated)monitor.save({schema:1,revision:0,reservoirs:{poco:calibration(),caixa:calibration({capacityL:40})}});
 w.sdaReady=Promise.resolve({usuario:{id:master?1:2,nivel:master?'master':'cliente'},simulate:true});w.sdaSocket={on:(n,f)=>handlers[n]=f};
 w.sdaRequest=async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>url==='/api/estado'?state:url==='/api/reservatorios'?monitor.snapshot(state):monitor.get()};};
 for(const file of ['settings-view.js','digital-twin.js','reservoir-monitoring.js','maquete.js'])w.eval(fs.readFileSync('public/'+file,'utf8'));
 await new Promise(r=>setTimeout(r,80));return {w,d:w.document,state,handlers,calls,layoutMedia};
}
test('Water Experience: Rio 50% identificado; unidades independentes e cinco boias intactas',async t=>{
 const f=await browser(t);assert.equal(f.d.querySelector('#circuit-level-0').textContent,'50%');assert.match(f.d.querySelector('[data-monitor-id=rio]').textContent,/SIMULADO/);
 const select=f.d.querySelector('[aria-label="Unidade de Poço"]');select.value='litres';select.dispatchEvent(new f.w.Event('change'));assert.equal(f.d.querySelector('#circuit-level-1').textContent,'10 L');assert.equal(f.d.querySelector('#circuit-level-2').textContent,'25%');
 assert.equal(f.d.querySelectorAll('.float-pill').length,5);assert.equal(f.d.querySelectorAll('.pump-start').length,3);assert.equal(f.calls.some(c=>/bombas|modo|simulacao/.test(c.url)),false);
 assert.equal(JSON.parse(f.w.localStorage.getItem('hydra.reservoir.units.1')).poco,'litres');
 const svg=[...f.d.querySelectorAll('[data-dt-level="1"]')];assert.ok(svg.every(n=>n.textContent==='10 L'));
});
test('desconexão limpa Poço/Caixa, mantém Rio ilustrativo e não aciona saídas',async t=>{
 const f=await browser(t);f.handlers.disconnect();assert.equal(f.d.querySelector('#circuit-level-0').textContent,'50%');assert.equal(f.d.querySelector('#circuit-level-1').textContent,'Sem dados');assert.equal(f.d.querySelector('#circuit-level-2').textContent,'Sem dados');
 assert.ok(!f.calls.some(c=>c.options?.method==='POST'));
});
test('CLIENTE: preferência permitida, calibração desabilitada; rascunho não desaparece',async t=>{
 const f=await browser(t,false);assert.ok([...f.d.querySelectorAll('[data-field]')].every(n=>n.disabled));assert.equal([...f.d.querySelectorAll('button')].find(n=>n.textContent==='Salvar calibração').hidden,true);
 const master=await browser(t,true),input=master.d.querySelector('[data-field=sensorId]');input.value='<img src=x onerror=alert(1)>';input.dispatchEvent(new master.w.Event('input'));
 assert.match(master.d.querySelector('#reservoir-settings').textContent,/não salvas/);master.handlers.estado_sistema(master.state);assert.equal(input.value,'<img src=x onerror=alert(1)>');assert.equal(master.d.querySelectorAll('img').length,0);
 const select=master.d.querySelector('[aria-label="Unidade de Poço"]');select.value='litres';select.dispatchEvent(new master.w.Event('change'));assert.match(master.d.querySelector('.settings-feedback').textContent,/não salvas/);
});
test('litros sem capacidade ficam indisponíveis; preferência não inventa medição',async t=>{
 const f=await browser(t,true,false),select=f.d.querySelector('[aria-label="Unidade de Poço"]');select.value='litres';select.dispatchEvent(new f.w.Event('change'));
 assert.equal(f.d.querySelector('#circuit-level-1').textContent,'Sem dados');assert.match(f.d.querySelector('[data-monitor-id=poco]').textContent,/Volume indisponível — calibração necessária/);
 assert.equal(f.d.querySelector('#circuit-level-2').textContent,'25%');assert.equal(f.state.poco,50);
});
test('nova leitura ausente ou vencida limpa o valor anterior imediatamente',async t=>{
 const f=await browser(t);f.handlers.estado_sistema({...f.state,poco:null});assert.equal(f.d.querySelector('#circuit-level-1').textContent,'Sem dados');
 f.handlers.estado_sistema({...f.state,receivedAt:Date.now()-6000});assert.equal(f.d.querySelector('#circuit-level-2').textContent,'Sem dados');
});
test('configuração em diretório público é recusada sem criar arquivo',()=>{
 const file=path.resolve('public/reservoir-private-test.json');assert.throws(()=>new ReservoirMonitoring({file}).get(),e=>e.status===503);assert.equal(fs.existsSync(file),false);
});
test('reorganização desktop/mobile conserva cartão, rascunho e listeners únicos',async t=>{
 const f=await browser(t),card=f.d.querySelector('#reservoir-settings'),input=card.querySelector('[data-field=sensorId]');input.value='rascunho';input.dispatchEvent(new f.w.Event('input'));
 for(const width of [360,390,768,1024,1440,1920]){f.w.innerWidth=width;f.layoutMedia.matches=width>=1100;f.layoutMedia.listeners.forEach(fn=>fn());assert.equal(f.d.querySelectorAll('#reservoir-settings').length,1);assert.equal(f.d.querySelector('#reservoir-settings'),card);assert.equal(input.value,'rascunho');}
 assert.ok(f.calls.every(c=>!c.options?.method));assert.equal(card.querySelector('[aria-label="Unidade de Poço"]').disabled,false);
});
test('código novo não envia comandos, importa serial ou altera protocolo v1',()=>{
 const frontend=fs.readFileSync('public/reservoir-monitoring.js','utf8');assert.doesNotMatch(frontend,/\/api\/(bombas|rega|modo|simulacao|limiares)|\.emit\(/);
 for(const file of ['src/monitoring/reservoir-model.js','src/services/reservoir-monitoring.js','src/routes/reservoir-routes.js'])assert.doesNotMatch(fs.readFileSync(file,'utf8'),/SerialPort|serial-transport|pump-control|\.command\(/);
 assert.equal(require('../src/protocol').VERSION,1);const css=fs.readFileSync('public/reservoir-monitoring.css','utf8');assert.match(css,/max-width:600px/);assert.match(css,/prefers-reduced-motion/);
});
