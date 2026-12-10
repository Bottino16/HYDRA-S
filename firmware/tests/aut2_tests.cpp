#include "support/Aut2Control.h"
extern "C" {volatile uint8_t aut2Ready=0,aut2Done=0,aut2Mailbox[19]={};}
Sda::Input good(uint32_t now){Sda::Input s;s.validFloats=31;s.floats[0]=s.floats[1]=s.floats[3]=true;s.soil=10;s.boxPercent=50;s.soilValid=s.ultraValid=s.dhtValid=true;s.floatAt=s.soilAt=s.ultraAt=s.dhtAt=now;return s;}
void emit(const Aut2::Controller &c,bool accepted){
 const Sda::Control &s=c.state();aut2Mailbox[0]=accepted;aut2Mailbox[1]=c.status();aut2Mailbox[2]=s.mode;
 uint8_t bits=0,requests=0;for(uint8_t i=0;i<3;i++){if(s.pumps[i])bits|=1<<i;if(s.requested[i])requests|=1<<i;aut2Mailbox[7+i]=s.reasons[i];}
 aut2Mailbox[3]=bits;aut2Mailbox[4]=requests;aut2Mailbox[5]=s.alerts&255;aut2Mailbox[6]=s.alerts>>8;aut2Mailbox[10]=c.available();
 for(uint8_t i=0;i<4;i++){aut2Mailbox[11+i]=(c.rev()>>(8*i))&255;aut2Mailbox[15+i]=(c.seq()>>(8*i))&255;}
 aut2Ready=1;while(aut2Ready){};
}
int main(){
 for(uint8_t mask=0;mask<32;mask++)for(uint8_t valid=0;valid<32;valid++)for(uint8_t id=1;id<=3;id++){
  Aut2::Controller c;Sda::Input s=good(5000);s.validFloats=valid;
  for(uint8_t i=0;i<5;i++)s.floats[i]=mask&(1<<i);
  s.boxPercent=s.floats[4]?100:s.floats[3]?50:0;
  c.connect(1,1,1,5000);bool ok=c.manual(true,1,1,0,1,id,true,4000,s,5000);emit(c,ok);
 }
 // Gerado pelo runner somente com constantes de fixtures locais, sem serial.
 #include "aut2-scenarios.inc"
 aut2Done=1;while(true){};
}
