// Executa o binário COMPLETO do sketch em CPU/ADC/UART/GPIO virtuais. Não abre porta física.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const avr=require('avr8js');const {encode,decode}=require('../src/protocol');
const cli=process.env.ARDUINO_CLI||(process.platform==='win32'?'C:/Program Files/Arduino IDE/resources/app/lib/backend/resources/arduino-cli.exe':'arduino-cli');
const integrated=process.env.FIRMWARE_INTEGRATED_TEST==='true';
const build=path.resolve(integrated?'.data/firmware-integrated-build':process.env.FIRMWARE_DIAGNOSTIC==='true'?'.data/firmware-diagnostic-build':'.data/firmware-build');fs.mkdirSync(build,{recursive:true});
const twoPumpTest=process.env.FIRMWARE_TWO_PUMP_TEST==='true';
const diagnostic=process.env.FIRMWARE_DIAGNOSTIC==='true';
const candidate=integrated||diagnostic||process.env.FIRMWARE_CANDIDATE_TEST==='true';
const polarity=integrated||diagnostic?'1':process.env.FIRMWARE_TEST_RELAY_ACTIVE_LOW;
if(candidate&&!['0','1'].includes(polarity))throw Error('Defina FIRMWARE_TEST_RELAY_ACTIVE_LOW=0 ou 1 como polaridade FICTICIA.');
const dualTest=candidate||process.env.FIRMWARE_DUAL_TEST==='true',realFloatsTest=candidate||process.env.FIRMWARE_REAL_FLOATS_TEST==='true';
const integratedProfile=require('../test/fixtures/integrated-profile')();
if(integrated)integratedProfile.baudRate=Number(process.env.FIRMWARE_INTEGRATED_BAUD||9600);
const flags=integrated?require('./prepare-operational-firmware').prepare(integratedProfile,'.data/firmware-integrated-config',{test:true}).flags.join(' '):[diagnostic&&'-DHYDRA_PHYSICAL_DIAGNOSTIC=1',twoPumpTest&&'-DHYDRA_TWO_PUMP_TEST=1',!diagnostic&&candidate&&'-DHYDRA_CANDIDATE_TEST=1',!diagnostic&&candidate&&'-DHYDRA_TEST_RELAY_ACTIVE_LOW='+polarity,!candidate&&dualTest&&'-DHYDRA_DUAL_TEST=1',!diagnostic&&realFloatsTest&&'-DHYDRA_REAL_FLOATS_TEST=1'].filter(Boolean).join(' ');
const compile=cp.spawnSync(cli,['compile','--fqbn','arduino:avr:uno',...(flags?['--build-property','compiler.cpp.extra_flags='+flags]:[]),'--build-path',build,'firmware/sda'],{encoding:'utf8'});
if(compile.status!==0)throw new Error(compile.stderr||compile.error?.message||'Compilação falhou.');console.log(compile.stdout.trim());
const hex=fs.readFileSync(path.join(build,'sda.ino.hex'),'utf8'),program=new Uint16Array(16384),bytes=new Uint8Array(program.buffer);
for(const line of hex.trim().split(/\r?\n/)){const size=parseInt(line.slice(1,3),16),at=parseInt(line.slice(3,7),16),type=parseInt(line.slice(7,9),16);if(type===0)for(let i=0;i<size;i++)bytes[at+i]=parseInt(line.slice(9+i*2,11+i*2),16);}
const cpu=new avr.CPU(program),clock=new avr.AVRClock(cpu,16000000);
new avr.AVRWatchdog(cpu,avr.watchdogConfig,clock);new avr.AVRTimer(cpu,avr.timer0Config);new avr.AVRTimer(cpu,avr.timer1Config);new avr.AVRTimer(cpu,avr.timer2Config);
const b=new avr.AVRIOPort(cpu,avr.portBConfig),c=new avr.AVRIOPort(cpu,avr.portCConfig),d=new avr.AVRIOPort(cpu,avr.portDConfig);
const adc=new avr.AVRADC(cpu,avr.adcConfig);adc.channelValues[0]=700/1023*5;
const uart=new avr.AVRUSART(cpu,avr.usart0Config,16000000);const frames=[],queue=[];
// avr8js 0.21.1 limpa RXC ao escrever UCSRB com RXEN já ativo (inclusive ao
// desligar UDRIE do TX), perdendo bytes concorrentes artificialmente. Preservar
// RXC nesse caso; desabilitar RX continua respeitando o comportamento do modelo.
const uartControlWrite=cpu.writeHooks[avr.usart0Config.UCSRB];
cpu.writeHooks[avr.usart0Config.UCSRB]=(value,old)=>{const pending=cpu.data[avr.usart0Config.UCSRA]&128;const handled=uartControlWrite(value,old);if(pending&&(value&16)&&(old&16))cpu.setInterruptFlag(uart.RXC);return handled;};
function send(line){queue.push(...Buffer.from(line));}
let lastReceive=-100000; // Espaça recepção e leitura da UART, como uma linha 9600 baud real.
const later=(us,callback)=>cpu.addClockEvent(callback,Math.round(us*16));
const dhtBit=candidate?1:3,relayPins=integrated?[10,12,11]:candidate?[11,12,13]:[7,5,4],relayOn=candidate?Number(polarity==='0'):0;
function port(pin){return pin<8?d:pin<14?b:c;}function bit(pin){return pin<8?pin:pin<14?pin-8:pin-14;}
const wellTrig=candidate?4:17,wellEcho=candidate?5:18,boxTrig=candidate?6:16,boxEcho=candidate?7:15;
d.setPin(2,false);d.setPin(3,false);if(!candidate){b.setPin(0,false);b.setPin(1,false);b.setPin(2,false);}b.setPin(dhtBit,true);port(boxEcho).setPin(bit(boxEcho),false);if(dualTest)port(wellEcho).setPin(bit(wellEcho),false);
let previousDdr=0,previousTrig=false,previousWell=false,echoWidth=700,irrigationSeen=false,earlyStart=false,dhtRespond=true,echoRespond=true,minSp=2303,relayOutputSeen=false;
b.addListener(value=>{
 const ddr=cpu.data[avr.portBConfig.DDR],dhtOutput=!!(ddr&(1<<dhtBit)),wasOutput=!!(previousDdr&(1<<dhtBit));previousDdr=ddr;
 if(wasOutput&&!dhtOutput&&dhtRespond){
  const values=[68,0,29,5,102];let at=30;later(at,()=>b.setPin(dhtBit,false));at+=80;later(at,()=>b.setPin(dhtBit,true));at+=80;later(at,()=>b.setPin(dhtBit,false));
  for(const value of values)for(let bit=7;bit>=0;bit--){at+=50;later(at,()=>b.setPin(dhtBit,true));at+=(value&(1<<bit))?70:26;later(at,()=>b.setPin(dhtBit,false));}
  later(at+50,()=>b.setPin(dhtBit,true));
 }
 });
