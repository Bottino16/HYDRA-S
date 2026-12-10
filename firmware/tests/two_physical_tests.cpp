#define HYDRA_TWO_PUMP_TEST 1
#include "../sda/Control.h"
struct Report {uint32_t checks;uint16_t failures;uint8_t done;uint16_t matrix;uint16_t scenarios;uint16_t first;};
extern "C" {volatile Report report={};volatile uint8_t mailbox[9]={};volatile uint8_t sampleReady=0;}
#define CHECK(x) do{report.checks++;if(!(x)){report.failures++;if(!report.first)report.first=__LINE__;}}while(0)
Sda::Input good(uint32_t now){Sda::Input s;s.validFloats=31;s.floats[0]=s.floats[1]=s.floats[3]=true;s.soil=10;s.boxPercent=60;s.soilValid=s.ultraValid=s.dhtValid=true;s.floatAt=s.soilAt=s.ultraAt=s.dhtAt=now;return s;}
int main(){
 CHECK(!Config::PUMP_OUTPUT_ENABLED[0]);CHECK(Config::PUMP_OUTPUT_ENABLED[1]&&Config::PUMP_OUTPUT_ENABLED[2]);
 for(uint8_t id=2;id<=3;id++){Sda::Control c;uint32_t now=6000;c.setMode(Sda::MANUAL,now);CHECK(!c.request(1,true,now));CHECK(c.request(id,true,now,4000));c.step(good(now),now);CHECK(c.pumps[id-1]&&!c.pumps[0]);CHECK(c.request(id,false,now+1));CHECK(!c.pumps[id-1]);c.step(good(now+11000),now+11000);CHECK(c.mode==Sda::MANUAL&&!c.pumps[0]&&!c.pumps[1]&&!c.pumps[2]);report.scenarios++;}
 Sda::Control c;c.setMode(Sda::AUTO,6000);Sda::Input s=good(6000);s.floats[1]=false;s.soil=80;c.step(s,6000);CHECK(!c.pumps[0]);report.done=1;for(;;){};
}
