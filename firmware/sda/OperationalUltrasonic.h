#pragma once
#include "Config.h"
#include "src/HcSr04Monitor.h"
#include <Arduino.h>
#include <util/atomic.h>
// Mesmo núcleo MON-HW-3; captura curta compartilhada com as ISRs do operacional.
class OperationalUltrasonic {
 struct Edge{uint32_t at;bool high;};
 volatile Edge queue[4];volatile uint8_t head=0,tail=0;volatile int8_t capture=-1;volatile bool overflow=false;
 bool previous[2]={false,false},triggerHigh=false,discardAcquisition=false;uint32_t start=0;
 public:
 MonHc::Monitor core;
 void begin(){for(uint8_t i=0;i<2;i++){digitalWrite(Config::ULTRA_TRIG[i],LOW);pinMode(Config::ULTRA_TRIG[i],OUTPUT);pinMode(Config::ULTRA_ECHO[i],INPUT);previous[i]=digitalRead(Config::ULTRA_ECHO[i]);*digitalPinToPCMSK(Config::ULTRA_ECHO[i])|=_BV(digitalPinToPCMSKbit(Config::ULTRA_ECHO[i]));*digitalPinToPCICR(Config::ULTRA_ECHO[i])|=_BV(digitalPinToPCICRbit(Config::ULTRA_ECHO[i]));}core=MonHc::Monitor(micros());}
 void edgeISR(){const uint32_t now=micros();for(uint8_t i=0;i<2;i++){const bool high=digitalRead(Config::ULTRA_ECHO[i]);if(previous[i]==high)continue;previous[i]=high;if(capture!=i)continue;const uint8_t next=(head+1)%4;if(next==tail){overflow=true;continue;}queue[head].at=now;queue[head].high=high;head=next;}}
 void tick(uint32_t now){
  Edge batch[4];uint8_t count=0;bool lost;uint32_t capturedNow;
  ATOMIC_BLOCK(ATOMIC_RESTORESTATE){while(tail!=head&&count<4){batch[count].at=queue[tail].at;batch[count++].high=queue[tail].high;tail=(tail+1)%4;}lost=overflow;overflow=false;capturedNow=micros();}
  const int8_t active=core.active;
  if(active>=0&&triggerHigh&&uint32_t(capturedNow-start)>=12){digitalWrite(Config::ULTRA_TRIG[active],LOW);triggerHigh=false;}
  if(lost)discardAcquisition=true;
  if(active>=0&&!discardAcquisition)for(uint8_t i=0;i<count&&core.active>=0;i++)core.edge(active,core.ticket,batch[i].high,batch[i].at);
  if(lost&&active>=0){core.channels[active].status=MonHc::EDGE_ORDER;core.channels[active].count=0;core.channels[active].mm=0;}
  // Overflow não autoriza uma amostra; mantém aquisição até timeout, sem nova partida.
  core.step(capturedNow);
  if(core.active<0){ATOMIC_BLOCK(ATOMIC_RESTORESTATE){capture=-1;tail=head;}if(!core.healthy)return;const int8_t next=core.arm(capturedNow);if(next>=0){start=capturedNow;discardAcquisition=false;ATOMIC_BLOCK(ATOMIC_RESTORESTATE){head=tail=0;capture=next;}digitalWrite(Config::ULTRA_TRIG[next],HIGH);triggerHigh=true;}}
 }
 bool valid(uint8_t id)const{return core.healthy&&core.channels[id].status==MonHc::OK;}
 uint16_t distance(uint8_t id)const{return core.channels[id].mm;}
};

