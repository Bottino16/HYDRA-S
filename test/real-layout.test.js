'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {ReservoirMonitoring}=require('../src/services/reservoir-monitoring');
const {emptyCalibration}=require('../src/monitoring/reservoir-model');
const {encode,decode}=require('../src/protocol');
const {DeviceLink}=require('../src/device-link');
test('dois canais físicos independentes: calibração revisada, zero e litros; sem substituição simulada',()=>{
 const m=new ReservoirMonitoring(),cfg=m.get();
 for(const [id,capacityL,emptyMm] of [['poco',25,280],['caixa',6,130]])cfg.reservoirs[id]={...emptyCalibration(),sensorId:id,model:'HC-SR04-TEST',orientation:'above_down',fullMm:30,emptyMm,minMm:20,maxMm:4000,usefulHeightMm:emptyMm-30,capacityL,geometry:'constant'};
 m.save(cfg);const s={simulate:false,connected:true,receivedAt:Date.now(),firmwareManualCompativel:true,hardwareCalibrationHash:crypto.createHash('sha256').update(JSON.stringify(m.get())).digest('hex'),poco_mm:155,caixa_mm:80,poco:99,caixa:99};
 let r=m.snapshot(s).reservoirs;assert.equal(r.poco.percent,50);assert.equal(r.poco.litres,12.5);assert.equal(r.caixa.percent,50);assert.equal(r.caixa.litres,3);
 r=m.snapshot({...s,poco_mm:280,caixa_mm:null}).reservoirs;assert.equal(r.poco.percent,0);assert.equal(r.poco.litres,0);assert.equal(r.caixa.percent,null);
 for(const extra of [{connected:false},{receivedAt:Date.now()-6000},{hardwareCalibrationHash:null}]){r=m.snapshot({...s,...extra}).reservoirs;for(const id of ['poco','caixa'])assert.equal(r[id].percent,null);}
});
test('v1 aceita canais opcionais independentes e rejeita distância inválida',()=>{
 const state={type:'state',solo:10,temperatura:29,umidade_ar:60,caixa:50,poco_mm:155,caixa_mm:80,boias:[null,null,null,null,null],pumps:[false,false,false],modo:'MANUAL',alertas:0};
 assert.equal(decode(encode(1,state)).data.poco_mm,155);
 for(const poco_mm of [0,19,4001,'155'])assert.throws(()=>decode(encode(1,{...state,poco_mm})));
 assert.equal(decode(encode(1,{...state,poco_mm:null})).data.poco_mm,null);
 const link=new DeviceLink(()=>{});link.receive(encode(0,{type:'boot',manualSafe:true,physicalFloatCount:2}));assert.equal(link.physicalFloatCount,2);link.reset();assert.equal(link.physicalFloatCount,null);
});
test('perfil de três bombas e duas boias não pode ser liberado apenas marcando aprovação',()=>{
 const p=structuredClone(require('../docs/operational-hardware.example.json'));p.approved=true;p.pinsReviewed=true;p.electricalReviewed=true;p.sensorsReviewed=true;
 assert.throws(()=>require('../src/services/operational-hardware').validateProfile(p),/boias bloqueado/);
});
