#pragma once
// INT-AUT-2: contratos de registro/relógio para harness em RAM. Sem EEPROM ou I/O.
#include <stdint.h>
#include <string.h>
namespace IntAut2 {
const uint8_t SIZE=32;
inline uint32_t read32(const uint8_t* p){return uint32_t(p[0])|(uint32_t(p[1])<<8)|(uint32_t(p[2])<<16)|(uint32_t(p[3])<<24);}
inline void write32(uint8_t* p,uint32_t n){for(uint8_t i=0;i<4;i++)p[i]=uint8_t(n>>(8*i));}
inline uint32_t digest(const uint8_t* p){uint32_t h=2166136261UL;for(uint8_t i=0;i<27;i++)h=(h^p[i])*16777619UL;return h;}
inline void encode(uint8_t* p,uint8_t domain,uint32_t identity,uint32_t generation,uint32_t epoch,uint32_t revision){
 memset(p,0,SIZE);p[0]=0x48;p[1]=0x59;p[2]=1;p[3]=domain;
 write32(p+4,identity);write32(p+8,generation);write32(p+12,epoch);write32(p+16,revision);
 p[20]=1;write32(p+27,digest(p));p[31]=0xa5;
}
inline bool valid(const uint8_t* p,uint8_t domain,uint32_t identity){
 if((domain!=1&&domain!=2)||!identity||p[0]!=0x48||p[1]!=0x59||p[2]!=1||p[3]!=domain||read32(p+4)!=identity||!read32(p+8)||!read32(p+12)||p[20]!=1||p[31]!=0xa5||read32(p+27)!=digest(p))return false;
 for(uint8_t i=21;i<27;i++)if(p[i])return false;return true;
}
inline bool recover(const uint8_t* image,const uint8_t* anchor,uint8_t domain,uint32_t identity){
 if(!valid(anchor,domain,identity))return false;
 uint8_t matches=0;for(uint8_t slot=0;slot<2;slot++){
  const uint8_t* p=image+slot*SIZE;if(!valid(p,domain,identity))continue;
  bool same=memcmp(p,anchor,SIZE)==0;
  if(read32(p+8)>read32(anchor+8)||read32(p+12)>read32(anchor+12)||read32(p+16)>read32(anchor+16)||(read32(p+8)==read32(anchor+8)&&!same))return false;
  if(same)matches++;
 }
 return matches==1;
}
// Storage e Anchor deste harness são RAM. Não fornece driver EEPROM/flash.
template<class Storage,class Anchor> class Journal {
 Storage& nvm;Anchor& anchor;uint8_t domain,record[SIZE]={};uint32_t identity;bool healthy=true;
 bool fail(){healthy=false;return false;}
 bool commit(uint32_t epoch,uint32_t revision){
  if(!healthy)return false;
  uint8_t image[64],current[SIZE],next[SIZE];
  if(!nvm.read(image)||!anchor.read(current)||memcmp(current,record,SIZE)||!recover(image,current,domain,identity)||read32(record+8)==0xffffffffUL)return fail();
  encode(next,domain,identity,read32(record+8)+1,epoch,revision);
  if(!anchor.compareAndSwap(record,next))return fail();
  uint8_t at=memcmp(image,record,SIZE)==0?SIZE:0;
  if(!nvm.write(at+31,0))return fail();
  for(uint8_t i=0;i<31;i++)if(!nvm.write(at+i,next[i]))return fail();
  if(!nvm.write(at+31,next[31])||!nvm.read(image)||!recover(image,next,domain,identity))return fail();
  memcpy(record,next,SIZE);return true;
 }
 public:
 Journal(Storage& n,Anchor& a,uint8_t d,uint32_t id):nvm(n),anchor(a),domain(d),identity(id){uint8_t image[64];if(!anchor.read(record)||!nvm.read(image)||!recover(image,record,domain,identity))healthy=false;}
 bool available()const{return healthy;}
 const uint8_t* snapshot()const{return record;}
 bool verify(){uint8_t image[64],current[SIZE];if(!healthy||!anchor.read(current)||memcmp(current,record,SIZE)||!nvm.read(image)||!recover(image,record,domain,identity))return fail();return true;}
 bool boot(){if(read32(record+12)==0xffffffffUL)return false;return commit(read32(record+12)+1,read32(record+16));}
 bool suspend(uint32_t revision){if(revision<read32(record+16))return false;if(revision==read32(record+16))return verify();return commit(read32(record+12),revision);}
};
class Clock {
 uint32_t raw;uint64_t owner,total=0;bool healthy=true;
 public:
 Clock(uint32_t r=0,uint64_t o=0):raw(r),owner(o){healthy=o<=9007199254740991ULL;}
 bool advance(uint32_t r,uint64_t o){
  if(!healthy||o>9007199254740991ULL||o<owner||o-owner>=0x80000000ULL||uint32_t(r-raw)!=o-owner){healthy=false;return false;}
  total+=o-owner;raw=r;owner=o;return true;
 }
 uint64_t elapsed()const{return total;}
 bool available()const{return healthy;}
};
}
