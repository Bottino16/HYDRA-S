#pragma once
#include "ObserverConfig.h"
#include "Sha256.h"
#include <stdio.h>
#include <string.h>
namespace Obs {
inline void decimal(uint64_t value,char* out){char rev[17];uint8_t n=0;do{rev[n++]='0'+value%10;value/=10;}while(value&&n<17);for(uint8_t i=0;i<n;i++)out[i]=rev[n-1-i];out[n]=0;}
inline bool announcement(char* out,size_t size,uint32_t boot,uint64_t emitted){
 char session[10],tick[18],hash[65];snprintf_P(session,sizeof(session),PSTR("T%08lx"),(unsigned long)boot);decimal(emitted,tick);
 int n=snprintf_P(out,size,PSTR("[\"HYDRA_MON_INFO\",2,\"boot\",\"" MON_WIRE_SOURCE "\",\"" MON_OBSERVER_BUILD "\",\"%s\",%lu,\"%s\",[\"%s\",\"%s\"],\"us\",\"mm\",%s]"),MON_DEVICE_ID,(unsigned long)boot,session,MON_POCO_ID,MON_CAIXA_ID,tick);
 if(!boot||n<0||size_t(n)>=size)return false;Sha256 sha;sha.text(out);sha.hex(hash);
 n=snprintf_P(out,size,PSTR("{\"namespace\":\"HYDRA_MON_INFO\",\"version\":2,\"type\":\"boot\",\"source\":\"" MON_WIRE_SOURCE "\",\"build\":\"" MON_OBSERVER_BUILD "\",\"deviceId\":\"%s\",\"boot\":%lu,\"session\":\"%s\",\"sensors\":[\"%s\",\"%s\"],\"rawUnit\":\"us\",\"distanceUnit\":\"mm\",\"emittedUs\":%s,\"checksum\":\"%s\"}\n"),MON_DEVICE_ID,(unsigned long)boot,session,MON_POCO_ID,MON_CAIXA_ID,tick,hash);
 return n>0&&size_t(n)<size;
}
inline bool frame(char* out,size_t size,uint32_t boot,uint32_t seq,uint8_t channel,uint64_t started,uint32_t pulse,uint32_t delay,bool complete){
 if(!boot||channel>1||started>9007199254740991ULL)return false;
 // Reutiliza o buffer TX para o material do hash antes de montar a linha.
 char session[10],tick[18],p[12],d[12],hash[65];char* canonical=out;
 snprintf_P(session,sizeof(session),PSTR("T%08lx"),(unsigned long)boot);decimal(started,tick);
 if(complete){snprintf_P(p,sizeof(p),PSTR("%lu"),(unsigned long)pulse);snprintf_P(d,sizeof(d),PSTR("%lu"),(unsigned long)delay);}else{strcpy(p,"null");strcpy(d,"null");}
 const char* sensor=channel?MON_CAIXA_ID:MON_POCO_ID;
 const int count=snprintf_P(canonical,size,PSTR("[\"" MON_WIRE_NAMESPACE "\",2,\"" MON_WIRE_SOURCE "\",\"%s\",\"%s\",%lu,%lu,\"%s\",%u,%s,%s,%s]"),MON_DEVICE_ID,session,(unsigned long)boot,(unsigned long)seq,sensor,channel,tick,p,d);
 if(count<0||size_t(count)>=size)return false;
 Sha256 sha;sha.text(canonical);sha.hex(hash);
 const int n=snprintf_P(out,size,PSTR("{\"namespace\":\"" MON_WIRE_NAMESPACE "\",\"version\":2,\"source\":\"" MON_WIRE_SOURCE "\",\"deviceId\":\"%s\",\"session\":\"%s\",\"boot\":%lu,\"sequence\":%lu,\"sensorId\":\"%s\",\"channel\":%u,\"startedUs\":%s,\"pulseUs\":%s,\"riseDelayUs\":%s,\"checksum\":\"%s\"}\n"),MON_DEVICE_ID,session,(unsigned long)boot,(unsigned long)seq,sensor,channel,tick,p,d,hash);
 return n>0&&size_t(n)<size;
}
}
