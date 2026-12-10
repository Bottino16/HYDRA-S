#include "support/IntAut2Persistence.h"
extern "C" {volatile uint8_t intAut2Ready=0,intAut2Done=0,intAut2Mailbox[35]={};}
void publish(){intAut2Ready=1;while(intAut2Ready){};}
void recordReport(const uint8_t* p,const uint8_t* image,const uint8_t* anchor,uint8_t domain,uint32_t identity){
 for(uint8_t i=0;i<35;i++)intAut2Mailbox[i]=0;
 for(uint8_t i=0;i<32;i++)intAut2Mailbox[i]=p[i];
 intAut2Mailbox[32]=IntAut2::valid(p,domain,identity);
 intAut2Mailbox[33]=IntAut2::recover(image,anchor,domain,identity);publish();
}
void clockReport(IntAut2::Clock& clock,bool accepted){
 for(uint8_t i=0;i<35;i++)intAut2Mailbox[i]=0;
 intAut2Mailbox[0]=accepted;intAut2Mailbox[1]=clock.available();
 for(uint8_t i=0;i<8;i++)intAut2Mailbox[2+i]=uint8_t(clock.elapsed()>>(8*i));publish();
}
struct FakeNvm {
 uint8_t bytes[64];uint16_t writes=0,cut=0xffff;bool drop=false;
 bool read(uint8_t* out){memcpy(out,bytes,64);return true;}
 bool write(uint8_t at,uint8_t value){if(writes>=cut)return false;writes++;if(!drop)bytes[at]=value;return true;}
};
struct FakeAnchor {
 uint8_t bytes[32];bool fail=false;
 bool read(uint8_t* out){memcpy(out,bytes,32);return true;}
 bool compareAndSwap(const uint8_t* old,const uint8_t* next){if(fail||memcmp(bytes,old,32))return false;memcpy(bytes,next,32);return true;}
};
void blockReport(const uint8_t* p){for(uint8_t i=0;i<35;i++)intAut2Mailbox[i]=i<32?p[i]:0;publish();}
void journalCase(uint8_t cut,bool anchorFail,bool drop,uint8_t domain){
 FakeNvm n;FakeAnchor a;IntAut2::encode(a.bytes,domain,1,1,1,0);memset(n.bytes,0xff,64);memcpy(n.bytes,a.bytes,32);
 n.cut=cut;n.drop=drop;a.fail=anchorFail;IntAut2::Journal<FakeNvm,FakeAnchor> j(n,a,domain,1);bool ok=j.boot();
 intAut2Mailbox[0]=ok;intAut2Mailbox[1]=j.available();for(uint8_t i=0;i<32;i++)intAut2Mailbox[2+i]=j.snapshot()[i];
 intAut2Mailbox[34]=IntAut2::recover(n.bytes,a.bytes,domain,1);publish();blockReport(n.bytes);blockReport(n.bytes+32);blockReport(a.bytes);
}
int main(){
 uint8_t p[32],anchor[32],image[64];
 const uint32_t values[3]={0,1,0xffffffffUL};
 for(uint8_t domain=1;domain<=2;domain++)for(uint8_t id=0;id<2;id++)for(uint8_t r=0;r<3;r++){
  uint32_t identity=id?0xffffffffUL:1;
  IntAut2::encode(p,domain,identity,1,2,values[r]);memcpy(anchor,p,32);memset(image,0xff,64);memcpy(image,p,32);
  recordReport(p,image,anchor,domain,identity);
 }
 IntAut2::encode(anchor,1,1,2,3,7);
 for(uint16_t bit=0;bit<256;bit++){
  memcpy(p,anchor,32);p[bit/8]^=uint8_t(1<<(bit%8));memset(image,0xff,64);memcpy(image,p,32);recordReport(p,image,anchor,1,1);
 }
 // Casos de identidade, slot antigo corrompido, duplicação e rollback.
 IntAut2::encode(p,1,1,2,3,7);memcpy(anchor,p,32);memset(image,0xff,64);memcpy(image+32,p,32);
 recordReport(p,image,anchor,1,1);recordReport(p,image,anchor,2,1);recordReport(p,image,anchor,1,2);
 memcpy(image,p,32);recordReport(p,image,anchor,1,1);
 IntAut2::encode(image,1,1,1,2,6);memset(image+32,0xff,32);recordReport(p,image,anchor,1,1);
 memcpy(image,p,32);IntAut2::encode(anchor,1,1,1,2,6);recordReport(p,image,anchor,1,1);
 for(uint8_t cut=0;cut<=33;cut++)journalCase(cut,false,false,1);
 journalCase(33,true,false,1);journalCase(33,false,true,1);journalCase(33,false,false,2);
 // Somente constantes de fixtures de relógio, não comunicação serial.
 #include "int-aut2-clocks.inc"
 intAut2Done=1;while(true){};
}
