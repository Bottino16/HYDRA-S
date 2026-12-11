'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const fixture=require('./fixtures/integrated-profile'),{validateIntegrated,profileHash}=require('../src/services/integrated-hardware');
const {DeviceLink}=require('../src/device-link'),{encode,decode}=require('../src/protocol');

test('ensaio isolado: seis comandos sem calibração, ACK no transporte virtual e limite explícito de 15 s',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-isolated-'));
 const p=fixture();Object.assign(p,{testOnly:false,baudRate:115200,isolatedOutputTest:true,loadsIsolatedConfirmed:true,supervisionConfirmed:true,sourceB01Protection:null,soil:null,reservoirs:{poco:null,caixa:null}});
 let receive,seq=0;const outputs=[false,false,false],sent=[];
 const store={users:[],profiles:[],schedules:[],recoverActions:async()=>{},event:async e=>e,startAction:async()=>1,finishAction:async()=>{},reading:async()=>{},status:()=>({})};
 const device=require('../src/services/device-service').createDeviceService({emit(){}},store,{simulate:false,host:'127.0.0.1',settingsFile:path.join(dir,'settings.json'),serialPath:'COM11',reservoirMonitorMode:'off',saveSeconds:10},{hardwareProfile:p,transportFactory:cb=>{
  receive=cb;return {close(){},write(line){const f=decode(line,{command:true}),d=f.data;sent.push(d);if(d.cmd==='setMode')outputs.fill(false);if(d.cmd==='pump')outputs[d.id-1]=d.on;queueMicrotask(()=>receive(encode(seq++,{type:'ack',cmd:f.seq,ok:true,code:0,pumps:[...outputs],modo:'MANUAL'})));}};
 }});
 t.after(async()=>{await device.close();fs.rmSync(dir,{recursive:true,force:true});});await device.ready;
 receive(encode(seq++,{type:'boot',manualSafe:true,profile:p.build,baud:115200,testOnly:false,physicalFloatCount:2,configHash:profileHash(p)}));
 receive(encode(seq++,{type:'state',solo:null,solo_bruto:null,temperatura:null,umidade_ar:null,caixa:null,poco_mm:null,caixa_mm:null,boias:[null,null,null,null,null],boias_max:[null,null],pumps:[false,false,false],modo:'MANUAL',alertas:0}));
 await device.tick();assert.equal(device.snapshot().isolatedOutputTest,true);assert.deepEqual(device.snapshot().limites.cycles,[15000,15000,15000]);
 for(const id of [1,2,3]){assert.equal((await device.pumpId(id,true)).pumps[id-1],true);assert.equal((await device.pumpId(id,false)).pumps[id-1],false);}
 assert.equal(sent.filter(d=>d.cmd==='pump').length,6);assert.ok(sent.filter(d=>d.cmd==='pump').every(d=>d.ms===0));
 await assert.rejects(device.pumpId(1,true,16000),e=>e.status===400);assert.ok(device.snapshot().pumps.every(v=>v===false));
});

