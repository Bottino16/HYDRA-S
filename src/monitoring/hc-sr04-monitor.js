'use strict';
// MON-HW-3: pulsos e intenções de trigger SOMENTE EM MEMÓRIA. Sem GPIO/serial.
const { convertDistance, calibrationState } = require('./reservoir-model');
const STATUS = Object.freeze(['NO_READING','WARMING','OK','TIMEOUT','OUT_OF_RANGE','UNSTABLE','STALE','EDGE_ORDER','CLOCK_UNCERTAIN']);
const OPTIONS = Object.freeze({ minMm:20, maxMm:4000, spreadMm:10, quietUs:70000, timeoutUs:30000, staleUs:1000000 });
const uint = n => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
const elapsed = (now, before) => (now - before) >>> 0;
class HcSr04Monitor {
  constructor(rawUs=0, options={}) {
    if (!uint(rawUs)) throw new Error('CLOCK_INVALID');
    this.options=Object.freeze({...OPTIONS,...options});const c=this.options;
    if(Object.keys(options).some(k=>!Object.hasOwn(OPTIONS,k))||!Object.values(c).every(uint)||c.minMm<20||c.maxMm>4000||c.minMm>=c.maxMm||!c.spreadMm||c.quietUs<=60000||c.quietUs>=0x80000000||c.timeoutUs<30000||c.timeoutUs>=c.quietUs||c.staleUs<=6*(c.quietUs+c.timeoutUs)||c.staleUs>=0x80000000)throw new Error('OPTIONS_INVALID');
    this.rawUs=rawUs;this.healthy=true;this.active=-1;this.phase=0;this.next=0;this.ticket=0;this.sequence=0;this.started=0;this.rise=0;this.ended=0;this.hasEnded=false;
    this.channels=[0,1].map(()=>({status:0,rawPulseUs:0,distanceMm:0,sampledAtUs:0,sequence:0,samples:[]}));
  }
  invalidate(id,status,now) { const c=this.channels[id];c.status=status;c.rawPulseUs=0;c.distanceMm=0;c.sampledAtUs=now;c.samples=[];this.sequence=Math.min(0xffffffff,this.sequence+1);c.sequence=this.sequence; }
  step(now) {
    if(!uint(now))throw new Error('CLOCK_INVALID');
    if(!this.healthy)return false;
    if(elapsed(now,this.rawUs)>=0x80000000){this.healthy=false;this.active=-1;for(let i=0;i<2;i++)this.invalidate(i,8,this.rawUs);return false;}
    this.rawUs=now;
    for(const c of this.channels){
      c.samples=c.samples.filter(s=>elapsed(now,s.at)<this.options.staleUs);
      if((c.status===2||c.status===1)&&c.samples.length<3){c.status=c.samples.length?1:6;c.rawPulseUs=0;c.distanceMm=0;}
    }
    if(this.active>=0&&elapsed(now,this.started)>=this.options.timeoutUs){this.invalidate(this.active,3,now);this.active=-1;this.hasEnded=true;this.ended=now;}
    return true;
  }
  arm(now) {
    if(!this.step(now)||this.active>=0||this.ticket===0xffffffff||this.sequence>=0xfffffffd||this.hasEnded&&elapsed(now,this.ended)<this.options.quietUs)return null;
    this.active=this.next;this.next=1-this.next;this.phase=0;this.started=now;this.ticket++;
    return {sensor:this.active,ticket:this.ticket,highForUs:10}; // Descritor, não pulso físico.
  }
  edge(sensor,ticket,high,now) {
    if(!Number.isInteger(sensor)||sensor<0||sensor>1||!uint(ticket)||typeof high!=='boolean')throw new Error('EDGE_INVALID');
    if(!this.step(now)||sensor!==this.active||ticket!==this.ticket)return false;
    if(this.phase===0&&high){this.rise=now;this.phase=1;return true;}
    const id=this.active;this.active=-1;this.hasEnded=true;this.ended=now;
    if(this.phase!==1||high){this.invalidate(id,7,now);return false;}
    const pulse=elapsed(now,this.rise),scaled=pulse*17,c=this.channels[id];
    if(scaled<this.options.minMm*100||scaled>this.options.maxMm*100){this.invalidate(id,4,now);return false;}
    const mm=Math.floor((scaled+50)/100);c.samples.push({mm,pulse,at:now});if(c.samples.length>3)c.samples.shift();
    c.sequence=++this.sequence;c.rawPulseUs=pulse;c.sampledAtUs=now;c.distanceMm=0;
    if(c.samples.length<3){c.status=1;return true;}
    const sorted=[...c.samples].sort((a,b)=>a.mm-b.mm);
    if(sorted[2].mm-sorted[0].mm>this.options.spreadMm){this.invalidate(id,5,now);return false;}
    const median=sorted[1];c.status=2;c.distanceMm=median.mm;c.rawPulseUs=median.pulse;c.sampledAtUs=median.at;return true;
  }
  snapshot(now=this.rawUs) {
    this.step(now);
    return {healthy:this.healthy,active:this.active,phase:this.phase,ticket:this.ticket,channels:this.channels.map((c,i)=>({sensor:i,status:STATUS[c.status],statusCode:c.status,count:c.samples.length,rawPulseUs:c.status===2?c.rawPulseUs:null,distanceMm:c.status===2?c.distanceMm:null,sampledAtUs:c.sampledAtUs,sequence:c.sequence}))};
  }
}
function estimatedLevel(reading, calibration) {
  let calculated=reading?.status==='OK'&&uint(reading.distanceMm)?convertDistance(reading.distanceMm,'mm',calibration):{valid:false,percent:null,litres:null,reason:reading?.status||'NO_READING'};
  if(reading?.status==='OK'&&calibrationState(calibration)==='READY'&&(calibration.fullMm<20||calibration.emptyMm>4000||calibration.minMm<20||calibration.maxMm>4000))calculated={valid:false,percent:null,litres:null,reason:'HCSR04_CALIBRATION_RANGE'};
  return {...calculated,rawPulseUs:reading?.rawPulseUs??null,sampledAtUs:reading?.sampledAtUs??null,source:'SIMULATION',estimated:true};
}
module.exports={HcSr04Monitor,OPTIONS,STATUS,estimatedLevel};