port(boxTrig).addListener(value=>{
 const config=candidate?avr.portDConfig:avr.portCConfig;
 if(dualTest){const well=!!(value&(1<<bit(wellTrig)));assert.ok(!(well&&(value&(1<<bit(boxTrig)))),'Os sensores não podem emitir juntos.');if(previousWell&&!well){later(200,()=>port(wellEcho).setPin(bit(wellEcho),true));later(1200,()=>port(wellEcho).setPin(bit(wellEcho),false));}previousWell=well;}
 const ddr=cpu.data[config.DDR],trig=!!(value&(1<<bit(boxTrig)));
 if(previousTrig&&!trig&&(ddr&(1<<bit(boxTrig)))&&echoRespond){const width=echoWidth;later(200,()=>port(boxEcho).setPin(bit(boxEcho),true));later(200+width,()=>port(boxEcho).setPin(bit(boxEcho),false));}previousTrig=trig;
});
port(relayPins[0]).addListener(value=>{const ddr=cpu.data[(candidate?avr.portBConfig:avr.portDConfig).DDR];for(const pin of relayPins)if((ddr&(1<<bit(pin)))&&Number(!!(value&(1<<bit(pin))))===relayOn){if(cpu.cycles<5*16000000)earlyStart=true;if(pin===relayPins[2])irrigationSeen=true;}});
const ackTimes=new Map();uart.onLineTransmit=line=>{try{const f=decode(line);frames.push(f);if(f.data.type==='ack')ackTimes.set(f.data.cmd,cpu.cycles/16000);}catch(e){throw Error(e.message+' [SP mínimo='+minSp+', quadro='+line+']');}};
let stage=0;
const integratedCommands=[[700,1,{cmd:'heartbeat'}],[1100,2,{cmd:'setMode',mode:'MANUAL'}],[2300,3,{cmd:'heartbeat'}],[5300,4,{cmd:'pump',id:1,on:true,ms:10000}],[7600,5,{cmd:'pump',id:2,on:true,ms:10000}],[8100,6,{cmd:'pump',id:2,on:false}],[10000,8,{cmd:'pump',id:3,on:true,ms:10000}],[10600,9,{cmd:'pump',id:3,on:false}],[8700,7,{cmd:'heartbeat'}],[12000,10,{cmd:'pump',id:1,on:true,ms:1000}],[13000,11,{cmd:'pump',id:2,on:true,ms:1000}],[14000,12,{cmd:'heartbeat'}],[15000,13,{cmd:'pump',id:3,on:true,ms:1000}]].sort((a,b)=>a[0]-b[0]);
let integratedStage=0;const observedPumps=new Set();let b1MaxStopped=false;
if(integrated){d.setPin(2,true);d.setPin(3,true);b.setPin(0,false);}
while(cpu.cycles<17*16000000){
 const ms=cpu.cycles/16000;
 if(integrated){
  if(integratedStage<integratedCommands.length&&ms>integratedCommands[integratedStage][0]){const [,seq,cmd]=integratedCommands[integratedStage++];send(encode(seq,cmd));}
  if(ms>5900)d.setPin(2,false);
  if(ms>11500){echoRespond=false;dhtRespond=false;b.setPin(0,true);}
 }else{
 if(stage===0&&ms>700){send(encode(1,{cmd:'heartbeat'}));stage++;}
 if(stage===1&&ms>1100){send(encode(2,{cmd:'setMode',mode:'MANUAL'}));stage++;}
 if(stage===2&&ms>5300){send(encode(3,{cmd:'pump',id:3,on:true,ms:4000}));stage++;}
 if(stage===3&&ms>5750){if(!candidate)b.setPin(1,true);else{d.setPin(2,true);d.setPin(3,true);}echoWidth=1160;stage++;}
 if(stage===4&&ms>6100){send(encode(4,{cmd:'pump',id:1,on:true}).replace('"id":1','"id":2'));stage++;}
 if(stage===5&&ms>6800){dhtRespond=false;echoRespond=false;stage++;}
 if(candidate&&stage===6&&ms>8000){send(encode(5,{cmd:'pump',id:1,on:true,ms:1000}));stage++;}
 if(candidate&&stage===7&&ms>9000){send(encode(6,{cmd:'pump',id:2,on:true,ms:1000}));stage++;}
 if(candidate&&stage===8&&ms>10000){send(encode(7,{cmd:'pump',id:2,on:false}));stage++;}
 if(diagnostic&&stage===9&&ms>11000){send(encode(8,{cmd:'setMode',mode:'AUTO'}));stage++;}
 }
 if(queue.length&&!uart.rxBusy&&cpu.cycles-lastReceive>(diagnostic||integrated&&integratedProfile.baudRate===115200?1400:18000)&&uart.rxEnable){uart.writeByte(queue.shift());lastReceive=cpu.cycles;}
 avr.avrInstruction(cpu);cpu.tick();if(diagnostic&&(cpu.data[avr.portBConfig.DDR]&56))relayOutputSeen=true;const sp=cpu.data[0x5d]|cpu.data[0x5e]<<8;if(sp>=256)minSp=Math.min(minSp,sp);
 if(integrated){for(let i=0;i<3;i++)if(ms>5000&&((cpu.data[avr.portBConfig.PORT]>>bit(relayPins[i]))&1)===0)observedPumps.add(i+1);if(ms>6100&&ms<6400&&cpu.data[avr.portBConfig.PORT]&(1<<bit(relayPins[0])))b1MaxStopped=true;}
}
const states=frames.filter(f=>f.data.type===(diagnostic?'diagnostic':'state')).map(f=>f.data),acks=frames.filter(f=>f.data.type===(diagnostic?'diagnostic_ack':'ack')).map(f=>f.data);
if(process.env.FIRMWARE_DEBUG)console.log(JSON.stringify({frames,ddr:cpu.data[avr.portDConfig.DDR],port:cpu.data[avr.portDConfig.PORT]},null,2));
if(integrated){
 const staticRam=Number(compile.stdout.match(/Global variables use (\d+)/)?.[1]),stackGap=minSp-(256+staticRam);
 assert.ok(stackGap>=128,'Margem RAM integrada insuficiente: '+stackGap);
 assert.deepEqual([...observedPumps].sort(),[1,2,3]);assert.ok(b1MaxStopped);
 for(const id of [4,5,8])assert.ok(acks.some(a=>a.cmd===id&&a.ok&&a.pumps[({4:0,5:1,8:2})[id]]),'ON com ACK ausente: '+id);
 for(const id of [6,9])assert.ok(acks.some(a=>a.cmd===id&&a.ok&&!a.pumps[id===6?1:2]),'OFF com ACK ausente: '+id);
 const maxStopAckMs=Math.max(ackTimes.get(6)-8100,ackTimes.get(9)-10600);assert.ok(maxStopAckMs<1000,'ACK de parada virtual excedeu 1 s: '+maxStopAckMs);
 for(const id of [10,11,13])assert.ok(acks.some(a=>a.cmd===id&&!a.ok),'Proteção não bloqueou: '+id);
 assert.ok(states.some(s=>s.temperatura===29.5&&s.umidade_ar===68&&s.poco_mm!==null&&s.caixa_mm!==null));assert.ok(states.every(s=>s.modo==='MANUAL'));assert.ok(states.at(-1).pumps.every(p=>!p));assert.equal(states.at(-1).caixa_mm,null);assert.equal(states.at(-1).temperatura,null);
 assert.ok(frames.some(f=>f.data.profile==='UNO_3P_2F_INTEGRATED'&&f.data.testOnly&&/^[a-f0-9]{64}$/.test(f.data.configHash)));assert.ok(Math.abs(uart.baudRate-integratedProfile.baudRate)/integratedProfile.baudRate<0.03,'UART divergente do perfil');
 console.log(JSON.stringify({profile:'UNO_3P_2F_INTEGRATED',testOnly:true,virtualSeconds:17,telemetryFrames:states.length,acks:acks.length,pumpsObserved:[...observedPumps],maxStopAckMs:Math.ceil(maxStopAckMs),observedStackGapBytes:stackGap,minObservedStackPointer:minSp,physicalHardware:false},null,2));
}else if(diagnostic){
 const staticRam=Number(compile.stdout.match(/Global variables use (\d+)/)?.[1]);
 const stackGap=minSp-(256+staticRam);
 assert.ok(Number.isFinite(stackGap)&&stackGap>=128,'Margem observada de RAM insuficiente: '+stackGap+' bytes');
 assert.equal(relayOutputSeen,false,'D11/D12/D13 jamais podem ser saídas em diagnóstico.');assert.ok(states.length>=6);assert.ok(states.every(s=>s.readOnly&&s.modo==='MANUAL'&&s.pumps===undefined));
 assert.ok(states.some(s=>s.temperatura===29.5&&s.umidade_ar===68));assert.equal(states.at(-1).temperatura,null);assert.equal(states.at(-1).umidade_ar,null);assert.equal(states.at(-1).solo_bruto,700);
 assert.ok(states.some(s=>s.boias_max.every(x=>x===true)));assert.ok(states.at(-1).boias_max.every(x=>x===false));
 assert.ok(states.some(s=>s.poco_mm>=160&&s.poco_mm<=180&&Number.isInteger(s.caixa_mm)));assert.ok(states.some(s=>s.caixa_mm===null&&Number.isInteger(s.poco_mm)));
 assert.ok(Number.isInteger(states.at(-1).poco_mm));assert.equal(states.at(-1).caixa_mm,null);
 for(const cmd of [3,5,6,7,8])assert.ok(acks.some(a=>a.cmd===cmd&&!a.ok&&a.code===12),JSON.stringify({missing:cmd,acks}));assert.ok(acks.some(a=>a.cmd===1&&a.ok));assert.ok(acks.some(a=>a.cmd===0&&!a.ok&&a.code===11));
 assert.ok(frames.some(f=>f.data.profile==='UNO_SENSOR_DIAG_V3'&&f.data.readOnly===true&&!f.data.testOnly));assert.equal(cpu.data[0x6d],0);assert.equal(cpu.data[0x6b],0);assert.equal(cpu.data[0x6c],0);assert.ok(uart.baudRate>=114000&&uart.baudRate<=118000); // 115200 nominal, divisor AVR

 console.log(JSON.stringify({sketch:'sda.ino',profile:'UNO_SENSOR_DIAG_V3',virtualSeconds:17,telemetryFrames:states.length,acks:acks.length,relayOutputSeen,minObservedStackPointer:minSp,observedStackGapBytes:stackGap,physicalHardware:false},null,2));
}else{
assert.equal(earlyStart,false);assert.equal(irrigationSeen,!realFloatsTest,'Saída virtual deve respeitar presença de proteções conhecidas.');
assert.ok(states.length>=6);assert.ok(states.some(s=>s.temperatura===null),'DHT ainda não inicializado deve ser null.');
assert.ok(states.some(s=>s.temperatura===29.5&&s.umidade_ar===68),'DHT virtual deveria produzir leitura com checksum válido.');
assert.ok(states.some(s=>s.caixa!==null),'Ultrassônico virtual deveria completar mediana.');
if(realFloatsTest){assert.ok(acks.some(a=>a.cmd===3&&!a.ok));assert.ok(states.every(s=>s.pumps.every(p=>p===false)));}else assert.ok(acks.some(a=>a.cmd===3&&a.ok&&a.pumps[2]),'ACK deve confirmar o estado real da saída.');
assert.ok(acks.some(a=>a.cmd===0&&!a.ok&&a.code===11),'Comando corrompido deve ser recusado.');
assert.equal(states.at(-1).temperatura,null);assert.equal(states.at(-1).umidade_ar,null);assert.equal(states.at(-1).caixa,null);
assert.equal(states.at(-1).pumps[2],false,'Perda da boia mínima deve desligar irrigação.');
for(const pin of relayPins)assert.equal((cpu.data[(candidate?avr.portBConfig:avr.portDConfig).PORT]>>bit(pin))&1,1-relayOn,'Relé precisa permanecer inativo.');
if(!candidate)assert.equal(cpu.data[avr.portBConfig.DDR]&32,0,'D13 deve permanecer livre no legado.');
if(candidate){assert.equal(cpu.data[avr.portDConfig.DDR]&252,80,'D2/D3 entradas; D4/D6 TRIG; D5/D7 ECHO.');assert.equal(cpu.data[avr.portBConfig.DDR]&63,56,'D11/D12/D13 saídas; D9 DHT e D8/D10 sem buzzer.');assert.equal(cpu.data[avr.portCConfig.DDR]&63,0,'Nenhuma saída analógica inventada.');assert.equal(cpu.data[0x6d]&255,160,'PCMSK2: somente ECHO D5 e D7.');assert.equal(cpu.data[0x6c]&255,0,'PCMSK1 legado não deve ficar habilitado.');assert.equal(cpu.data[0x6b]&255,2,'PCMSK0: DHT D9.');for(const cmd of [3,5,6])assert.ok(acks.some(a=>a.cmd===cmd&&!a.ok),'As três bombas exigem condições de segurança confirmadas.');assert.ok(acks.some(a=>a.cmd===7&&a.ok&&!a.pumps[1]));assert.ok(states.every(s=>s.boias.every(x=>x===null)));assert.ok(frames.some(f=>f.data.testOnly===true));}else assert.equal(cpu.data[avr.portCConfig.DDR]&6,4,'A1 entrada e A2 saída.');
assert.ok(frames.some(f=>f.data.type==='boot'&&f.data.manualSafe===true),'Build deve anunciar a política MANUAL atualizada.');
assert.ok(states.every(s=>s.modo==='MANUAL'),'Sem autorização AUTO, boot e perda de heartbeat devem conservar MANUAL.');
assert.ok(states.some(s=>Number.isInteger(s.caixa_mm)),'Distância bruta deve chegar junto à telemetria operacional.');
assert.equal(states.at(-1).caixa_mm,null,'Timeout do ultrassônico não preserva distância antiga.');
if(twoPumpTest)assert.equal(cpu.data[avr.portDConfig.DDR]&128,0,'B01 não pode configurar D7 como saída no perfil de duas bombas.');
if(dualTest){assert.ok(states.some(s=>s.poco_mm>=160&&s.poco_mm<=180),'Poço deve transmitir distância independente.');assert.ok(states.some(s=>s.caixa_mm===null&&Number.isInteger(s.poco_mm)),'Falha da Caixa não elimina leitura do Poço.');}
console.log(JSON.stringify({sketch:'sda.ino',candidate,testRelayActiveLow:candidate?polarity:null,dualTest,realFloatsTest,virtualSeconds:17,telemetryFrames:states.length,acks:acks.length,minObservedStackPointer:minSp,physicalHardware:false},null,2));
}
