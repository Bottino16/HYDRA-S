'use strict';
// Sem Arduino CLI, enumeração serial ou upload. Somente compilador AVR e CPU virtual.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {CPU,avrInstruction}=require('avr8js');const {HcSr04Monitor}=require('../test/support/hc-sr04-monitor');
function scenarios(){
 const groups=[];
 function cycles(pulses,boot=0){let now=boot,ticket=0;const ops=[];for(const pulse of pulses){
  const id=ticket%2;ticket++;ops.push(['arm',now,[]],['edge',(now+100)>>>0,[id,ticket,true]],['edge',(now+100+pulse)>>>0,[id,ticket,false]]);
  now=(now+100+pulse)>>>0;ops.push(['arm',(now+69999)>>>0,[]]);now=(now+70000)>>>0;
 }ops.push(['step',(now+1000000)>>>0,[]]);return {boot,ops};}
 groups.push(cycles([1000,2000,1010,2010,1020,2020,1030,2030]));
 groups.push(cycles([1000,2000,1200,2000,3000,2000,1000,2000,1001,2000,1002,2000]));
 groups.push(cycles([117,23530,118,23529,118,23529,118,23529]));
 groups.push(cycles([1000,2000,1001,2001,1002,2002],0xfffff000));
 groups.push({boot:0,ops:[['arm',0,[]],['edge',100,[1,1,true]],['edge',101,[0,99,true]],['step',29999,[]],['step',30000,[]],['edge',30001,[0,1,false]],['arm',99999,[]],['arm',100000,[]],['edge',100100,[1,2,false]]]});
 groups.push({boot:0,ops:[['arm',0,[]],['edge',100,[0,1,true]],['edge',101,[0,1,true]],['step',102,[]]]});
 groups.push({boot:300,ops:[['arm',300,[]],['step',299,[]],['arm',301,[]]]});
 return groups;
}
function bytes(state,outcome){const b=Buffer.alloc(40);for(const [i,c]of state.channels.entries()){
 const at=i*16;b[at]=c.statusCode;b[at+1]=c.count;b.writeUInt16LE(c.distanceMm??0,at+2);b.writeUInt32LE(c.rawPulseUs??0,at+4);b.writeUInt32LE(c.sampledAtUs,at+8);b.writeUInt32LE(c.sequence,at+12);
 }b[32]=state.active+1;b[33]=state.phase;b[34]=Number(state.healthy);b.writeUInt32LE(state.ticket,35);b[39]=outcome;return [...b];}
function execute(){
 const source=[],expected=[];
 for(const group of scenarios()){
  const c=new HcSr04Monitor(group.boot);source.push(`{MonHc::Monitor c(${group.boot}UL);uint8_t result;`);
  for(const [op,now,args]of group.ops){let outcome=c[op](...args,now);if(op==='arm')outcome=outcome?outcome.sensor+1:0;else outcome=Number(outcome);
   expected.push(bytes(c.snapshot(now),outcome));const params=[...args,now].map(v=>typeof v==='boolean'?String(v):v+'UL').join(',');
   source.push(op==='arm'?`{int8_t id=c.arm(${now}UL);result=id+1;}`:`result=c.${op}(${params});`);source.push('emit(c,result);');
  }source.push('}');
 }
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-hc-sr04-'));
 try{
  const base=path.join(process.env.LOCALAPPDATA||'','Arduino15/packages/arduino/tools/avr-gcc');const versions=fs.existsSync(base)?fs.readdirSync(base).sort().reverse():[];
  const tools=process.env.AVR_BIN||(versions[0]&&path.join(base,versions[0],'bin'));assert.ok(tools,'Compilador AVR ausente: paridade não executada; sem instalação automática.');
  const run=(name,args)=>{const r=cp.spawnSync(path.join(tools,name+(process.platform==='win32'?'.exe':'')),args,{encoding:'utf8'});assert.equal(r.status,0,r.stderr||r.error?.message);return r.stdout;};
  fs.writeFileSync(path.join(directory,'hc-scenarios.inc'),source.join('\n'));const elf=path.join(directory,'test.elf'),bin=path.join(directory,'test.bin');
  run('avr-g++',['-std=gnu++11','-Os','-mmcu=atmega328p','-fno-exceptions','-fno-rtti','-I',directory,'firmware/tests/hc_sr04_tests.cpp','-o',elf]);
  run('avr-objcopy',['-O','binary',elf,bin]);const symbols=run('avr-nm',[elf]);
  const address=name=>{const m=symbols.match(new RegExp('^([0-9a-f]+) [A-Za-z] '+name+'$','m'));assert.ok(m,name);return parseInt(m[1],16)-0x800000;};
  const programBytes=fs.readFileSync(bin);assert.ok(programBytes.length<=32768);const program=new Uint16Array(16384);new Uint8Array(program.buffer).set(programBytes);const cpu=new CPU(program);
  const ready=address('hcReady'),done=address('hcDone'),mail=address('hcMailbox');let count=0;
  for(let i=0;i<100000000;i++){avrInstruction(cpu);cpu.tick();if(cpu.data[ready]){assert.deepEqual([...cpu.data.slice(mail,mail+40)],expected[count],'Vetor HC-SR04 '+count);count++;cpu.data[ready]=0;}
   if(cpu.data[done]){assert.equal(count,expected.length);const size=address('hcObjectBytes');return {vectors:count,groups:scenarios().length,harnessFlashBytes:programBytes.length,coreObjectBytes:cpu.data[size]|cpu.data[size+1]<<8,physicalHardware:false};}
  }throw new Error('Emulação excedeu o limite de instruções');
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
}
if(require.main===module)console.log(JSON.stringify(execute(),null,2));module.exports={execute,scenarios};
