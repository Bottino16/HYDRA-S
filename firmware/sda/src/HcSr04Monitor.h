#pragma once
// MON-HW-3: núcleo sem Arduino.h, GPIO, ISR, Serial ou controle operacional.
#include <stdint.h>
namespace MonHc {
enum Status:uint8_t {NO_READING,WARMING,OK,TIMEOUT,OUT_OF_RANGE,UNSTABLE,STALE,EDGE_ORDER,CLOCK_UNCERTAIN};
struct Options {uint16_t minMm=20,maxMm=4000,spreadMm=10;uint32_t quietUs=70000,timeoutUs=30000,staleUs=1000000;};
struct Sample {uint16_t mm=0;uint32_t pulse=0,at=0;};
struct Reading {Status status=NO_READING;uint8_t count=0;uint32_t raw=0,at=0,sequence=0;uint16_t mm=0;Sample samples[3];};
class Monitor {
 Options cfg;uint32_t rawUs,started=0,rise=0,ended=0,sequence=0;uint8_t next=0;bool hasEnded=false;
 void invalidate(uint8_t id,Status status,uint32_t now){Reading& c=channels[id];c.status=status;c.count=0;c.raw=0;c.mm=0;c.at=now;if(sequence<0xffffffffUL)sequence++;c.sequence=sequence;}
 public:
 Reading channels[2];bool healthy=true;int8_t active=-1;uint8_t phase=0;uint32_t ticket=0;
 Monitor(uint32_t now=0,Options options=Options()):cfg(options),rawUs(now){
  if(cfg.minMm<20||cfg.maxMm>4000||cfg.minMm>=cfg.maxMm||!cfg.spreadMm||cfg.quietUs<=60000||cfg.quietUs>=0x80000000UL||cfg.timeoutUs<30000||cfg.timeoutUs>=cfg.quietUs||cfg.staleUs<=6ULL*(cfg.quietUs+uint64_t(cfg.timeoutUs))||cfg.staleUs>=0x80000000UL)healthy=false;
 }
 bool step(uint32_t now){
  if(!healthy)return false;
  if(uint32_t(now-rawUs)>=0x80000000UL){healthy=false;active=-1;for(uint8_t i=0;i<2;i++)invalidate(i,CLOCK_UNCERTAIN,rawUs);return false;}
  rawUs=now;
  for(uint8_t i=0;i<2;i++){
   Reading& c=channels[i];uint8_t count=0;
   for(uint8_t j=0;j<c.count;j++)if(uint32_t(now-c.samples[j].at)<cfg.staleUs)c.samples[count++]=c.samples[j];
   c.count=count;if((c.status==OK||c.status==WARMING)&&count<3){c.status=count?WARMING:STALE;c.raw=0;c.mm=0;}
  }
  if(active>=0&&uint32_t(now-started)>=cfg.timeoutUs){invalidate(active,TIMEOUT,now);active=-1;hasEnded=true;ended=now;}
  return true;
 }
 int8_t arm(uint32_t now){
  if(!step(now)||active>=0||ticket==0xffffffffUL||sequence>=0xfffffffdUL||(hasEnded&&uint32_t(now-ended)<cfg.quietUs))return -1;
  active=next;next=1-next;phase=0;started=now;ticket++;return active;
 }
 bool edge(uint8_t sensor,uint32_t token,bool high,uint32_t now){
  if(!step(now)||sensor>1||sensor!=active||token!=ticket)return false;
  if(phase==0&&high){rise=now;phase=1;return true;}
  const uint8_t id=active;active=-1;hasEnded=true;ended=now;
  if(phase!=1||high){invalidate(id,EDGE_ORDER,now);return false;}
  const uint32_t pulse=now-rise;const uint64_t scaled=uint64_t(pulse)*17ULL;Reading& c=channels[id];
  if(scaled<uint32_t(cfg.minMm)*100UL||scaled>uint32_t(cfg.maxMm)*100UL){invalidate(id,OUT_OF_RANGE,now);return false;}
  if(c.count==3){c.samples[0]=c.samples[1];c.samples[1]=c.samples[2];c.count=2;}
  Sample& s=c.samples[c.count++];s.mm=(scaled+50)/100;s.pulse=pulse;s.at=now;
  c.sequence=++sequence;c.raw=pulse;c.at=now;c.mm=0;
  if(c.count<3){c.status=WARMING;return true;}
  Sample sorted[3];for(uint8_t i=0;i<3;i++)sorted[i]=c.samples[i];
  for(uint8_t i=1;i<3;i++){Sample v=sorted[i];int8_t j=i-1;while(j>=0&&sorted[j].mm>v.mm){sorted[j+1]=sorted[j];j--;}sorted[j+1]=v;}
  if(sorted[2].mm-sorted[0].mm>cfg.spreadMm){invalidate(id,UNSTABLE,now);return false;}
  c.status=OK;c.mm=sorted[1].mm;c.raw=sorted[1].pulse;c.at=sorted[1].at;return true;
 }
};
}
