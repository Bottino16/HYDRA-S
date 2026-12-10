'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {CPU,avrInstruction}=require('avr8js');
const {IsolatedController}=require('../test/support/aut2-controller');
const good=(now,extra={})=>({floats:[true,true,false,true,false],validFloats:31,soil:10,boxPercent:50,soilValid:true,ultraValid:true,dhtValid:true,floatAt:now,soilAt:now,ultraAt:now,dhtAt:now,...extra});
function bytes(c,ok){const s=c.snapshot(),b=[Number(ok),['UNKNOWN','SUSPENDED','ENABLED'].indexOf(s.policy),s.mode==='AUTO'?0:1,s.pumps.reduce((n,p,i)=>n+(p?1<<i:0),0),s.requested.reduce((n,p,i)=>n+(p?1<<i:0),0),s.alerts&255,s.alerts>>8,...s.reasons,Number(s.connected)];for(const n of [s.revision,s.sequence])for(let i=0;i<4;i++)b.push((n>>>(i*8))&255);return b;}
function toolDirectory(){
 if(process.env.AVR_BIN)return process.env.AVR_BIN;
 const base=path.join(process.env.LOCALAPPDATA||'','Arduino15/packages/arduino/tools/avr-gcc');
 if(fs.existsSync(base)){const versions=fs.readdirSync(base).sort().reverse();if(versions.length)return path.join(base,versions[0],'bin');}
 throw new Error('Toolchain AVR ausente; paridade C++ não executada. Nenhuma instalação automática.');
}
function execute(){
 const directory=path.resolve('.data/aut2b-parity');fs.mkdirSync(directory,{recursive:true});
 const expected=[];
 for(let mask=0;mask<32;mask++)for(let valid=0;valid<32;valid++)for(let id=1;id<=3;id++){
  const floats=Array.from({length:5},(_,i)=>!!(mask&(1<<i))),s=good(5000,{floats,validFloats:valid,boxPercent:floats[4]?100:floats[3]?50:0}),c=new IsolatedController();c.connect(1,1,1,5000);
  expected.push(bytes(c,c.manual(true,1,1,0,1,id,true,4000,s,5000)));
 }
 const groups=[
  [['connect',5000,[1,1,1]],['resume',5000,[true,1,1,1,1,1]],['tick',5000,[]],['suspend',5001,[true,1,1,2,2]],['restart',5002,[]],['tick',10002,[]],['resume',10002,[true,1,1,3,3,1]]],
  [['connect',5000,[1,1,1]],['resume',5000,[true,1,1,0xffffffff,1,1]],['manual',5000,[true,1,1,0,0xffffffff,3,true,4000]],['suspend',5000,[true,1,1,0xffffffff,0xffffffff]],['manual',5001,[true,1,1,0xffffffff,0xffffffff,3,true,4000]]],
  [['connect',5000,[1,1,1]],['manual',5000,[true,1,1,0,1,1,true,4000]],['manual',5000,[true,1,1,0,2,2,true,4000]],['suspend',5001,[true,1,1,1,3]],['tick',8000,[]],['manual',8001,[true,1,1,0,4,3,true,4000]],['manual',35001,[true,1,1,1,4,3,true,4000]]],
  [['connect',5000,[1,1,1]],['resume',5000,[false,1,1,1,1,1]],['resume',5000,[true,1,1,1,1,1]],['tick',5000,[]],['suspend',5001,[true,1,1,2,2]],['resume',5002,[true,1,1,1,1,1]],['resume',5002,[true,1,1,3,3,1]],['tick',5002,[]],['tick',15002,[]],['heartbeat',15002,[1,1]],['connect',15003,[1,2,1]],['manual',15003,[true,1,1,3,4,3,true,4000]]],
  [['connect',5000,[1,1,1]],['manual',5000,[true,1,1,0,1,3,true,1000]],['tick',6000,[]],['manual',6001,[true,1,1,0,2,3,true,1000]],['disconnect',6002,[]],['tick',7000,[]]],
  [['tick',5000,[]],['resume',5000,[true,1,1,1,1,1]],['connect',5001,[1,1,1]],['resume',5001,[true,1,1,1,1,1],{dhtValid:false}],['manual',5001,[true,1,1,0,1,3,true,4000],{soil:40}],['tick',5002,[]]],
  [['connect',5000,[1,1,1]],['manual',5000,[true,1,1,0,1,1,true,120000]],['heartbeat',14000,[1,1]],['tick',14000,[]],['heartbeat',23000,[1,1]],['tick',23000,[]]],
 ];
 for(let id=1;id<=3;id++){
  const end=5000+[120000,120000,60000][id-1],ops=[['connect',5000,[1,1,1]],['manual',5000,[true,1,1,0,1,id,true,end-5000]]];
  for(let now=14000;now<end;now+=9000)ops.push(['heartbeat',now,[1,1]],['tick',now,[]]);
  ops.push(['heartbeat',end,[1,1]],['tick',end,[]],['manual',end+1,[true,1,1,0,2,id,true,4000]]);groups.push(ops);
 }
 const bootWrap=[['connect',904,[1,1,1]],['resume',904,[true,1,1,1,1,1]],['tick',904,[]],['suspend',905,[true,1,1,2,2]]];bootWrap.bootAt=0xfffff000;groups.push(bootWrap);
 for(let id=1;id<=3;id++){
  const start=0xfffffff0,duration=[120000,120000,60000][id-1],raw=offset=>(start+offset)>>>0;
  const ops=[['connect',start,[1,1,1]],['manual',start,[true,1,1,0,1,id,true,duration]]];ops.bootAt=(start-6000)>>>0;
  for(let offset=9000;offset<duration;offset+=9000)ops.push(['heartbeat',raw(offset),[1,1]],['tick',raw(offset),[]]);
  ops.push(['heartbeat',raw(duration),[1,1]],['tick',raw(duration),[]],['manual',raw(duration+1),[true,1,1,0,2,id,true,4000]]);
  for(let offset=duration+9000;offset<duration+30000;offset+=9000)ops.push(['heartbeat',raw(offset),[1,1]],['tick',raw(offset),[]]);
  ops.push(['heartbeat',raw(duration+30000),[1,1]],['manual',raw(duration+30000),[true,1,1,0,3,id,true,4000]]);
  groups.push(ops);
 }
 const source=[];
 for(const operations of groups){let c=new IsolatedController(operations.bootAt??0);source.push(`{ Aut2::Controller c(${operations.bootAt??0}UL); Sda::Input s; bool ok;`);
  for(const [op,now,args,extra={}] of operations){
   const input=good(now,extra);let ok=true;
   if(op==='restart')c=new IsolatedController(now);else if(['manual','resume'].includes(op))ok=c[op](...args,input,now);else if(op==='tick')c.tick(input,now);else {const result=c[op](...args,now);if(result!==undefined)ok=result;}
   expected.push(bytes(c,ok));
   source.push(`s=good(${now}UL);`);
   for(const [key,value] of Object.entries(extra))source.push(`s.${key}=${typeof value==='boolean'?String(value):value+'UL'};`);
   const parameters=args.map(v=>typeof v==='boolean'?String(v):v+'UL');
   if(['manual','resume','tick'].includes(op))parameters.push('s');parameters.push(now+'UL');
   source.push(op==='restart'?`c=Aut2::Controller(${now}UL);ok=true;`:['tick','disconnect'].includes(op)?`c.${op}(${parameters.join(',')});ok=true;`:`ok=c.${op}(${parameters.join(',')});`);
   source.push('emit(c,ok);');
  }source.push('}');
 }
 fs.writeFileSync(path.join(directory,'aut2-scenarios.inc'),source.join('\n'));
 const elf=path.join(directory,'tests.elf'),bin=path.join(directory,'tests.bin');
 function run(name,args){const result=cp.spawnSync(path.join(toolDirectory(),name+(process.platform==='win32'?'.exe':'')),args,{encoding:'utf8'});if(result.status!==0)throw new Error(result.stderr||result.error?.message||'AVR falhou');return result.stdout;}
 run('avr-g++',['-std=gnu++11','-Os','-mmcu=atmega328p','-fno-exceptions','-fno-rtti','-I',directory,'firmware/tests/aut2_tests.cpp','-o',elf]);
 run('avr-objcopy',['-O','binary',elf,bin]);const symbols=run('avr-nm',[elf]);
 const address=name=>{const m=symbols.match(new RegExp('^([0-9a-f]+) [A-Za-z] '+name+'$','m'));assert.ok(m,'Símbolo '+name);return parseInt(m[1],16)-0x800000;};
 const programBytes=fs.readFileSync(bin);assert.ok(programBytes.length<=32768,'Flash excedida');
 const program=new Uint16Array(16384);new Uint8Array(program.buffer).set(programBytes);const cpu=new CPU(program);
 const ready=address('aut2Ready'),done=address('aut2Done'),mail=address('aut2Mailbox');let vectors=0;
 for(let instructions=0;instructions<150000000;instructions++){
  avrInstruction(cpu);cpu.tick();
  if(cpu.data[ready]){assert.deepEqual([...cpu.data.slice(mail,mail+19)],expected[vectors],'Divergência no vetor '+vectors);vectors++;cpu.data[ready]=0;}
  if(cpu.data[done]){assert.equal(vectors,expected.length);return {vectors,matrix:3072,scenarioSteps:vectors-3072,flashBytes:programBytes.length,execution:'ATmega328P emulado; sem serial física'};}
 }
 throw new Error('Emulação excedeu o orçamento de instruções; não declarada aprovada.');
}
if(require.main===module){try{console.log(JSON.stringify(execute(),null,2));}catch(error){console.error(error);process.exitCode=1;}}
module.exports={execute};
