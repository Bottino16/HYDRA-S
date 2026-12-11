#include "Config.h" // Pinos, polaridades, geometria e limites ficam neste arquivo.
#include "Control.h"
#include "Sensors.h"
#include "Protocol.h"
#include <avr/interrupt.h>
#include <avr/wdt.h>
#include <util/atomic.h>
#ifdef HYDRA_INTEGRATED_OPERATIONAL
#include "TelemetryWriter.h"
#endif
#ifdef HYDRA_LIBRARY_ACQUISITION
#include "DiagnosticSensors.h"
#elif defined(HYDRA_DUAL_ULTRASONIC)
#include "OperationalUltrasonic.h"
#endif

// Desarma watchdog herdado de reset antes de inicializar RAM e periféricos.
void disableInheritedWatchdog() __attribute__((naked,section(".init3")));
void disableInheritedWatchdog(){MCUSR=0;wdt_disable();}
static_assert(Config::DHT_PIN>=8&&Config::DHT_PIN<=13&&Config::SOIL_PIN==14,"DHT requer porto B e solo ADC0 no UNO");
#ifndef HYDRA_DUAL_ULTRASONIC
static_assert(Config::ECHO_PIN==15&&Config::TRIG_PIN==16,"Driver legado requer ECHO A1/TRIG A2");
#endif
Sda::Control control;
Sda::Input sensors;
Sda::Debounced floats[Config::FLOAT_COUNT];
#ifdef HYDRA_INTEGRATED_OPERATIONAL
// Timer1 livre, prescaler 64: segue contando durante InterruptLock da Adafruit.
// Uma volta em 262 ms; todas as aquisições têm limite inferior a esse intervalo.
uint16_t clockTicks=0;uint32_t clockTotalUs=0,clockTotalMs=0;uint16_t clockFraction=0;
uint32_t operationalMicros(){uint16_t ticks;ATOMIC_BLOCK(ATOMIC_RESTORESTATE){ticks=TCNT1;}const uint32_t delta=uint16_t(ticks-clockTicks)*4UL;clockTicks=ticks;clockTotalUs+=delta;const uint32_t fraction=clockFraction+delta;clockTotalMs+=fraction/1000;clockFraction=fraction%1000;return clockTotalUs;}
uint32_t controlNow(){operationalMicros();return clockTotalMs;}
Sda::Debounced sourceFloat;bool acquisitionPermit=false;uint32_t txWrittenAt=0,acquisitionGrantedAt=0;
#else
uint32_t controlNow(){return millis();}
#endif
#ifdef HYDRA_PHYSICAL_DIAGNOSTIC
uint8_t maximumValid=0;
#endif
#ifdef HYDRA_LIBRARY_ACQUISITION
#ifdef HYDRA_INTEGRATED_OPERATIONAL
DiagnosticSensors ultrasonic(operationalMicros);
#else
DiagnosticSensors ultrasonic;
#endif
#elif defined(HYDRA_DUAL_ULTRASONIC)
OperationalUltrasonic ultrasonic;
#else
Sda::Median ultrasonic;
#endif
uint16_t soilDry=Config::SOIL_DRY_RAW,soilWet=Config::SOIL_WET_RAW;
bool adcPending=false,soilRawAvailable=false;uint16_t soilRaw=0;
uint16_t soilReadings[Config::SOIL_SAMPLES]={0};uint8_t soilIndex=0,soilCount=0;
int16_t temperature10=0;uint16_t air10=0;
uint32_t soilAt=0,dhtAt=0,ultraAt=0,telemetryAt=0,seq=0,lastCommand=0;
bool seenCommand=false;
char rx[Config::RX_SIZE],tx[Config::TX_SIZE];uint16_t rxLength=0,txLength=0,txAt=0;
bool rxReady=false,rxOverflow=false;
// DHT no porto B (D11 legado / D9 candidato); ECHOs pelo grupo PCINT do pino.
volatile uint8_t oldPortC=0,oldPortB=0,dhtPhase=0,dhtBits=0,dhtBytes[5]={0};
volatile uint32_t echoRise=0,echoPulse=0,dhtEdge=0;
volatile bool echoReady=false,dhtDone=false;
uint8_t triggerPhase=0;uint32_t triggerAt=0,echoRequestedAt=0,dhtStartedAt=0;
bool waitingEcho=false,dhtStarting=false;