test('servidor físico desconectado: inicializa, tenta reconectar a 115200 e não usa simulador',async t=>{
 const {EventEmitter}=require('node:events'),{SerialTransport}=require('../src/serial-transport');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-offline-'));let transport,online=false,serialSeq=0;const opened=[];
 class OfflinePort extends EventEmitter {
  constructor(options){super();this.options=options;this.isOpen=false;}
  open(cb){opened.push(this.options);if(!online){cb(Error('USB ausente no teste'));return;}this.isOpen=true;cb();queueMicrotask(()=>{serialSeq=0;this.emit('data',Buffer.from(encode(serialSeq++,{type:'boot',manualSafe:true,profile:p.build,baud:115200,testOnly:false,physicalFloatCount:2,configHash:profileHash(p)})));this.emit('data',Buffer.from(encode(serialSeq++,{type:'state',solo:null,solo_bruto:216,temperatura:27,umidade_ar:46,caixa:null,poco_mm:240,caixa_mm:111,boias:[null,null,false,null,true],boias_max:[false,true],pumps:[false,false,false],modo:'MANUAL',alertas:8})));});}
  write(line,cb){const {seq}=decode(line,{command:true});queueMicrotask(()=>this.emit('data',Buffer.from(encode(serialSeq++,{type:'ack',cmd:seq,ok:true,code:0,pumps:[false,false,false],modo:'MANUAL'}))));cb();}
  close(){this.isOpen=false;this.emit('close');}
 }
 const p=fixture();p.testOnly=false;p.baudRate=115200;p.pumpOutputs=[false,false,false];p.sourceB01Protection=null;p.soil=null;p.reservoirs={poco:null,caixa:null};
 const store={users:[],profiles:[],schedules:[],recoverActions:async()=>{},event:async e=>e,reading:async()=>{},status:()=>({})};
 const device=require('../src/services/device-service').createDeviceService({emit(){}},store,{simulate:false,host:'127.0.0.1',serialPath:'COM11',reservoirMonitorMode:'off',settingsFile:path.join(dir,'settings.json'),saveSeconds:10},{hardwareProfile:p,transportFactory:(receive,reset)=>transport=new SerialTransport(receive,reset,{Port:OfflinePort,path:'COM11',baudRate:p.baudRate,reconnectMs:100000})});
 t.after(async()=>{await device.close();fs.rmSync(dir,{recursive:true,force:true});});
 assert.equal(opened.length,1);assert.equal(opened[0].baudRate,115200);assert.equal(opened[0].lock,true);
 assert.equal(device.snapshot().simulate,false);assert.equal(device.snapshot().connected,false);assert.deepEqual(device.snapshot().pumps,[null,null,null]);
 await assert.rejects(device.pumpId(1,true),e=>e.status===409&&/perfil físico/.test(e.message));
 online=true;await transport.connect();await new Promise(r=>setImmediate(r));await device.tick();
 assert.equal(opened.length,2);assert.equal(device.snapshot().simulate,false);assert.equal(device.snapshot().connected,true);
 assert.equal(device.snapshot().solo_bruto,216);assert.equal(device.snapshot().poco_mm,240);assert.equal(device.snapshot().modo,'MANUAL');
 transport.port.close();assert.equal(device.snapshot().connected,false);assert.deepEqual(device.snapshot().pumps,[null,null,null]);
 await transport.connect();await new Promise(r=>setImmediate(r));await device.tick();assert.equal(opened.length,3);assert.equal(device.snapshot().modo,'MANUAL');assert.deepEqual(device.snapshot().pumps,[false,false,false]);
});
test('perfil integrado exige proteções reais, calibração e aprovação; fixture virtual nunca é liberada',()=>{
 const p=fixture();assert.throws(()=>require('../src/services/operational-hardware').validateProfile(p),/virtual/);
 for(const mutate of [p=>p.approved=false,p=>p.sourceB01Protection=null,p=>p.bootResetReviewed=false,p=>p.ultrasonicDisconnectReviewed=false,p=>p.reservoirs.caixa.fullMm=null,p=>p.reservoirs.poco.minimumPercent=0,p=>p.soil.wetRaw=p.soil.dryRaw,p=>p.pinMap.relays[2]=9,p=>p.sourceB01Protection.pin=9,p=>p.sourceB01Protection.activeLevel=1,p=>p.sourceB01Protection.openCircuitBlocks=false]){const p=fixture();mutate(p);assert.throws(()=>validateIntegrated(p,{test:true}));}
 const disabled=fixture();disabled.pumpOutputs[0]=false;disabled.sourceB01Protection=null;assert.equal(validateIntegrated(disabled,{test:true}).pumpOutputs[0],false);
 const ascending=fixture();ascending.soil={dryRaw:200,wetRaw:800,reviewed:true};assert.ok(validateIntegrated(ascending,{test:true}));
});
test('gerador compartilha hash, saídas e calibração sem aprovar montagem nem abrir serial',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-build-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const p=fixture(),r=require('../scripts/prepare-operational-firmware').prepare(p,dir,{test:true}),header=fs.readFileSync(r.header,'utf8');
 assert.ok(r.flags.includes('-DSERIAL_RX_BUFFER_SIZE=128'));assert.equal(r.hash,profileHash(p));assert.match(header,/#define HYDRA_PROFILE_TEST_ONLY 1/);assert.match(header,/#define HYDRA_B03_PIN 11/);assert.match(header,/#define HYDRA_ENABLE_B1 1/);assert.match(header,/#define HYDRA_RES_0_LOW 10/);assert.match(header,/#define HYDRA_SOIL_DRY 800/);
});
test('janela de aquisição após heartbeat não duplica comandos e conserva prioridade OFF',async t=>{
 const sent=[],link=new DeviceLink(line=>sent.push(decode(line,{command:true})),{heartbeatQuietMs:30});t.after(()=>link.close());
 const hb=link.command({cmd:'heartbeat'});link.receive(encode(0,{type:'boot',manualSafe:true}));await assert.rejects(hb); // reset descarta o que estava em voo
 const next=link.command({cmd:'heartbeat'});link.receive(encode(1,{type:'ack',cmd:sent.at(-1).seq,ok:true,code:0,pumps:[false,false,false],modo:'MANUAL'}));await next;
 const count=sent.length,on=link.command({cmd:'pump',id:1,on:true}),cancelled=assert.rejects(on);link.cancelWaiting(x=>x.cmd==='pump'&&x.on);const off=link.command({cmd:'pump',id:1,on:false},{priority:true});assert.equal(sent.length,count);
 await new Promise(r=>setTimeout(r,45));assert.equal(sent.length,count+1);assert.equal(sent.at(-1).data.on,false);link.receive(encode(2,{type:'ack',cmd:sent.at(-1).seq,ok:true,code:0,pumps:[false,false,false],modo:'MANUAL'}));await off;await cancelled;
});
for(const baudRate of [9600,115200])test('backend integrado '+baudRate+': identidade/hash, três comandos, sensores, %/L e perda de conexão',async t=>{
 const {createDeviceService}=require('../src/services/device-service'),{SimulatedBoard}=require('../src/simulated-board'),{ReservoirMonitoring}=require('../src/services/reservoir-monitoring'),{emptyCalibration}=require('../src/monitoring/reservoir-model');
 const monitor=new ReservoirMonitoring(),c=monitor.get();
 for(const [id,capacityL]of [['poco',25],['caixa',6]])c.reservoirs[id]={...emptyCalibration(),sensorId:id,model:'FICTICIO-TESTE',orientation:'above_down',fullMm:30,emptyMm:200,minMm:20,maxMm:220,usefulHeightMm:170,capacityL,geometry:'constant'};
 monitor.save(c);const p=fixture();p.baudRate=baudRate;p.testOnly=false;p.reservoirConfigSha256=crypto.createHash('sha256').update(JSON.stringify(monitor.get())).digest('hex');
 const events=[],writes=[];let board,now=0,receive;
 const store={users:[],profiles:[],schedules:[],recoverActions:()=>Promise.resolve(),event:async e=>(events.push(e),e),startAction:async()=>1,finishAction:async()=>{},reading:async()=>{},status:()=>({})};
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-integrated-'));
 const device=createDeviceService({emit(){}},store,{simulate:false,settingsFile:path.join(dir,'settings.json'),reservoirMonitorMode:'off',serialPath:'COM888',dataStaleMs:5000,saveSeconds:10},{hardwareProfile:p,reservoirMonitor:monitor,transportFactory:cb=>{
  receive=cb;board=new SimulatedBoard(line=>{const f=decode(line);if(f.data.type==='boot')return;const data=f.data.type==='state'?{...f.data,poco_mm:115,caixa_mm:115}:f.data;cb(encode(f.seq,data));},{clock:()=>now,automatic:false});return {write:line=>{writes.push(decode(line,{command:true}).data);board.write(line);},close:()=>board.close()};
 }});
 t.after(async()=>{await device.close();fs.rmSync(dir,{recursive:true,force:true});});await device.ready;
 const boot=(hash,testOnly=false)=>{board.seq=0;receive(encode(board.seq++,{type:'boot',manualSafe:true,profile:p.build,physicalFloatCount:2,baud:baudRate,configHash:hash,testOnly}));board.telemetry();};
 boot('f'.repeat(64));assert.equal(device.snapshot().connected,false);assert.equal(writes.length,0);
 boot(profileHash(p),true);assert.equal(device.snapshot().connected,false);assert.equal(writes.length,0);
 boot(profileHash(p));assert.equal(device.snapshot().connected,true);await device.tick();
 for(const id of [1,2,3]){now+=31000;board.river=80;board.well=50;board.box=60;board.soil=10;board.control.heartbeat(now);board.tick();board.telemetry();const on=await device.pumpId(id,true,4000);assert.equal(on.pumps[id-1],true);const off=await device.pumpId(id,false);assert.equal(off.pumps[id-1],false);assert.equal(device.snapshot().modo,'MANUAL');}
 const autoAck=await device.command({cmd:'setMode',mode:'AUTO'});assert.equal(autoAck.modo,'AUTO');await device.command({cmd:'setMode',mode:'MANUAL'});
 const s=device.snapshot(),levels=monitor.snapshot(s);assert.equal(s.temperatura,29.5);assert.equal(s.rio,null);assert.deepEqual(s.boiasMax,[false,false]);assert.equal(levels.reservoirs.poco.percent,50);assert.equal(levels.reservoirs.poco.litres,12.5);assert.equal(levels.reservoirs.caixa.litres,3);
 const changed=monitor.get();changed.reservoirs.caixa.maxMm=221;monitor.save(changed);const count=writes.length;assert.equal(device.snapshot().connected,true);await assert.rejects(device.pumpId(2,true,1000));assert.ok(writes.slice(count).every(x=>x.cmd==='setMode'&&x.mode==='MANUAL'));now+=31000;board.control.heartbeat(now);board.telemetry();assert.equal((await device.pumpId(1,true,1000)).pumps[0],true);await device.pumpId(1,false);const stopped=await device.emergencyStop();assert.equal(stopped.modo,'MANUAL');assert.ok(stopped.pumps.every(x=>!x));
 const before=writes.length;device.link.reset('Cabo removido virtualmente');assert.deepEqual(device.snapshot().pumps,[null,null,null]);await assert.rejects(device.pumpId(1,true,1000));assert.equal(writes.length,before);
 assert.ok(events.some(e=>e.tipo==='comando_manual'));assert.ok(events.some(e=>e.tipo==='bomba_ligada'));
});
test('limites do RX/TX do firmware integrado comportam estados extremos e comandos',()=>{
 for(const value of [null,false,true]){
  const data={type:'state',solo:null,solo_bruto:1023,temperatura:60,umidade_ar:100,caixa:null,boias:Array(5).fill(value),pumps:[false,false,false],modo:'MANUAL',alertas:511,caixa_mm:4000,poco_mm:4000,boias_max:[value,value]};
  assert.ok(JSON.stringify(data).length+4+44<320);assert.ok(encode(0xffffffff,data).length<320);
 }
 for(const cmd of [{cmd:'pump',id:3,on:false,ms:120000},{cmd:'calibrate',dry:1023,wet:1023},{cmd:'setMode',mode:'MANUAL'}])assert.ok(encode(0xffffffff,cmd).length<112);
});
test('B02 independe de solo e origem B01; B03 independe da calibracao do Poco',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-independent-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const b2=fixture();b2.pumpOutputs=[false,true,false];b2.sourceB01Protection=null;b2.soil=null;assert.ok(validateIntegrated(b2,{test:true}));const r=require('../scripts/prepare-operational-firmware').prepare(b2,dir,{test:true});assert.match(fs.readFileSync(r.header,'utf8'),/#define HYDRA_SOIL_DRY 0/);
 const b3=fixture();b3.pumpOutputs=[false,false,true];b3.sourceB01Protection=null;b3.reservoirs.poco=null;assert.ok(validateIntegrated(b3,{test:true}));
 b3.soil=null;assert.throws(()=>validateIntegrated(b3,{test:true}),/B03/);
});

