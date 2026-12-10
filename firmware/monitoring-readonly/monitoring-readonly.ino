#include "ObserverConfig.h"
#include "ObserverFrame.h"
#include "BootEpoch.h"
#include "../tests/support/HcSr04Monitor.h"
#include <EEPROM.h>
#include <avr/interrupt.h>
#include <avr/wdt.h>
#include <util/atomic.h>

// Não há parser RX, Control, comandos, boias ou configuração de saídas de relés.
void observerWatchdogOff() __attribute__((naked,section(".init3")));
void observerWatchdogOff(){MCUSR=0;wdt_disable();}
MonHc::Monitor monitor;
struct EchoEvent{uint32_t at;bool high;};
volatile EchoEvent events[ObsConfig::queueSize];volatile uint8_t head=0,tail=0;
volatile bool overflow=false,oldEcho[2]={false,false};volatile int8_t capture=-1;
char tx[512];uint16_t txAt=0,txLength=0;
uint32_t bootEpoch=0,sequence=0,rawClock=0,startRaw=0,lastStart=0,riseAt=0,width=0,riseDelay=0;
uint64_t clockUs=0,startedUs=0;
bool running=false,hasStarted=false,triggerHigh=false,riseSeen=false,complete=false,captureFault=false;
int8_t active=-1;
#ifdef MON_TEST_PROFILE
extern "C" {volatile uint16_t monTestDistance[2]={0,0};volatile uint8_t monTestStatus[2]={0,0};}
#endif

void captureEdges(){
 const uint32_t now=micros();
 for(uint8_t i=0;i<2;i++){const bool high=digitalRead(ObsConfig::echo[i]);if(high==oldEcho[i])continue;oldEcho[i]=high;if(capture!=i)continue;
  const uint8_t next=(head+1)%ObsConfig::queueSize;if(next==tail){overflow=true;continue;}
  events[head].at=now;events[head].high=high;head=next;
 }
}
ISR(PCINT0_vect){captureEdges();}ISR(PCINT1_vect){captureEdges();}ISR(PCINT2_vect){captureEdges();}
void haltObserver(){running=false;if(triggerHigh&&active>=0)digitalWrite(ObsConfig::trig[active],LOW);triggerHigh=false;ATOMIC_BLOCK(ATOMIC_RESTORESTATE){capture=-1;}active=-1;}
void flushObserver(){const int available=Serial.availableForWrite();uint16_t n=txLength-txAt;if(n>16)n=16;if(n>available)n=available;if(n)txAt+=Serial.write((const uint8_t*)tx+txAt,n);}
void setup(){
 // O provisionamento só está habilitado no perfil TEST explícito.
 if(!Obs::nextBoot(EEPROM,MON_PROVISION_EMPTY_BOOT!=0,bootEpoch))return;
 for(uint8_t i=0;i<2;i++){
  digitalWrite(ObsConfig::trig[i],LOW);pinMode(ObsConfig::trig[i],OUTPUT);pinMode(ObsConfig::echo[i],INPUT);oldEcho[i]=digitalRead(ObsConfig::echo[i]);
  *digitalPinToPCMSK(ObsConfig::echo[i])|=_BV(digitalPinToPCMSKbit(ObsConfig::echo[i]));
  *digitalPinToPCICR(ObsConfig::echo[i])|=_BV(digitalPinToPCICRbit(ObsConfig::echo[i]));
 }
 rawClock=micros();clockUs=rawClock;monitor=MonHc::Monitor(rawClock);
 Serial.begin(ObsConfig::baud);
 UCSR0B&=~(_BV(RXEN0)|_BV(RXCIE0)); // UART somente TX; nenhum byte recebido é interpretado.
 // Identidade com integridade acidental; NÃO autentica hardware nem confirma atuação.
 if(!Obs::announcement(tx,sizeof(tx),bootEpoch,clockUs))return;
 txLength=strlen(tx);running=true;
}
void loop(){
 if(!running)return;
 flushObserver();
 EchoEvent batch[ObsConfig::queueSize];uint8_t count=0;uint32_t now;bool lost;
 ATOMIC_BLOCK(ATOMIC_RESTORESTATE){while(tail!=head&&count<ObsConfig::queueSize){batch[count].at=events[tail].at;batch[count++].high=events[tail].high;tail=(tail+1)%ObsConfig::queueSize;}lost=overflow;overflow=false;now=micros();}
 const uint32_t delta=now-rawClock;if(delta>=0x80000000UL||clockUs+delta>9007199254740991ULL){haltObserver();return;}clockUs+=delta;rawClock=now;
 if(active>=0){
  if(triggerHigh&&uint32_t(now-startRaw)>=12){digitalWrite(ObsConfig::trig[active],LOW);triggerHigh=false;}
  if(lost)captureFault=true;
  if(!captureFault)for(uint8_t i=0;i<count&&monitor.active>=0;i++){
   const uint32_t age=batch[i].at-startRaw;
   if(age>=ObsConfig::timeoutUs)break;
   if(batch[i].high){if(riseSeen||age<10){captureFault=true;break;}riseSeen=true;riseAt=batch[i].at;riseDelay=age;}
   else {if(!riseSeen){captureFault=true;break;}width=batch[i].at-riseAt;complete=true;}
   monitor.edge(active,monitor.ticket,batch[i].high,batch[i].at);
  }
  monitor.step(now);
  if(monitor.active<0){
   ATOMIC_BLOCK(ATOMIC_RESTORESTATE){capture=-1;tail=head;}
   if(sequence==0xffffffffUL||!monitor.healthy||!Obs::frame(tx,sizeof(tx),bootEpoch,sequence++,active,startedUs,width,riseDelay,complete&&!captureFault)){haltObserver();return;}
   txAt=0;txLength=strlen(tx);
#ifdef MON_TEST_PROFILE
   for(uint8_t i=0;i<2;i++){monTestDistance[i]=monitor.channels[i].mm;monTestStatus[i]=monitor.channels[i].status;}
#endif
   active=-1;complete=false;return;
  }
 }
 if(active<0&&txAt==txLength&&(!hasStarted||uint32_t(now-lastStart)>=ObsConfig::cycleUs)){
  const int8_t id=monitor.arm(now);if(id<0)return;
  active=id;startRaw=lastStart=now;startedUs=clockUs;hasStarted=true;riseSeen=false;complete=false;captureFault=false;width=riseDelay=0;
  ATOMIC_BLOCK(ATOMIC_RESTORESTATE){head=tail=0;overflow=false;capture=id;}
  digitalWrite(ObsConfig::trig[id],HIGH);triggerHigh=true;
 }
}
