#include "support/HcSr04Monitor.h"
extern "C" {volatile uint8_t hcReady=0,hcDone=0,hcMailbox[40]={};volatile uint16_t hcObjectBytes=sizeof(MonHc::Monitor);}
void emit(const MonHc::Monitor& c,uint8_t outcome){
 for(uint8_t i=0;i<2;i++){
  const MonHc::Reading& r=c.channels[i];uint8_t at=i*16;hcMailbox[at++]=r.status;hcMailbox[at++]=r.count;
  const uint16_t mm=r.status==MonHc::OK?r.mm:0;hcMailbox[at++]=mm&255;hcMailbox[at++]=mm>>8;
  const uint32_t fields[3]={r.status==MonHc::OK?r.raw:0,r.at,r.sequence};
  for(uint8_t f=0;f<3;f++)for(uint8_t b=0;b<4;b++)hcMailbox[at++]=uint8_t(fields[f]>>(8*b));
 }
 hcMailbox[32]=c.active+1;hcMailbox[33]=c.phase;hcMailbox[34]=c.healthy;
 for(uint8_t b=0;b<4;b++)hcMailbox[35+b]=uint8_t(c.ticket>>(8*b));hcMailbox[39]=outcome;
 hcReady=1;while(hcReady){};
}
int main(){
 // Gerado pelo runner, contendo somente eventos de pulsos em RAM.
 #include "hc-scenarios.inc"
 hcDone=1;while(true){};
}
