'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {HcSr04Monitor,estimatedLevel,OPTIONS}=require('./support/hc-sr04-monitor');
const {emptyCalibration}=require('../src/monitoring/reservoir-model');
const cal=(extra={})=>({...emptyCalibration(),sensorId:'HC-FIXTURE',model:'HC-SR04-compatible-FIXTURE',orientation:'above_down',emptyMm:500,fullMm:100,minMm:20,maxMm:4000,usefulHeightMm:400,capacityL:20,geometry:'constant',...extra});
function pulse(c,now,width){const trigger=c.arm(now);assert.ok(trigger);assert.equal(c.edge(trigger.sensor,trigger.ticket,true,(now+100)>>>0),true);const end=(now+100+width)>>>0;const accepted=c.edge(trigger.sensor,trigger.ticket,false,end);return {trigger,accepted,end,next:(end+OPTIONS.quietUs)>>>0};}
function stable(widths=[1000,2000,1000,2000,1000,2000],start=0){const c=new HcSr04Monitor(start);let now=start,last;for(const width of widths){last=pulse(c,now,width);now=last.next;}return {c,now:last.end,state:c.snapshot(last.end)};}
test('inicialização não inventa distâncias nem escreve GPIO',()=>{
 const c=new HcSr04Monitor(),s=c.snapshot();assert.equal(s.active,-1);assert.ok(s.channels.every(x=>x.status==='NO_READING'&&x.distanceMm===null));assert.equal(c.write,undefined);
});
test('duas leituras independentes e mediana preservam raw e instante correspondentes',()=>{
 const {state}=stable();assert.equal(state.channels[0].distanceMm,170);assert.equal(state.channels[1].distanceMm,340);assert.equal(state.channels[0].rawPulseUs,1000);assert.equal(state.channels[1].rawPulseUs,2000);
 assert.notEqual(state.channels[0].sampledAtUs,state.channels[1].sampledAtUs);
});
test('menos de três leituras não é medição validada',()=>{
 const c=new HcSr04Monitor();const a=pulse(c,0,1000);assert.equal(c.snapshot(a.end).channels[0].status,'WARMING');assert.equal(c.snapshot(a.end).channels[0].distanceMm,null);
});
test('apenas uma janela ativa e silêncio global estritamente acima de 60 ms',()=>{
 const c=new HcSr04Monitor(),t=c.arm(0);assert.equal(t.highForUs,10);assert.equal(c.arm(1),null);
 c.edge(0,t.ticket,true,100);c.edge(0,t.ticket,false,1100);assert.equal(c.arm(71099),null);assert.equal(c.arm(71100).sensor,1);
});
test('ecos de outro canal ou de ticket antigo não confirmam a aquisição ativa',()=>{
 const c=new HcSr04Monitor(),t=c.arm(0);assert.equal(c.edge(1,t.ticket,true,100),false);assert.equal(c.edge(0,t.ticket+1,true,101),false);
 assert.equal(c.snapshot(101).phase,0);assert.equal(c.snapshot(101).channels[1].status,'NO_READING');
});
test('timeout sem subida ou sem descida não bloqueia permanentemente o outro sensor',()=>{
 for(const high of [false,true]){
  const c=new HcSr04Monitor();c.arm(0);if(high)c.edge(0,1,true,100);c.step(30000);assert.equal(c.snapshot(30000).channels[0].status,'TIMEOUT');assert.equal(c.snapshot(30000).channels[0].distanceMm,null);
  assert.equal(c.edge(0,1,false,30001),false);assert.equal(c.arm(100000).sensor,1);
 }
});
test('bordas duplicadas ou fora de ordem são inválidas',()=>{
 const c=new HcSr04Monitor();c.arm(0);assert.equal(c.edge(0,1,false,100),false);assert.equal(c.snapshot(100).channels[0].status,'EDGE_ORDER');
 const other=new HcSr04Monitor();other.arm(0);other.edge(0,1,true,100);assert.equal(other.edge(0,1,true,101),false);assert.equal(other.snapshot(101).channels[0].status,'EDGE_ORDER');
});
test('mínimo/máximo nominais são verificados antes do arredondamento',()=>{
 for(const [width,valid]of [[117,false],[118,true],[23529,true],[23530,false],[0,false]]){
  const c=new HcSr04Monitor(),r=pulse(c,0,width);assert.equal(r.accepted,valid);assert.equal(c.snapshot(r.end).channels[0].status,valid?'WARMING':'OUT_OF_RANGE');
 }
});
test('ruído invalida somente o canal afetado e exige nova janela estável',()=>{
 const {c,now,state}=stable([1000,2000,1200,2000,3000,2000]);assert.equal(state.channels[0].status,'UNSTABLE');assert.equal(state.channels[0].distanceMm,null);assert.equal(state.channels[1].status,'OK');
 let at=(now+OPTIONS.quietUs)>>>0,last;for(const width of [1000,2000,1001,2000,1002]){last=pulse(c,at,width);at=last.next;}assert.equal(c.snapshot(last.end).channels[0].status,'OK');
});
test('leituras vencidas não preservam a última distância como atual',()=>{
 const {c,now}=stable();const s=c.snapshot((now+OPTIONS.staleUs)>>>0);assert.ok(s.channels.every(x=>x.status==='STALE'&&x.distanceMm===null));
});
test('amostras antigas não completam uma mediana nova após pausa',()=>{
 const c=new HcSr04Monitor(),a=pulse(c,0,1000);c.step(a.end+OPTIONS.staleUs);const b=pulse(c,a.end+OPTIONS.staleUs,2000);const d=pulse(c,b.next,1000);assert.equal(c.snapshot(d.end).channels[0].count,1);
});
test('wrap uint32 de micros mantém o comportamento na janela suportada',()=>{
 const wrapped=stable(undefined,0xfffff000).state,normal=stable().state;
 assert.deepEqual(wrapped.channels.map(c=>[c.status,c.distanceMm,c.rawPulseUs]),normal.channels.map(c=>[c.status,c.distanceMm,c.rawPulseUs]));
});
test('relógio regressivo/ambíguo fica indisponível até recriar a instância',()=>{
 const c=new HcSr04Monitor(500);c.arm(500);assert.equal(c.step(499),false);assert.ok(c.snapshot(501).channels.every(x=>x.status==='CLOCK_UNCERTAIN'));assert.equal(c.arm(502),null);
});
test('parâmetros de teste não flexibilizam zona nominal ou intervalo mínimo',()=>{
 for(const options of [{minMm:0},{maxMm:5000},{quietUs:60000},{timeoutUs:0},{spreadMm:NaN},{unexpected:1}])assert.throws(()=>new HcSr04Monitor(0,options));
 for(const args of [[2,1,true,0],[0,null,true,0],[0,1,'true',0]])assert.throws(()=>new HcSr04Monitor().edge(...args));
});
test('saturação de contadores não cria tickets novos por wrap',()=>{
 const c=new HcSr04Monitor();c.ticket=0xffffffff;assert.equal(c.arm(0),null);const other=new HcSr04Monitor();other.sequence=0xfffffffd;assert.equal(other.arm(0),null);
});
test('calibrações e capacidades independentes reutilizam funções MON-HW-1',()=>{
 const {state}=stable(),well=estimatedLevel(state.channels[0],cal()),box=estimatedLevel(state.channels[1],cal({emptyMm:600,fullMm:200,capacityL:40}));
 assert.equal(well.percent,82.5);assert.equal(well.litres,16.5);assert.equal(box.percent,65);assert.equal(box.litres,26);assert.equal(box.source,'SIMULATION');
});
test('calibração ausente ou incompatível com zona mínima não inventa % ou litros',()=>{
 const reading=stable().state.channels[0];assert.equal(estimatedLevel(reading,emptyCalibration()).percent,null);
 const shallow=cal({emptyMm:50,fullMm:10,minMm:5,usefulHeightMm:40});const result=estimatedLevel(reading,shallow);assert.equal(result.reason,'HCSR04_CALIBRATION_RANGE');assert.equal(result.percent,null);
 assert.equal(estimatedLevel({...reading,status:'TIMEOUT'},shallow).reason,'TIMEOUT');
 assert.equal(estimatedLevel(reading,cal({capacityL:null})).litres,null);
});
test('recipiente irregular mantém distinção altura/volume; falha de sensor impede conversão',()=>{
 const c=cal({geometry:'points',points:[{heightMm:0,litres:0},{heightMm:200,litres:4},{heightMm:400,litres:20}]});
 const r={status:'OK',distanceMm:300,rawPulseUs:1765,sampledAtUs:100};assert.equal(estimatedLevel(r,c).percent,50);assert.equal(estimatedLevel(r,c).litres,4);
 for(const status of ['TIMEOUT','UNSTABLE','STALE','NO_READING'])assert.equal(estimatedLevel({...r,status},c).percent,null);
});
test('paridade em CPU AVR: estados de dois canais e relógio comparados com JS',()=>{
 const result=require('../scripts/check-hc-sr04').execute();assert.equal(result.vectors,156);assert.equal(result.groups,7);assert.equal(result.physicalHardware,false);console.log(JSON.stringify(result));
});
test('núcleo puro compartilhado: somente adaptador operacional autorizado o importa',()=>{
 const walk=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);
 // MON-HW-5: implementação movida para src, sem inclusão pelo runtime ativo.
 const isolated=['src/monitoring/hc-sr04-monitor.js','src/monitoring/reservoir-observer.js','firmware/sda/OperationalUltrasonic.h','firmware/sda/src/HcSr04Monitor.h'].map(f=>path.normalize(f));
 for(const file of ['server.js',...walk('src'),...walk('public'),...walk('firmware/sda')].filter(f=>/\.(js|h|ino|html)$/.test(f)&&!isolated.includes(path.normalize(f))))assert.doesNotMatch(fs.readFileSync(file,'utf8'),/hc-sr04-monitor|HcSr04Monitor/);
 const cpp=fs.readFileSync('firmware/sda/src/HcSr04Monitor.h','utf8');assert.doesNotMatch(cpp,/digitalWrite|pinMode|Serial\.|pulseIn|Control\.h|Config\.h/);
 assert.equal(require('../src/protocol').VERSION,1);
});