test('115200 é explícito no perfil e cabeçalho; ensaio isolado não inventa calibrações',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-zip-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const p=fixture();p.baudRate=115200;
 let result=require('../scripts/prepare-operational-firmware').prepare(p,dir,{test:true});
 assert.match(fs.readFileSync(result.header,'utf8'),/#define HYDRA_SERIAL_BAUD 115200/);
 p.baudRate=57600;assert.throws(()=>validateIntegrated(p,{test:true}),/baud/);
 p.baudRate=115200;p.isolatedOutputTest=true;p.loadsIsolatedConfirmed=true;p.supervisionConfirmed=true;
 delete p.reservoirs;delete p.soil;p.sourceB01Protection=null;
 result=require('../scripts/prepare-operational-firmware').prepare(p,dir,{test:true});
 const header=fs.readFileSync(result.header,'utf8');
 assert.match(header,/#define HYDRA_ISOLATED_OUTPUT_TEST 1/);
 assert.match(header,/#define HYDRA_RES_0_FULL 0/);assert.match(header,/#define HYDRA_SOIL_DRY 0/);
 p.loadsIsolatedConfirmed=false;assert.throws(()=>validateIntegrated(p,{test:true}),/isoladas/);
});

test('AVR integrado: falha ambiental não bloqueia saídas; boias, origem e heartbeat continuam obrigatórios',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-control-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const p=fixture();p.baudRate=115200;
 const result=require('../scripts/prepare-operational-firmware').prepare(p,dir,{test:true});
 fs.copyFileSync('firmware/sda/Control.h',path.join(dir,'Control.h'));
 fs.writeFileSync(path.join(dir,'Config.h'),'#define SERIAL_RX_BUFFER_SIZE 128\n#define HYDRA_PHYSICAL_PROFILE 1\n#define HYDRA_PROFILE_HEADER "'+result.header.replace(/\\/g,'/')+'"\n#include "'+path.resolve('firmware/sda/Config.h').replace(/\\/g,'/')+'"\n');
 const source=path.join(dir,'checks.cpp');
 fs.writeFileSync(source,`
#include "Control.h"
struct Report {uint32_t checks;uint16_t failures;uint8_t done;uint16_t matrix;uint16_t scenarios;uint16_t first;};
extern "C" {volatile Report report={};volatile uint8_t mailbox[9]={};volatile uint8_t sampleReady=0;}
#define CHECK(x) do{report.checks++;if(!(x)){report.failures++;if(!report.first)report.first=__LINE__;}}while(0)
Sda::Input good(uint32_t now){Sda::Input s;s.validFloats=31;s.floats[0]=s.floats[1]=s.floats[3]=true;s.soil=10;s.boxPercent=50;s.soilValid=s.ultraValid=true;s.dhtValid=false;s.floatAt=s.soilAt=s.ultraAt=now;return s;}
int main(){
 CHECK(Config::BAUD==115200);CHECK(Config::RELAY_PINS[0]==10&&Config::RELAY_PINS[1]==12&&Config::RELAY_PINS[2]==11);
 for(uint8_t id=1;id<=3;id++){
  uint32_t now=6000;Sda::Input s=good(now);
  if(id==1){s.validFloats=7;s.ultraValid=false;s.soilValid=false;}
  if(id==2){s.validFloats=30;s.soilValid=false;}
  if(id==3)s.validFloats=24;
  Sda::Control c;c.setMode(Sda::MANUAL,now);
  CHECK(c.request(id,true,now));c.step(s,now);CHECK(c.pumps[id-1]);CHECK(c.alerts&Sda::SENSOR_ERROR);
  CHECK(c.request(id,false,now+1));c.step(s,now+1);CHECK(!c.pumps[id-1]);CHECK(c.mode==Sda::MANUAL);
  s=good(now);Sda::Control blocked;blocked.setMode(Sda::MANUAL,now);
  if(id==1)s.floats[0]=false;if(id==2)s.floats[4]=true;if(id==3)s.soilValid=false;
  CHECK(blocked.request(id,true,now));blocked.step(s,now);CHECK(!blocked.pumps[id-1]);
  if(id<3){s=good(now);s.floats[id==1?2:4]=true;s.boxPercent=100;Sda::Control full;full.setMode(Sda::MANUAL,now);full.request(id,true,now);full.step(s,now);CHECK(!full.pumps[id-1]);}
  s=good(now);Sda::Control lost;lost.setMode(Sda::MANUAL,now);lost.request(id,true,now);lost.step(s,now);
  now+=Config::HEARTBEAT_MS;s=good(now);lost.step(s,now);CHECK(!lost.pumps[id-1]);CHECK(lost.mode==Sda::MANUAL);CHECK(lost.alerts&Sda::LINK_LOST);
 }
 report.done=1;for(;;){};
}
`);
 const r=require('../scripts/check-firmware').execute({source,include:dir,vectorsExpected:0,tag:'integrated-zip-targeted'});
 assert.equal(r.failures,0);
});


test('AVR ensaio isolado: três saídas habilitadas, sem sensores, OFF, 15 s e perda do heartbeat',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-isolated-avr-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const p=fixture();Object.assign(p,{baudRate:115200,isolatedOutputTest:true,loadsIsolatedConfirmed:true,supervisionConfirmed:true,sourceB01Protection:null,soil:null,reservoirs:{poco:null,caixa:null}});
 const result=require('../scripts/prepare-operational-firmware').prepare(p,dir,{test:true});fs.copyFileSync('firmware/sda/Control.h',path.join(dir,'Control.h'));
 fs.writeFileSync(path.join(dir,'Config.h'),'#define SERIAL_RX_BUFFER_SIZE 128\n#define HYDRA_PHYSICAL_PROFILE 1\n#define HYDRA_PROFILE_HEADER "'+result.header.replace(/\\/g,'/')+'"\n#include "'+path.resolve('firmware/sda/Config.h').replace(/\\/g,'/')+'"\n');
 const source=path.join(dir,'checks.cpp');fs.writeFileSync(source,`
#include "Control.h"
struct Report {uint32_t checks;uint16_t failures;uint8_t done;uint16_t matrix;uint16_t scenarios;uint16_t first;};
extern "C" {volatile Report report={};volatile uint8_t mailbox[9]={};volatile uint8_t sampleReady=0;}
#define CHECK(x) do{report.checks++;if(!(x)){report.failures++;if(!report.first)report.first=__LINE__;}}while(0)
int main(){Sda::Input missing;
 for(uint8_t id=1;id<=3;id++){
  CHECK(Config::PUMP_OUTPUT_ENABLED[id-1]);Sda::Control c;c.setMode(Sda::MANUAL,100);
  CHECK(c.request(id,true,100));c.step(missing,100);CHECK(c.pumps[id-1]);
  CHECK(c.request(id,false,101));c.step(missing,101);CHECK(!c.pumps[id-1]);
  CHECK(c.request(id,true,102));c.step(missing,102);CHECK(c.pumps[id-1]);
  c.heartbeat(15102);c.step(missing,15102);CHECK(!c.pumps[id-1]);CHECK(c.alerts&Sda::TIME_LIMIT);
  CHECK(c.request(id,true,15103));c.step(missing,15103);CHECK(c.pumps[id-1]);
  c.step(missing,15103+Config::HEARTBEAT_MS);CHECK(!c.pumps[id-1]);CHECK(c.alerts&Sda::LINK_LOST);CHECK(c.mode==Sda::MANUAL);
 }
 report.done=1;for(;;){};
}
`);
 const r=require('../scripts/check-firmware').execute({source,include:dir,vectorsExpected:0,tag:'isolated-outputs-targeted'});assert.equal(r.failures,0);
});
