#pragma once
#include <stdint.h>
// Journal exclusivo de identificação observadora. Não é a política AUT-2.
namespace Obs {
inline uint32_t readBoot(const uint8_t* p){return uint32_t(p[4])|(uint32_t(p[5])<<8)|(uint32_t(p[6])<<16)|(uint32_t(p[7])<<24);}
inline bool bootValid(const uint8_t* p){uint16_t sum=0;for(uint8_t i=0;i<12;i++)sum+=p[i];if(p[0]!='M'||p[1]!='O'||p[2]!=1||p[3]||!readBoot(p)||p[14]||p[15]!=0xa5||p[12]!=uint8_t(sum)||p[13]!=uint8_t(sum>>8))return false;for(uint8_t i=0;i<4;i++)if(p[8+i]!=uint8_t(~p[4+i]))return false;return true;}
inline void bootRecord(uint8_t* p,uint32_t n){p[0]='M';p[1]='O';p[2]=1;p[3]=0;uint16_t sum=0;for(uint8_t i=0;i<4;i++){p[4+i]=n>>(i*8);p[8+i]=~p[4+i];}for(uint8_t i=0;i<12;i++)sum+=p[i];p[12]=sum;p[13]=sum>>8;p[14]=0;p[15]=0xa5;}
template<class Nvm> bool commitBoot(Nvm& nvm,uint8_t offset,uint32_t epoch){uint8_t p[16];bootRecord(p,epoch);nvm.update(offset+15,0);for(uint8_t i=0;i<15;i++)nvm.update(offset+i,p[i]);nvm.update(offset+15,0xa5);for(uint8_t i=0;i<16;i++)if(nvm.read(offset+i)!=p[i])return false;return true;}
template<class Nvm> bool nextBoot(Nvm& nvm,bool provision,uint32_t& epoch){
 uint8_t a[16],b[16];bool blank=true;for(uint8_t i=0;i<16;i++){a[i]=nvm.read(i);b[i]=nvm.read(i+16);blank=blank&&a[i]==255&&b[i]==255;}
 if(blank){if(!provision||!commitBoot(nvm,0,1)||!commitBoot(nvm,16,2))return false;epoch=2;return true;}
 // Uma cópia inválida não autoriza retornar à época antiga.
 if(!bootValid(a)||!bootValid(b))return false;
 const uint32_t x=readBoot(a),y=readBoot(b),hi=x>y?x:y,lo=x>y?y:x;
 if(hi==0xffffffffUL||hi-lo!=1)return false;
 epoch=hi+1;return commitBoot(nvm,x<y?0:16,epoch);
}
}
