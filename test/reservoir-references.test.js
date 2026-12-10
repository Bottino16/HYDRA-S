'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
const {reservoirReference,emptyCalibration,calibrationState,convertDistance,volumeAt,IsolatedDistanceMonitor}=require('../src/monitoring/reservoir-model');
const {ReservoirMonitoring}=require('../src/services/reservoir-monitoring');
const {estimatedLevel}=require('../src/monitoring/hc-sr04-monitor');
// Referências de distância EXCLUSIVAMENTE FICTÍCIAS para testar o cálculo.
// Nenhum endpoint desta função é aplicado ao projeto ou a arquivo de calibração.
function fixtureCalibration(id){const r=reservoirReference(id);return {...emptyCalibration(),sensorId:'FIXTURE_'+id,model:'HC-SR04-TEST',orientation:'above_down',fullMm:30,emptyMm:30+r.heightMm,minMm:20,maxMm:4000,usefulHeightMm:r.heightMm,capacityL:r.capacityL,geometry:'constant'};}

test('referências geométricas do usuário correspondem a 25 L e 6 L',()=>{
 for(const [id,expected]of [['poco',25],['caixa',6]]){const r=reservoirReference(id);assert.equal(r.capacityL,expected);assert.equal(r.heightMm*r.lengthMm*r.widthMm/1e6,expected);assert.equal(r.physicallyVerified,false);assert.equal(r.source,'USER_PROJECT_REFERENCE');assert.equal(r.shape,'rectangular');}
 assert.deepEqual([reservoirReference('poco').heightMm,reservoirReference('caixa').heightMm],[250,100]);
 const copy=reservoirReference('poco');copy.capacityL=999;assert.equal(reservoirReference('poco').capacityL,25);assert.equal(reservoirReference('rio'),null);
});
test('referência não preenche distância, orientação, faixa ou capacidade útil aferida',()=>{
 const service=new ReservoirMonitoring(),config=service.get();
 for(const id of ['poco','caixa']){assert.deepEqual(config.reservoirs[id],emptyCalibration());assert.equal(calibrationState(config.reservoirs[id]),'MISSING');assert.equal(convertDistance(100,'mm',config.reservoirs[id]).percent,null);assert.equal(volumeAt(50,config.reservoirs[id]),null);}
 for(const simulate of [true,false]){const dto=service.snapshot({simulate,connected:true,receivedAt:Date.now(),poco:null,caixa:null});assert.equal(dto.reservoirs.poco.reference.capacityL,25);assert.equal(dto.reservoirs.caixa.reference.capacityL,6);assert.equal(dto.reservoirs.caixa.percent,null);assert.equal(dto.reservoirs.caixa.litres,null);}
});
test('conversão existente: extremos/meio de fixtures calibradas com 25 L e 6 L',()=>{
 for(const id of ['poco','caixa']){const c=fixtureCalibration(id);for(const percent of [0,25,50,100]){const distance=c.emptyMm-percent/100*c.usefulHeightMm,r=convertDistance(distance,'mm',c);assert.equal(r.percent,percent);assert.equal(r.litres,c.capacityL*percent/100);}}
});
test('Caixa de 100 mm só fornece nível com faixa e referências válidas, nunca com zona mínima forçada',()=>{
 const valid=fixtureCalibration('caixa');assert.equal(convertDistance(80,'mm',valid).litres,3);
 const incompatible={...valid,minMm:5,fullMm:10,emptyMm:110};
 const result=estimatedLevel({status:'OK',distanceMm:50,rawPulseUs:300,sampledAtUs:0},incompatible);assert.equal(result.valid,false);assert.equal(result.reason,'HCSR04_CALIBRATION_RANGE');assert.equal(result.percent,null);
 for(const distance of [null,-1,19,4001]){assert.equal(convertDistance(distance,'mm',valid).valid,false);}
 assert.equal(convertDistance(20,'mm',valid).valid,false,'Fora dos extremos calibrados não é cheio por clamp');
});
test('capacidade informada sem dados recentes não recupera litros após perda ou vencimento',()=>{
 let now=1000;const config={poco:fixtureCalibration('poco'),caixa:fixtureCalibration('caixa')},m=new IsolatedDistanceMonitor({config,clock:()=>now});m.connect('REFERENCE_FIXTURE');
 for(const id of ['poco','caixa']){const c=config[id];assert.equal(m.ingest({reservoirId:id,session:'REFERENCE_FIXTURE',sequence:1,sensorId:c.sensorId,model:c.model,source:'SIMULATION',raw:100,distance:(c.emptyMm+c.fullMm)/2,unit:'mm',sampledAt:now,valid:true,status:'OK'}),true);}
 assert.equal(m.snapshot('poco').litres,12.5);assert.equal(m.snapshot('caixa').litres,3);now+=5000;assert.equal(m.snapshot('caixa').litres,null);m.disconnect();assert.equal(m.snapshot('poco').percent,null);assert.equal(m.snapshot('poco').reason,'DISCONNECTED');
});
test('a referência não sobrescreve capacidade útil previamente configurada',()=>{const service=new ReservoirMonitoring(),config=service.get();config.reservoirs.poco=fixtureCalibration('poco');config.reservoirs.poco.capacityL=20;service.save(config);const snapshot=service.snapshot({simulate:true,connected:true,receivedAt:Date.now(),poco:50,caixa:50});assert.equal(service.get().reservoirs.poco.capacityL,20);assert.equal(snapshot.reservoirs.poco.reference.capacityL,25);assert.equal(snapshot.reservoirs.poco.litres,10);});

