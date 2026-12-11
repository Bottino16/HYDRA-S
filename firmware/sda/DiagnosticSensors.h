#pragma once
#include <Arduino.h>
#include <DHT.h>
#include "Config.h"
#include "src/HcSr04Monitor.h"
// Aquisição compartilhada. No operacional, DHT exige janela serial reservada.
class DiagnosticSensors {
 public:
 MonHc::Monitor core;
 DHT dht;
 uint32_t (*clockUs)();
 DiagnosticSensors(uint32_t (*clock)()=micros):dht(Config::DHT_PIN,DHT11),clockUs(clock){}
 void begin(){for(uint8_t i=0;i<2;i++){digitalWrite(Config::ULTRA_TRIG[i],LOW);pinMode(Config::ULTRA_TRIG[i],OUTPUT);pinMode(Config::ULTRA_ECHO[i],INPUT);}dht.begin();core=MonHc::Monitor(clockUs());}
 void tick(uint32_t){
  const uint32_t now=clockUs();core.step(now);const int8_t id=core.arm(now);if(id<0)return;
  // ECHO já HIGH antes do disparo não é confirmação de distância.
  if(digitalRead(Config::ULTRA_ECHO[id])!=LOW){core.edge(id,core.ticket,false,clockUs());return;}
  digitalWrite(Config::ULTRA_TRIG[id],LOW);delayMicroseconds(3);
  digitalWrite(Config::ULTRA_TRIG[id],HIGH);delayMicroseconds(10);digitalWrite(Config::ULTRA_TRIG[id],LOW);
  // No AVR pulseIn() conta ciclos e perde o tempo gasto na ISR da UART.
  // A 115200 um comando concorrente pode distorcer o eco e invalidar a mediana.
  // pulseInLong usa micros(), mantendo as interrupções e o mesmo timeout.
#ifdef HYDRA_INTEGRATED_OPERATIONAL
  const uint32_t pulse=pulseInLong(Config::ULTRA_ECHO[id],HIGH,30000UL),end=clockUs();
#else
  const uint32_t pulse=pulseIn(Config::ULTRA_ECHO[id],HIGH,30000UL),end=clockUs();
#endif
  if(!pulse){core.step(end);return;}
  // Preserva mediana, faixa nominal, intervalo entre canais e invalidação.
  if(core.edge(id,core.ticket,true,end-pulse))core.edge(id,core.ticket,false,end);
 }
 bool valid(uint8_t id)const{return core.healthy&&core.channels[id].status==MonHc::OK;}
 uint16_t distance(uint8_t id)const{return core.channels[id].mm;}
};
