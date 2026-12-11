'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {encode,decode}=require('../src/protocol'),{PhysicalDiagnostic}=require('../src/monitoring/physical-diagnostic');
const boot={type:'boot',profile:'UNO_SENSOR_DIAG_V3',readOnly:true,baud:115200,manualSafe:true};
const reading={type:'diagnostic',readOnly:true,modo:'MANUAL',solo_bruto:700,temperatura:29.5,umidade_ar:68,poco_mm:155,caixa_mm:80,boias_max:[true,false],alertas:4};
test('quadros diagnósticos extremos cabem no TX256 e comandos conhecidos no RX128',()=>{
 for(const value of [{...reading,solo_bruto:1023,temperatura:60,umidade_ar:100,poco_mm:4000,caixa_mm:4000,boias_max:[false,false],alertas:511},{...reading,solo_bruto:null,temperatura:null,umidade_ar:null,poco_mm:null,caixa_mm:null,boias_max:[null,null]}]){
  assert.ok(Buffer.byteLength(encode(4294967295,value))+4<256); // margem dos decimais impressos no AVR
  assert.ok(Buffer.byteLength(JSON.stringify(value))+4<256-44);
 }
 for(const command of [{cmd:'heartbeat'},{cmd:'setMode',mode:'MANUAL'},{cmd:'pump',id:3,on:true,ms:120000},{cmd:'calibrate',dry:1023,wet:1023}])assert.ok(Buffer.byteLength(encode(4294967295,command))<128);
});
test('receptor diagnóstico: identidade, integridade, repetição, reinício, dados vencidos e nenhum comando',()=>{
 let now=1000;const d=new PhysicalDiagnostic({clock:()=>now});assert.equal(d.receive(encode(1,reading)),false);assert.equal(d.receive(encode(0,{...boot,baud:9600})),false);assert.equal(d.receive(encode(0,{...boot,testOnly:true})),false);assert.equal(d.receive(encode(0,boot)),true);
 assert.equal(d.receive(encode(1,reading)),true);assert.equal(d.receive(encode(1,reading)),false);assert.equal(d.receive(encode(2,reading).replace('155','156')),false);
 let s=d.snapshot();assert.equal(s.simulate,false);assert.equal(s.source,'HARDWARE_DIAGNOSTIC');assert.deepEqual(s.boiasMax,[true,false]);assert.deepEqual(s.boias,[null,null,null,null,null]);assert.deepEqual(s.pumps,[null,null,null]);assert.equal(s.solo,null);assert.equal(s.solo_bruto,700);assert.equal(d.write,undefined);assert.equal(d.send,undefined);
 now+=4000;s=d.snapshot();assert.equal(s.connected,false);assert.equal(s.poco_mm,null);assert.equal(s.temperatura,null);assert.deepEqual(s.boiasMax,[null,null]);
 d.receive(encode(0,boot));assert.equal(d.snapshot().connected,false);assert.equal(d.receive(encode(1,{...reading,poco_mm:null})),true);assert.equal(d.snapshot().poco_mm,null);assert.equal(d.snapshot().caixa_mm,80);
 for(const extra of [{modo:'AUTO'},{readOnly:false},{poco_mm:0},{boias_max:[1,false]}])assert.throws(()=>decode(encode(2,{...reading,...extra})));
});
test('diagnóstico prepara %/L independentes sem inventar calibração nem liberar controle',()=>{
 const {ReservoirMonitoring}=require('../src/services/reservoir-monitoring'),{emptyCalibration}=require('../src/monitoring/reservoir-model');
 const d=new PhysicalDiagnostic(),m=new ReservoirMonitoring();d.receive(encode(0,boot));d.receive(encode(1,reading));let r=m.snapshot(d.snapshot());assert.equal(r.reservoirs.poco.distanceMm,155);assert.equal(r.reservoirs.poco.percent,null);assert.equal(r.reservoirs.caixa.litres,null);
 const c=m.get();for(const [id,capacityL,emptyMm]of [['poco',25,280],['caixa',6,130]])c.reservoirs[id]={...emptyCalibration(),sensorId:id,model:'FIXTURE-HCSR04',orientation:'above_down',minMm:20,maxMm:4000,fullMm:30,emptyMm,usefulHeightMm:emptyMm-30,capacityL,geometry:'constant'};
 m.save(c);r=m.snapshot(d.snapshot({hardwareCalibrationHash:crypto.createHash('sha256').update(JSON.stringify(m.get())).digest('hex')}));assert.equal(r.reservoirs.poco.percent,50);assert.equal(r.reservoirs.poco.litres,12.5);assert.equal(r.reservoirs.caixa.litres,3);assert.equal(d.snapshot().operacaoPreparada,false);
 assert.throws(()=>require('../src/services/operational-hardware').validateProfile({approved:true,build:boot.profile}));
});