async function browser(t,{calibrated=false,preferences=null,master=true}={}){
 const dom=new JSDOM('<main><section id="overview-section"></section><section id="settings-section"><div class="settings-grid"></div></section></main>',{url:'http://localhost:3000',runScripts:'outside-only'});t.after(()=>dom.window.close());const w=dom.window,handlers={},calls=[];w.structuredClone=structuredClone;w.confirm=()=>true;w.matchMedia=()=>({matches:true,addEventListener(){}});
 if(preferences)w.localStorage.setItem('hydra.reservoir.units.99',preferences);
 const service=new ReservoirMonitoring();if(calibrated){const config=service.get();for(const id of ['poco','caixa'])config.reservoirs[id]=fixtureCalibration(id);service.save(config);}
 const state={connected:true,simulate:true,receivedAt:Date.now(),modo:'MANUAL',rio:50,poco:50,caixa:50,solo:20,pumps:[false,false,false],boias:[true,true,false,true,false],alertas:0};
 w.sdaReady=Promise.resolve({usuario:{id:99,nivel:master?'master':'cliente'},simulate:true});w.sdaSocket={on:(n,f)=>handlers[n]=f};w.sdaRequest=async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>url==='/api/estado'?state:url==='/api/reservatorios'?service.snapshot(state):service.get()};};
 for(const file of ['settings-view.js','digital-twin.js','reservoir-monitoring.js','maquete.js'])w.eval(fs.readFileSync('public/'+file,'utf8'));
 await new Promise(r=>setTimeout(r,60));return {w,d:w.document,state,calls,handlers};
}
test('configurações mostram referências e calibração pendente sem recriar os cartões',async t=>{
 const b=await browser(t);assert.equal(b.d.querySelectorAll('#reservoir-settings').length,1);assert.equal(b.d.querySelectorAll('.reservoir-config').length,2);
 assert.match(b.d.querySelector('[data-reservoir-reference=poco]').textContent,/25 L.*25 × 40 × 25 cm.*não aferido.*pendente/);assert.match(b.d.querySelector('[data-reservoir-reference=caixa]').textContent,/6 L.*10 × 30 × 20 cm/);
 for(const input of b.d.querySelectorAll('[data-field=emptyMm],[data-field=fullMm],[data-field=capacityL],[data-field=usefulHeightMm]'))assert.equal(input.value,'');
 const select=b.d.querySelector('[aria-label="Unidade de Poço"]');select.value='litres';select.dispatchEvent(new b.w.Event('change'));assert.equal(b.d.querySelector('#circuit-level-1').textContent,'Sem dados');assert.match(b.d.querySelector('[data-monitor-id=poco]').textContent,/SIMULAÇÃO.*calibração necessária/);
 assert.equal(b.d.querySelectorAll('.pump-start').length,3);assert.equal(b.d.querySelectorAll('.float-pill').length,5);assert.ok(b.calls.every(c=>!c.options?.method));
});
test('preferências independentes sobrevivem à navegação, atualização e recarga com armazenamento',async t=>{
 const b=await browser(t,{calibrated:true});const well=b.d.querySelector('[aria-label="Unidade de Poço"]'),box=b.d.querySelector('[aria-label="Unidade de Caixa d’água"]');well.value='litres';well.dispatchEvent(new b.w.Event('change'));assert.equal(b.d.querySelector('#circuit-level-1').textContent,'12,5 L');assert.equal(b.d.querySelector('#circuit-level-2').textContent,'50%');assert.equal(box.value,'percent');
 const card=b.d.querySelector('#reservoir-settings');for(const hidden of [true,false,true,false]){b.d.querySelector('#settings-section').hidden=hidden;b.handlers.estado_sistema(b.state);assert.equal(b.d.querySelector('#reservoir-settings'),card);assert.equal(well.value,'litres');}
 const saved=b.w.localStorage.getItem('hydra.reservoir.units.99'),reloaded=await browser(t,{calibrated:true,preferences:saved});assert.equal(reloaded.d.querySelector('[aria-label="Unidade de Poço"]').value,'litres');assert.equal(reloaded.d.querySelector('#circuit-level-1').textContent,'12,5 L');assert.equal(reloaded.d.querySelector('#circuit-level-2').textContent,'50%');
});
test('CLIENTE vê referências sem ganhar acesso à calibração; desconexão mantém só informação de projeto',async t=>{const b=await browser(t,{master:false});assert.match(b.d.querySelector('[data-reservoir-reference=caixa]').textContent,/6 L/);assert.ok([...b.d.querySelectorAll('[data-field]')].every(x=>x.disabled));b.handlers.disconnect();assert.equal(b.d.querySelector('#circuit-level-1').textContent,'Sem dados');assert.match(b.d.querySelector('[data-reservoir-reference=poco]').textContent,/25 L.*pendente/);});
