'use strict';
// MON-HW-7: compilação e CPU/GPIO/EEPROM/UART exclusivamente virtuais. Sem upload/COM.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const avr=require('avr8js');
const {ReservoirObserver,encodeFixture}=require('../src/monitoring/reservoir-observer');
const {emptyCalibration}=require('../src/monitoring/reservoir-model');
function execute(){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-observer-sketch-'));
 const cli=process.env.ARDUINO_CLI||(process.platform==='win32'?'C:/Program Files/Arduino IDE/resources/app/lib/backend/resources/arduino-cli.exe':'arduino-cli');
 const sketch='firmware/monitoring-readonly';
 const flags='-DMON_TEST_PROFILE=1';
 const build=(name,extra,expect=true)=>{
  const dir=path.join(directory,name);fs.mkdirSync(dir);
  // Arduino copia o sketch para build/sketch. Disponibiliza o MESMO núcleo
  // no caminho relativo esperado, somente no build temporário (sem duplicação no repo).
  const support=path.join(dir,'tests/support');fs.mkdirSync(support,{recursive:true});
  fs.copyFileSync('firmware/sda/src/HcSr04Monitor.h',path.join(support,'HcSr04Monitor.h'));
  const r=cp.spawnSync(cli,['compile','--fqbn','arduino:avr:uno','--build-path',dir,'--build-property','compiler.cpp.extra_flags='+extra,sketch],{encoding:'utf8',timeout:120000});
  if(expect)assert.equal(r.status,0,r.stderr||r.error?.message);
  return {dir,status:r.status,output:r.stdout+'\n'+r.stderr};
 };
 try{
  const compiled=build('valid',flags);
  const missing=build('missing','',false);assert.notEqual(missing.status,0);assert.match(missing.output,/MON_PIN_MAP_REQUIRED/);
  const duplicate=build('duplicate',flags+' -DMON_POCO_ECHO=17',false);assert.notEqual(duplicate.status,0);assert.match(duplicate.output,/MON_DUPLICATE_PIN/);
  const reserved=build('reserved',flags+' -DMON_POCO_TRIG=7',false);assert.notEqual(reserved.status,0);assert.match(reserved.output,/MON_RESERVED_PIN/);
  const hardware=build('hardware','-DMON_HARDWARE_PROFILE=1',false);assert.notEqual(hardware.status,0);assert.match(hardware.output,/MON_HARDWARE_PROFILE_BLOCKED/);
  const mixed=build('mixed',flags+' -DMON_HARDWARE_PROFILE=1',false);assert.notEqual(mixed.status,0);assert.match(mixed.output,/MON_PROFILE_CONFLICT/);
  const disabledTest=build('test-zero','-DMON_TEST_PROFILE=0',false);assert.notEqual(disabledTest.status,0);assert.match(disabledTest.output,/MON_TEST_PROFILE_INVALID/);
  const base=path.join(process.env.LOCALAPPDATA||'','Arduino15/packages/arduino/tools/avr-gcc');
  const versions=fs.readdirSync(base).sort().reverse(),bin=process.env.AVR_BIN||path.join(base,versions[0],'bin');
  const run=(tool,args)=>{const r=cp.spawnSync(path.join(bin,tool+(process.platform==='win32'?'.exe':'')),args,{encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout;};
  const elf=path.join(compiled.dir,'monitoring-readonly.ino.elf'),symbols=run('avr-nm',[elf]);
  const addr=name=>{const m=symbols.match(new RegExp('^([a-f0-9]+) [A-Za-z] '+name+'$','m'));assert.ok(m,name);return parseInt(m[1],16)-0x800000;};
  const sections=run('avr-size',['-A',elf]),size=name=>Number(sections.match(new RegExp('^\\'+name+'\\s+(\\d+)','m'))?.[1]||0);
  const staticRam=size('.data')+size('.bss'),flash=size('.text')+size('.data');
  assert.ok(staticRam<=1200,'SRAM estática excedeu o orçamento de teste');assert.ok(flash<=32256);
  const program=new Uint16Array(16384),bytes=new Uint8Array(program.buffer);
  for(const line of fs.readFileSync(path.join(compiled.dir,'monitoring-readonly.ino.hex'),'utf8').trim().split(/\r?\n/)){
   const n=parseInt(line.slice(1,3),16),at=parseInt(line.slice(3,7),16),type=parseInt(line.slice(7,9),16);if(type===0)for(let i=0;i<n;i++)bytes[at+i]=parseInt(line.slice(9+i*2,11+i*2),16);
  }
  const memory=new avr.EEPROMMemoryBackend(1024),all=[];let stackMin=0x8ff;
  const config=Object.fromEntries([['poco','P_TEST'],['caixa','C_TEST']].map(([id,sensorId])=>[id,{...emptyCalibration(),sensorId,model:'HC-SR04-TEST',orientation:'above_down',minMm:20,maxMm:4000,emptyMm:500,fullMm:100,usefulHeightMm:400,capacityL:20,geometry:'constant'}]));
  let hostNow=0;
  const receiver=new ReservoirObserver({deviceId:'MON_TEST',sensorIds:['P_TEST','C_TEST'],config,clock:()=>hostNow});
  function simulate(seconds,withSensors=true){
   const cpu=new avr.CPU(program.slice()),clock=new avr.AVRClock(cpu,16000000);new avr.AVREEPROM(cpu,memory);
   new avr.AVRTimer(cpu,avr.timer0Config);new avr.AVRTimer(cpu,avr.timer1Config);new avr.AVRTimer(cpu,avr.timer2Config);new avr.AVRWatchdog(cpu,avr.watchdogConfig,clock);
   const b=new avr.AVRIOPort(cpu,avr.portBConfig),c=new avr.AVRIOPort(cpu,avr.portCConfig),d=new avr.AVRIOPort(cpu,avr.portDConfig),uart=new avr.AVRUSART(cpu,avr.usart0Config,16000000);
   const previous=[false,false],counts=[0,0],frames=[],observations=[];let boot=null,writeViolation=false,rxDisabled=true,spReady=false;
   c.setPin(1,false);c.setPin(4,false);
   c.addListener(value=>{const ddr=cpu.data[avr.portCConfig.DDR];for(let id=0;id<2;id++){
    const mask=1<<(id?2:3),high=!!(value&mask);
    if(previous[id]&&!high&&(ddr&mask)){
     const n=counts[id]++,width=id?2000:n===3?null:n===4?100:n===5?35000:n===7?1800:1000;
     if(withSensors&&width!==null){const pin=id?1:4;cpu.addClockEvent(()=>c.setPin(pin,true),400*16);cpu.addClockEvent(()=>c.setPin(pin,false),(400+width)*16);}
    }previous[id]=high;
   }});
   const guard=()=>{if((cpu.data[avr.portDConfig.DDR]|cpu.data[avr.portDConfig.PORT])&0xfc)writeViolation=true;};d.addListener(guard);b.addListener(()=>{if(cpu.data[avr.portBConfig.DDR]|cpu.data[avr.portBConfig.PORT])writeViolation=true;});
   const hostBase=hostNow;
   uart.onLineTransmit=line=>{
    const msg=JSON.parse(line);if(msg.namespace==='HYDRA_MON_INFO'){
     assert.equal(msg.build,'MON-HW-7');assert.equal(msg.source,'TEST');assert.equal(require('../src/monitoring/observer-identity').encodeAnnouncement(msg).trim(),line.trim(),'Anúncio C++/Node divergente');boot=msg;hostNow=hostBase;assert.equal(receiver.connect({session:msg.session,boot:msg.boot,controllerUs:0}),true);
    }else{
     assert.ok(boot);hostNow=hostBase+cpu.cycles/16000+50;
     assert.equal(encodeFixture(msg).trim(),line.trim(),'Bytes/checksum C++ divergem do encoder Node');
     const result=receiver.receive(line+'\n');assert.equal(result.accepted,true,JSON.stringify(result)+' '+line);frames.push(msg);
     observations.push(receiver.snapshot());
    }
    rxDisabled=rxDisabled&&!uart.rxEnable;
   };
   while(cpu.cycles<seconds*16000000){avr.avrInstruction(cpu);cpu.tick();const sp=cpu.data[0x5d]|cpu.data[0x5e]<<8;if(sp===0x8ff)spReady=true;if(spReady)stackMin=Math.min(stackMin,sp);}
   guard();assert.equal(writeViolation,false);assert.equal(rxDisabled,true);assert.ok(stackMin>addr('__bss_end')+80,'Margem observada de pilha insuficiente');
   const result={boot,frames,observations,distances:[cpu.data[addr('monTestDistance')]|cpu.data[addr('monTestDistance')+1]<<8,cpu.data[addr('monTestDistance')+2]|cpu.data[addr('monTestDistance')+3]<<8],statuses:[...cpu.data.slice(addr('monTestStatus'),addr('monTestStatus')+2)]};all.push(result);return result;
  }
  const first=simulate(2.8);assert.ok(first.frames.length>=12);assert.ok(first.frames.some(m=>m.channel===0&&m.pulseUs===null));assert.ok(first.frames.some(m=>m.channel===0&&m.pulseUs!==null&&m.pulseUs<118));
  assert.ok(first.observations.some(s=>s.reservoirs.poco.valid));assert.ok(first.observations.some(s=>s.reservoirs.caixa.valid));assert.ok(first.observations.some(s=>s.reservoirs.poco.reason==='TIMEOUT'));assert.ok(first.observations.some(s=>s.reservoirs.poco.reason==='OUT_OF_RANGE'));
  assert.ok(first.observations.some(s=>s.reservoirs.poco.reason==='UNSTABLE'));
  assert.deepEqual(first.statuses,[2,2]);assert.ok(first.distances[0]>=165&&first.distances[0]<=175);assert.ok(first.distances[1]>=335&&first.distances[1]<=345);
  assert.ok(first.observations.some(s=>s.reservoirs.poco.distanceMm>=165&&s.reservoirs.poco.distanceMm<=175));
  for(const [i,m]of first.frames.entries()){assert.equal(m.sequence,i);assert.equal(m.channel,i%2);assert.equal(require('../src/protocol').VERSION,1);assert.throws(()=>require('../src/protocol').decode(JSON.stringify(m)+'\n',{command:true}));}
  hostNow+=100;receiver.disconnect();const second=simulate(1.0);assert.equal(second.boot.boot,first.boot.boot+1);assert.notEqual(second.boot.session,first.boot.session);assert.equal(second.frames[0].sequence,0);
  assert.equal(receiver.receive(encodeFixture(first.frames[0])).reason,'IDENTITY_OR_SESSION','Sessão antiga deve ser recusada');
  const corrupted={...second.frames.at(-1)};corrupted.pulseUs=(corrupted.pulseUs??0)+1;assert.equal(receiver.receive(JSON.stringify(corrupted)+'\n').reason,'INTEGRITY');
  // Corrupção da época: não anunciar sessão nem observar com identidade incerta.
  memory.memory[0]^=1;receiver.disconnect();hostNow+=100;const corrupt=simulate(.25,false);assert.equal(corrupt.boot,null);assert.equal(corrupt.frames.length,0);
  // Auxiliar C++ puro: falhas do boot e SHA-256 contra vetores independentes Node.
  const auxElf=path.join(directory,'aux.elf'),auxBin=path.join(directory,'aux.bin');
  run('avr-g++',['-std=gnu++11','-Os','-mmcu=atmega328p','-fno-exceptions','-fno-rtti','firmware/tests/observer_aux_tests.cpp','-o',auxElf]);run('avr-objcopy',['-O','binary',auxElf,auxBin]);
  const auxSymbols=run('avr-nm',[auxElf]),auxAddr=name=>parseInt(auxSymbols.match(new RegExp('^([a-f0-9]+) [A-Za-z] '+name+'$','m'))[1],16)-0x800000;
  const auxProgram=new Uint16Array(16384);new Uint8Array(auxProgram.buffer).set(fs.readFileSync(auxBin));const auxCpu=new avr.CPU(auxProgram);
  const vectors=['','abc','a'.repeat(55),'a'.repeat(56),'a'.repeat(64),'a'.repeat(1000)];let hashes=0;
  const readyAt=auxAddr('obsAuxReady'),hashAt=auxAddr('obsAuxHash'),doneAt=auxAddr('obsAuxDone');
  for(let i=0;i<30000000;i++){avr.avrInstruction(auxCpu);auxCpu.tick();if(auxCpu.data[readyAt]){
   const hex=Buffer.from(auxCpu.data.slice(hashAt,hashAt+64)).toString();assert.equal(hex,require('node:crypto').createHash('sha256').update(vectors[hashes++]).digest('hex'));auxCpu.data[readyAt]=0;
  }if(auxCpu.data[doneAt])break;}
  assert.equal(hashes,6);assert.deepEqual([...auxCpu.data.slice(auxAddr('obsAuxChecks'),auxAddr('obsAuxChecks')+8)],Array(8).fill(1));
  return {compiled:true,flashBytes:flash,staticRamBytes:staticRam,stackBytesObserved:0x8ff-stackMin,stackGapBytesObserved:stackMin-addr('__bss_end'),firstFrames:first.frames.length,secondFrames:second.frames.length,bootEpochs:[first.boot.boot,second.boot.boot],negativeBuilds:6,shaVectors:hashes,bootFaultChecks:8,physicalHardware:false,compileOutput:compiled.output.trim()};
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
}
module.exports={execute};if(require.main===module)console.log(JSON.stringify(execute(),null,2));
