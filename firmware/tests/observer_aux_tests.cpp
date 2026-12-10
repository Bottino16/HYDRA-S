#include "../monitoring-readonly/BootEpoch.h"
#include "../monitoring-readonly/Sha256.h"
#include <string.h>
extern "C" {volatile uint8_t obsAuxDone=0,obsAuxReady=0,obsAuxChecks[8]={};volatile char obsAuxHash[65]={};}
struct FakeNvm {
 uint8_t bytes[32];int16_t remaining=-1;
 FakeNvm(){memset(bytes,255,32);}
 uint8_t read(uint8_t at){return bytes[at];}
 void update(uint8_t at,uint8_t value){if(remaining==0)return;if(remaining>0)remaining--;bytes[at]=value;}
};
int main(){
 uint32_t epoch=0;FakeNvm n;
 obsAuxChecks[0]=!Obs::nextBoot(n,false,epoch);
 obsAuxChecks[1]=Obs::nextBoot(n,true,epoch)&&epoch==2;
 obsAuxChecks[2]=Obs::nextBoot(n,false,epoch)&&epoch==3;
 n.bytes[0]^=1;obsAuxChecks[3]=!Obs::nextBoot(n,false,epoch);
 FakeNvm max;Obs::bootRecord(max.bytes,0xfffffffeUL);Obs::bootRecord(max.bytes+16,0xffffffffUL);obsAuxChecks[4]=!Obs::nextBoot(max,false,epoch);
 FakeNvm cut;cut.remaining=10;obsAuxChecks[5]=!Obs::nextBoot(cut,true,epoch);cut.remaining=-1;obsAuxChecks[6]=!Obs::nextBoot(cut,true,epoch);
 FakeNvm duplicate;Obs::bootRecord(duplicate.bytes,4);Obs::bootRecord(duplicate.bytes+16,4);obsAuxChecks[7]=!Obs::nextBoot(duplicate,false,epoch);
 const uint16_t lengths[6]={0,3,55,56,64,1000};
 for(uint8_t v=0;v<6;v++){
  Obs::Sha256 sha;for(uint16_t i=0;i<lengths[v];i++)sha.put(v==1?'a'+i:'a');char hex[65];sha.hex(hex);for(uint8_t i=0;i<65;i++)obsAuxHash[i]=hex[i];obsAuxReady=1;while(obsAuxReady){}
 }
 obsAuxDone=1;while(true){}
}