#ifndef HYDRA_LIBRARY_ACQUISITION
ISR(PCINT1_vect){
#ifdef HYDRA_DUAL_ULTRASONIC
 ultrasonic.edgeISR();
#else
 const uint8_t port=PINC,changed=port^oldPortC;oldPortC=port;
 if(changed&_BV(PC1)){
  const uint32_t now=micros();
  if(port&_BV(PC1))echoRise=now;
  else {echoPulse=now-echoRise;echoReady=true;}
 }
#endif
}
ISR(PCINT0_vect){
#ifdef HYDRA_DUAL_ULTRASONIC
 ultrasonic.edgeISR();
#endif
 const uint8_t port=PINB,changed=port^oldPortB;oldPortB=port;const uint32_t now=micros();
 if((changed&_BV(Config::DHT_PIN-8))&&dhtPhase){
  const bool high=port&_BV(Config::DHT_PIN-8);const uint32_t duration=now-dhtEdge;dhtEdge=now;
  if(dhtPhase==1&&!high)dhtPhase=2;
  else if(dhtPhase==2&&high)dhtPhase=3;
  else if(dhtPhase==3&&!high)dhtPhase=4;
  else if(dhtPhase==4&&high)dhtPhase=5;
  else if(dhtPhase==5&&!high){
   if(duration<15||duration>100){dhtPhase=0;return;}
   const uint8_t index=dhtBits/8;dhtBytes[index]=(dhtBytes[index]<<1)|(duration>48?1:0);dhtBits++;
   if(dhtBits==40){dhtDone=true;dhtPhase=0;}else dhtPhase=4;
  }
 }
}
#ifdef HYDRA_DUAL_ULTRASONIC
ISR(PCINT2_vect){ultrasonic.edgeISR();}
#endif
#endif
void applyRelays(){
 // Primeiro desliga saídas; depois liga as autorizadas pela máquina de estados.
 for(uint8_t i=0;i<3;i++)if(Config::PUMP_OUTPUT_ENABLED[i]&&!control.pumps[i])digitalWrite(Config::RELAY_PINS[i],Config::RELAY_OFF);
 for(uint8_t i=0;i<3;i++)if(Config::PUMP_OUTPUT_ENABLED[i]&&control.pumps[i])digitalWrite(Config::RELAY_PINS[i],Config::RELAY_ON);
}
void queue(const char* data){if(Wire::frame(tx,sizeof(tx),seq++,data)){txLength=strlen(tx);txAt=0;}}
void flushTx(){if(txAt<txLength){int available=Serial.availableForWrite();uint16_t n=txLength-txAt;if(n>16)n=16;if(n>available)n=available;if(n){txAt+=Serial.write((const uint8_t*)tx+txAt,n);
#ifdef HYDRA_INTEGRATED_OPERATIONAL
txWrittenAt=controlNow();
#endif
}}}
void updateFloats(uint32_t now){
 sensors.validFloats=0;
#ifdef HYDRA_INTEGRATED_OPERATIONAL
 for(uint8_t i=0;i<2;i++){
  floats[i].sample(digitalRead(Config::FLOAT_PINS[i])==Config::FLOAT_ACTIVE_LEVEL[i],now);
  const uint8_t low=i?3:1,high=i?4:2;const uint16_t mm=ultrasonic.distance(i);
  if(floats[i].valid){sensors.floats[high]=floats[i].value;sensors.validFloats|=1<<high;}
  if(Config::RES_EMPTY[i]>Config::RES_FULL[i]&&ultrasonic.valid(i)&&mm>=Config::RES_MIN[i]&&mm<=Config::RES_MAX[i]){
   const int32_t percent=(int32_t(Config::RES_EMPTY[i])-mm)*100/(Config::RES_EMPTY[i]-Config::RES_FULL[i]);
   sensors.floats[low]=percent>=Config::RES_LOW[i];sensors.validFloats|=1<<low;
   // Limite percentual redundante: uma máxima aberta não deve autorizar transbordo.
   if(percent>=Config::BOX_MAX_PERCENT)sensors.floats[high]=true;
  }
 }
 if(Config::SOURCE_PIN!=255){sourceFloat.sample(digitalRead(Config::SOURCE_PIN)==Config::SOURCE_LEVEL,now);sensors.floats[0]=sourceFloat.value;if(sourceFloat.valid)sensors.validFloats|=1;}
 sensors.floatAt=now;return;
#endif
#ifdef HYDRA_PHYSICAL_DIAGNOSTIC
 maximumValid=0;
 for(uint8_t i=0;i<2;i++){floats[i].sample(digitalRead(Config::FLOAT_PINS[i])==Config::FLOAT_ACTIVE_LEVEL[i],now);if(floats[i].valid)maximumValid|=1<<i;}
 sensors.floatAt=now;return; // NÃO preencher as cinco proteções com duas boias máximas.
#endif
#if defined(HYDRA_PHYSICAL_PROFILE) || defined(HYDRA_REAL_FLOATS_TEST)
 // Duas boias não equivalem às cinco condições do contrato legado. Até definir
 // funções/polaridades e a proteção da origem B01, nenhuma condição é fabricada.
 sensors.floatAt=now;return;
#endif
 for(uint8_t i=0;i<Config::FLOAT_COUNT;i++){floats[i].sample(digitalRead(Config::FLOAT_PINS[i])==Config::FLOAT_ACTIVE_LEVEL[i],now);sensors.floats[i]=floats[i].value;if(floats[i].valid)sensors.validFloats|=1<<i;}
 sensors.floatAt=now;
}
void updateSoil(uint32_t now){
 if(!adcPending){if(Sda::elapsed(now,soilAt)<Config::SOIL_SAMPLE_MS)return;soilAt=now;ADCSRA|=_BV(ADSC);adcPending=true;return;}
 if(ADCSRA&_BV(ADSC))return;
 const uint16_t raw=ADC;adcPending=false;soilRaw=raw;soilRawAvailable=true;
 if(raw<Config::SOIL_RAW_MIN||raw>Config::SOIL_RAW_MAX){soilCount=0;soilIndex=0;sensors.soilValid=false;return;}
 soilReadings[soilIndex]=raw;soilIndex=(soilIndex+1)%Config::SOIL_SAMPLES;if(soilCount<Config::SOIL_SAMPLES)soilCount++;
 uint16_t sum=0;for(uint8_t i=0;i<soilCount;i++)sum+=soilReadings[i];
 soilRaw=sum/soilCount;
 sensors.soilValid=soilCount==Config::SOIL_SAMPLES&&Sda::soilPercent(soilRaw,soilDry,soilWet,sensors.soil);sensors.soilAt=now;
}
void updateDht(uint32_t now,uint32_t us){
#ifdef HYDRA_LIBRARY_ACQUISITION
#ifdef HYDRA_INTEGRATED_OPERATIONAL
 if(sensors.dhtValid&&Sda::elapsed(now,sensors.dhtAt)>Config::DHT_STALE_MS)sensors.dhtValid=false;
 if(acquisitionPermit&&Sda::elapsed(now,acquisitionGrantedAt)>220)acquisitionPermit=false;
 // O backend reserva 250 ms após ACK de heartbeat. Só ler após TX esvaziar.
 if(!acquisitionPermit||txAt<txLength||Serial.availableForWrite()<63||Serial.available()||rxLength||Sda::elapsed(now,txWrittenAt)<3)return;
 acquisitionPermit=false;
#endif
 if(Sda::elapsed(now,dhtAt)>=Config::DHT_SAMPLE_MS){
  dhtAt=now;const float t=ultrasonic.dht.readTemperature(),h=ultrasonic.dht.readHumidity();
  sensors.dhtValid=!isnan(t)&&!isnan(h)&&t>=0&&t<=60&&h>=0&&h<=100;
  if(sensors.dhtValid){temperature10=int16_t(t*10+.5f);air10=uint16_t(h*10+.5f);sensors.dhtAt=controlNow();}
 }
 if(sensors.dhtValid&&Sda::elapsed(controlNow(),sensors.dhtAt)>Config::DHT_STALE_MS)sensors.dhtValid=false;
#else
 if(!dhtStarting&&!dhtPhase&&Sda::elapsed(now,dhtAt)>=Config::DHT_SAMPLE_MS){
  dhtAt=now;dhtStarting=true;dhtStartedAt=us;digitalWrite(Config::DHT_PIN,LOW);pinMode(Config::DHT_PIN,OUTPUT);
 }
 if(dhtStarting&&Sda::elapsed(us,dhtStartedAt)>=18000){
  ATOMIC_BLOCK(ATOMIC_RESTORESTATE){dhtBits=0;for(uint8_t i=0;i<5;i++)dhtBytes[i]=0;dhtDone=false;oldPortB=PINB;dhtEdge=us;dhtPhase=1;}
  pinMode(Config::DHT_PIN,INPUT_PULLUP);dhtStarting=false;
 }
 bool done;uint8_t values[5];uint32_t edge;
 ATOMIC_BLOCK(ATOMIC_RESTORESTATE){done=dhtDone;edge=dhtEdge;if(done){for(uint8_t i=0;i<5;i++)values[i]=dhtBytes[i];dhtDone=false;}}
 if(done){
  const bool valid=uint8_t(values[0]+values[1]+values[2]+values[3])==values[4]&&values[0]<=100&&values[1]<=9&&values[2]<=60&&values[3]<=9;
  sensors.dhtValid=valid;
  if(valid){temperature10=values[2]*10+values[3];air10=values[0]*10+values[1];sensors.dhtAt=now;}
 }
 // A interrupção pode atualizar a borda depois do micros() capturado pelo loop.
 if(dhtPhase&&int32_t(us-edge)>150){ATOMIC_BLOCK(ATOMIC_RESTORESTATE){dhtPhase=0;}sensors.dhtValid=false;}
 if(sensors.dhtValid&&Sda::elapsed(now,sensors.dhtAt)>Config::DHT_STALE_MS)sensors.dhtValid=false;
#endif
}
void updateUltrasonic(uint32_t now,uint32_t us){
#ifdef HYDRA_DUAL_ULTRASONIC
 ultrasonic.tick(us);const uint16_t mm=ultrasonic.distance(1);
#ifdef HYDRA_INTEGRATED_OPERATIONAL
 sensors.ultraValid=Config::RES_EMPTY[1]>Config::RES_FULL[1]&&ultrasonic.valid(1)&&mm>=Config::RES_MIN[1]&&mm<=Config::RES_MAX[1];
 if(sensors.ultraValid){const int32_t percent=(int32_t(Config::RES_EMPTY[1])-mm)*100/(Config::RES_EMPTY[1]-Config::RES_FULL[1]);sensors.boxPercent=percent<0?0:percent>100?100:percent;sensors.ultraAt=controlNow();}
#else
 sensors.ultraValid=ultrasonic.valid(1)&&mm>=Config::BOX_FULL_MM&&mm<=Config::BOX_EMPTY_MM;
 if(sensors.ultraValid){sensors.boxPercent=(Config::BOX_EMPTY_MM-mm)*100UL/(Config::BOX_EMPTY_MM-Config::BOX_FULL_MM);sensors.ultraAt=now;}
#endif
#else
 if(!triggerPhase&&!waitingEcho&&Sda::elapsed(now,ultraAt)>=Config::ULTRA_SAMPLE_MS){ultraAt=now;digitalWrite(Config::TRIG_PIN,LOW);triggerPhase=1;triggerAt=us;}
 if(triggerPhase==1&&Sda::elapsed(us,triggerAt)>=2){digitalWrite(Config::TRIG_PIN,HIGH);triggerPhase=2;triggerAt=us;}
 else if(triggerPhase==2&&Sda::elapsed(us,triggerAt)>=10){
  ATOMIC_BLOCK(ATOMIC_RESTORESTATE){echoReady=false;}
  digitalWrite(Config::TRIG_PIN,LOW);triggerPhase=0;waitingEcho=true;echoRequestedAt=us;
 }
 bool ready;uint32_t pulse;
 ATOMIC_BLOCK(ATOMIC_RESTORESTATE){ready=echoReady;pulse=echoPulse;if(ready)echoReady=false;}
 if(waitingEcho&&ready){waitingEcho=false;ultrasonic.add(pulse,now);sensors.ultraValid=ultrasonic.valid;if(ultrasonic.valid){sensors.boxPercent=ultrasonic.percent();sensors.ultraAt=now;}}
 if(waitingEcho&&Sda::elapsed(us,echoRequestedAt)>Config::ULTRA_TIMEOUT_US){waitingEcho=false;ultrasonic.invalid();sensors.ultraValid=false;}
 if(sensors.ultraValid&&Sda::elapsed(now,sensors.ultraAt)>Config::ULTRA_STALE_MS)sensors.ultraValid=false;
#endif
}
void buzzer(uint32_t now){
 if(!Config::BUZZER_ENABLED)return;
 uint8_t pulses=0;
 if(control.alerts&Sda::SENSOR_ERROR)pulses=4;
 else if(control.alerts&(Sda::BLOCKED|Sda::TIME_LIMIT))pulses=5;
 else if(control.alerts&Sda::RIVER_DRY)pulses=1;
 else if(control.alerts&Sda::WELL_LOW)pulses=2;
 else if(control.alerts&Sda::BOX_LOW)pulses=3;
 const uint16_t phase=now%3000;
 const bool sound=pulses&&phase<pulses*240&&phase%240<100;
 if(Config::BUZZER_ACTIVE)digitalWrite(Config::BUZZER_PIN,sound?HIGH:LOW);
 else {static bool previous=false;if(previous!=sound){if(sound)tone(Config::BUZZER_PIN,Config::BUZZER_HZ);else noTone(Config::BUZZER_PIN);previous=sound;}}
}
void acknowledge(uint32_t command,bool ok,uint8_t code){
#ifdef HYDRA_PHYSICAL_DIAGNOSTIC
 char* data=tx+44;SD_PRINTF(data,sizeof(tx)-44,"{\"type\":\"diagnostic_ack\",\"cmd\":%lu,\"ok\":%s,\"code\":%u,\"readOnly\":true,\"modo\":\"MANUAL\"}",command,ok?"true":"false",code);queue(data);return;
#else
 char* data=tx+44;SD_PRINTF(data,sizeof(tx)-44,"{\"type\":\"ack\",\"cmd\":%lu,\"ok\":%s,\"code\":%u,\"pumps\":[%s,%s,%s],\"modo\":\"%s\"}",(unsigned long)command,ok?"true":"false",code,control.pumps[0]?"true":"false",control.pumps[1]?"true":"false",control.pumps[2]?"true":"false",control.mode==Sda::AUTO?"AUTO":"MANUAL");queue(data);
#endif
}
void commandLine(uint32_t now){
 Wire::Command cmd;
 bool legacy=rxLength==1&&(rx[0]=='L'||rx[0]=='D'||rx[0]=='R');
#ifdef HYDRA_INTEGRATED_OPERATIONAL
 if(legacy){acknowledge(0,false,12);return;}
#endif
 if(legacy){control.setMode(Sda::MANUAL,now);cmd.type=Wire::PUMP;cmd.id=3;cmd.on=rx[0]!='D';cmd.duration=rx[0]=='R'?4000:0;}
 else if(rxOverflow||!Wire::parse(rx,cmd)){acknowledge(0,false,11);return;}
 if(!legacy&&seenCommand&&int32_t(cmd.seq-lastCommand)<=0){acknowledge(cmd.seq,false,10);return;}
 if(!legacy){lastCommand=cmd.seq;seenCommand=true;}
#ifdef HYDRA_INTEGRATED_OPERATIONAL
 acquisitionPermit=!legacy&&cmd.type==Wire::HEARTBEAT;
 acquisitionGrantedAt=now;
#ifdef HYDRA_ISOLATED_OUTPUT_TEST
 if(cmd.type==Wire::SET_MODE&&!cmd.manual){acknowledge(cmd.seq,false,12);return;}
#endif
 // Sem comandos de texto avulsos nem calibração fora do perfil revisado.
 if(legacy||cmd.type==Wire::CALIBRATE){acknowledge(cmd.seq,false,12);return;}
#endif
#ifdef HYDRA_PHYSICAL_DIAGNOSTIC
 const bool allowed=!legacy&&(cmd.type==Wire::HEARTBEAT||(cmd.type==Wire::SET_MODE&&cmd.manual));
 control.setMode(Sda::MANUAL,now);acknowledge(cmd.seq,allowed,allowed?0:12);return;
#endif
 bool ok=true;uint8_t code=0;
 if(cmd.type==Wire::HEARTBEAT)control.heartbeat(now);
 else if(cmd.type==Wire::SET_MODE)control.setMode(cmd.manual?Sda::MANUAL:Sda::AUTO,now);
 else if(cmd.type==Wire::THRESHOLDS)ok=cmd.dry<=99&&cmd.wet<=100&&control.thresholds(cmd.dry,cmd.wet);
 else if(cmd.type==Wire::CALIBRATE){
  ok=control.mode==Sda::MANUAL&&!control.pumps[0]&&!control.pumps[1]&&!control.pumps[2]&&cmd.dry<=1023&&cmd.wet<=1023&&cmd.dry>cmd.wet+50;
  if(ok){soilDry=cmd.dry;soilWet=cmd.wet;soilCount=0;soilIndex=0;sensors.soilValid=false;}
 }else if(cmd.type==Wire::PUMP)ok=control.request(cmd.id,cmd.on,now,cmd.duration);
 if(ok)control.heartbeat(now);
 control.step(sensors,now);
 if(ok&&cmd.type==Wire::PUMP&&cmd.on){
  code=control.reasons[cmd.id-1];
  // MANUAL nao guarda partida para um instante futuro: confirma ON ou recusa.
  if(code!=Sda::OK){control.request(cmd.id,false,now);ok=false;}
 }
 if(!ok&&cmd.type==Wire::PUMP)control.notifyBlocked(now);
 if(!ok&&!code)code=12;
 applyRelays();acknowledge(cmd.seq,ok,code);
}
void readSerial(){
 if(rxReady)return;
 for(uint8_t budget=0;budget<16&&Serial.available();budget++){
  char c=Serial.read();
  if(c=='\r')continue;
  if(!rxLength&&(c=='L'||c=='D'||c=='R')){rx[0]=c;rx[1]=0;rxLength=1;rxReady=true;break;}
  if(c=='\n'){rx[rxLength]=0;rxReady=true;break;}
  if(rxLength+1<sizeof(rx)&&!rxOverflow)rx[rxLength++]=c;else rxOverflow=true;
 }
}
void telemetry(uint32_t now){
#ifdef HYDRA_INTEGRATED_OPERATIONAL
 char* data=tx+44;TelemetryWriter w(data,sizeof(tx)-44);
 w.text(PSTR("{\"type\":\"state\",\"solo\":"));if(sensors.soilValid)w.number(sensors.soil);else w.missing();
 w.text(PSTR(",\"solo_bruto\":"));if(soilRawAvailable)w.number(soilRaw);else w.missing();
 w.text(PSTR(",\"temperatura\":"));if(sensors.dhtValid)w.decimal10(temperature10);else w.missing();
 w.text(PSTR(",\"umidade_ar\":"));if(sensors.dhtValid)w.decimal10(air10);else w.missing();
 w.text(PSTR(",\"caixa\":"));if(sensors.ultraValid)w.number(sensors.boxPercent);else w.missing();
 w.text(PSTR(",\"boias\":["));for(uint8_t i=0;i<5;i++){if(i)w.character(',');if(sensors.validFloats&(1<<i))w.boolean(sensors.floats[i]);else w.missing();}
 w.text(PSTR("],\"pumps\":["));for(uint8_t i=0;i<3;i++){if(i)w.character(',');w.boolean(control.pumps[i]);}
 w.text(PSTR("],\"modo\":\""));w.text(control.mode==Sda::AUTO?PSTR("AUTO"):PSTR("MANUAL"));w.text(PSTR("\",\"alertas\":"));w.number(control.alerts);
 w.text(PSTR(",\"caixa_mm\":"));if(ultrasonic.valid(1))w.number(ultrasonic.distance(1));else w.missing();
 w.text(PSTR(",\"poco_mm\":"));if(ultrasonic.valid(0))w.number(ultrasonic.distance(0));else w.missing();
 w.text(PSTR(",\"boias_max\":["));for(uint8_t i=0;i<2;i++){if(i)w.character(',');if(floats[i].valid)w.boolean(floats[i].value);else w.missing();}w.text(PSTR("]}"));
 if(w.good)queue(data);else{control.setMode(Sda::MANUAL,now);applyRelays();}
 telemetryAt=now;
#else
 char* data=tx+44;char soil[5],raw[5],temp[9],air[9],box[5],distance[6],wellDistance[6],f[5][6];
#ifdef HYDRA_DUAL_ULTRASONIC
 if(ultrasonic.valid(0))snprintf(wellDistance,sizeof(wellDistance),"%u",ultrasonic.distance(0));else strcpy(wellDistance,"null");
 if(ultrasonic.valid(1))snprintf(distance,sizeof(distance),"%u",ultrasonic.distance(1));else strcpy(distance,"null");
#else
 strcpy(wellDistance,"null");
 if(sensors.ultraValid)snprintf(distance,sizeof(distance),"%u",ultrasonic.distance());else strcpy(distance,"null");
#endif
 if(soilRawAvailable)snprintf(raw,sizeof(raw),"%u",soilRaw);else strcpy(raw,"null");
 if(sensors.soilValid)snprintf(soil,sizeof(soil),"%u",sensors.soil);else strcpy(soil,"null");
 if(sensors.dhtValid){snprintf(temp,sizeof(temp),"%d.%u",temperature10/10,temperature10%10);snprintf(air,sizeof(air),"%u.%u",air10/10,air10%10);}else {strcpy(temp,"null");strcpy(air,"null");}
#ifdef HYDRA_PHYSICAL_DIAGNOSTIC
 for(uint8_t i=0;i<2;i++)strcpy(f[i],!(maximumValid&(1<<i))?"null":floats[i].value?"true":"false");
 SD_PRINTF(data,sizeof(tx)-44,"{\"type\":\"diagnostic\",\"readOnly\":true,\"modo\":\"MANUAL\",\"solo_bruto\":%s,\"temperatura\":%s,\"umidade_ar\":%s,\"poco_mm\":%s,\"caixa_mm\":%s,\"boias_max\":[%s,%s],\"alertas\":%u}",raw,temp,air,wellDistance,distance,f[0],f[1],control.alerts);
 queue(data);telemetryAt=now;return;
#endif
 if(sensors.ultraValid)snprintf(box,sizeof(box),"%u",sensors.boxPercent);else strcpy(box,"null");
 for(uint8_t i=0;i<5;i++)strcpy(f[i],!(sensors.validFloats&(1<<i))?"null":sensors.floats[i]?"true":"false");
 SD_PRINTF(data,sizeof(tx)-44,"{\"type\":\"state\",\"solo\":%s,\"solo_bruto\":%s,\"temperatura\":%s,\"umidade_ar\":%s,\"caixa\":%s,\"boias\":[%s,%s,%s,%s,%s],\"pumps\":[%s,%s,%s],\"modo\":\"%s\",\"alertas\":%u}",soil,raw,temp,air,box,f[0],f[1],f[2],f[3],f[4],control.pumps[0]?"true":"false",control.pumps[1]?"true":"false",control.pumps[2]?"true":"false",control.mode==Sda::AUTO?"AUTO":"MANUAL",control.alerts);
 // Distância bruta adicional, sem trocar o percentual legado usado nas travas.
 const size_t length=strlen(data);if(length+40<sizeof(tx)-44){data[length-1]=0;SD_PRINTF(data+length-1,sizeof(tx)-44-length+1,",\"caixa_mm\":%s,\"poco_mm\":%s}",distance,wellDistance);}
 queue(data);telemetryAt=now;
#endif
}
void setup(){
#ifdef HYDRA_INTEGRATED_OPERATIONAL
 TCCR1A=0;TCCR1B=_BV(CS11)|_BV(CS10);TCNT1=0;
 if(Config::SOURCE_PIN!=255)pinMode(Config::SOURCE_PIN,INPUT_PULLUP);
#endif
#ifdef HYDRA_PHYSICAL_DIAGNOSTIC
 // Relés devem estar FISICAMENTE isolados: alta impedância não garante OFF do módulo.
 for(uint8_t i=0;i<3;i++){digitalWrite(Config::RELAY_PINS[i],LOW);pinMode(Config::RELAY_PINS[i],INPUT);}
#endif
 // Define nível inativo ANTES de transformar os pinos em saídas.
#ifdef HYDRA_INTEGRATED_OPERATIONAL
 // Até saídas não autorizadas ficam explicitamente inativas após setup.
 for(uint8_t i=0;i<3;i++){digitalWrite(Config::RELAY_PINS[i],Config::RELAY_OFF);pinMode(Config::RELAY_PINS[i],OUTPUT);}
#else
 for(uint8_t i=0;i<3;i++)if(Config::PUMP_OUTPUT_ENABLED[i]){digitalWrite(Config::RELAY_PINS[i],Config::RELAY_OFF);pinMode(Config::RELAY_PINS[i],OUTPUT);}
#endif
 for(uint8_t i=0;i<Config::FLOAT_COUNT;i++)pinMode(Config::FLOAT_PINS[i],INPUT_PULLUP);
 if(Config::BUZZER_ENABLED){digitalWrite(Config::BUZZER_PIN,LOW);pinMode(Config::BUZZER_PIN,OUTPUT);}
#ifdef HYDRA_DUAL_ULTRASONIC
 ultrasonic.begin();pinMode(Config::DHT_PIN,INPUT_PULLUP);
#else
 digitalWrite(Config::TRIG_PIN,LOW);pinMode(Config::TRIG_PIN,OUTPUT);pinMode(Config::ECHO_PIN,INPUT);pinMode(Config::DHT_PIN,INPUT_PULLUP);
#endif
#ifndef HYDRA_LIBRARY_ACQUISITION
 oldPortB=PINB;oldPortC=PINC;
 *digitalPinToPCMSK(Config::DHT_PIN)|=_BV(digitalPinToPCMSKbit(Config::DHT_PIN));
 *digitalPinToPCICR(Config::DHT_PIN)|=_BV(digitalPinToPCICRbit(Config::DHT_PIN));
#ifndef HYDRA_DUAL_ULTRASONIC
 PCMSK1|=_BV(PCINT9);PCICR|=_BV(PCIE1);
#endif
#endif
 ADMUX=_BV(REFS0);ADCSRA=_BV(ADEN)|_BV(ADPS2)|_BV(ADPS1)|_BV(ADPS0);DIDR0|=_BV(ADC0D);
 wdt_enable(Config::WATCHDOG_PRESCALER);
 Serial.begin(Config::BAUD);
#ifdef HYDRA_PHYSICAL_DIAGNOSTIC
 queue("{\"type\":\"boot\",\"manualSafe\":true,\"readOnly\":true,\"profile\":\"UNO_SENSOR_DIAG_V3\",\"baud\":115200,\"physicalFloatCount\":2}");
#elif defined(HYDRA_CANDIDATE_TEST)
 queue("{\"type\":\"boot\",\"manualSafe\":true,\"testOnly\":true,\"physicalFloatCount\":2}");
#elif defined(HYDRA_INTEGRATED_OPERATIONAL)
 char* boot=tx+44;
 SD_PRINTF(boot,sizeof(tx)-44,"{\"type\":\"boot\",\"manualSafe\":true,\"profile\":\"UNO_3P_2F_INTEGRATED\",\"physicalFloatCount\":2,\"baud\":%lu,\"testOnly\":%s,\"configHash\":\"%S\"}",(unsigned long)Config::BAUD,HYDRA_PROFILE_TEST_ONLY?"true":"false",PSTR(HYDRA_PROFILE_HASH));queue(boot);
#elif defined(HYDRA_REAL_FLOATS_TEST)
 queue("{\"type\":\"boot\",\"manualSafe\":true,\"physicalFloatCount\":2}");
#else
 queue("{\"type\":\"boot\",\"manualSafe\":true}");
#endif
}
void loop(){
 uint32_t now=controlNow();const uint32_t us=micros();
 // Comandos completos têm precedência sobre a próxima aquisição.
 flushTx();readSerial();
 if(txAt>=txLength&&rxReady){commandLine(now);rxReady=false;rxOverflow=false;rxLength=0;}
 updateFloats(now);updateSoil(now);updateDht(now,us);updateUltrasonic(now,us);
 now=controlNow();
 control.step(sensors,now);applyRelays();buzzer(now);
 flushTx();readSerial();
 if(txAt>=txLength&&rxReady){commandLine(now);rxReady=false;rxOverflow=false;rxLength=0;}
 else if(txAt>=txLength&&Sda::elapsed(now,telemetryAt)>=Config::TELEMETRY_MS
#ifdef HYDRA_INTEGRATED_OPERATIONAL
 &&!acquisitionPermit
#endif
 )telemetry(now);
 wdt_reset();
}
