#pragma once
// Somente harness em computador. Não incluído pelo sketch sda.ino.
#include "../../sda/Control.h"
namespace Aut2 {
enum Policy:uint8_t {UNKNOWN,SUSPENDED,ENABLED};
class Controller {
 Sda::Control core;
 uint32_t boot=0,link=0,profile=0,revision=0,sequence=0,peer=0;
 bool connected=false;Policy policy=UNKNOWN;
 void expire(uint32_t now){if(connected&&Sda::elapsed(now,peer)>=Config::HEARTBEAT_MS)disconnect(now);}
 void hold(uint32_t now,Policy p){core.setMode(Sda::MANUAL,now);core.clearAutoDemand();policy=p;}
 bool valid(bool auth,uint32_t b,uint32_t l,uint32_t r,uint32_t q,bool advance)const{return auth&&connected&&b==boot&&l==link&&q>sequence&&(advance?r>revision:r==revision);}
 public:
 Controller(uint32_t now=0):core(now){core.setMode(Sda::MANUAL,now);}
 const Sda::Control &state()const{return core;}
 Policy status()const{return policy;}
 uint32_t rev()const{return revision;}
 uint32_t seq()const{return sequence;}
 bool available()const{return connected;}
 bool connect(uint32_t b,uint32_t l,uint32_t p,uint32_t now){
  if(!b||!l||!p||b<boot||(b==boot&&l<=link))return false;
  hold(now,SUSPENDED);boot=b;link=l;profile=p;sequence=0;peer=now;connected=true;return true;
 }
 bool heartbeat(uint32_t b,uint32_t l,uint32_t now){expire(now);if(!connected||b!=boot||l!=link)return false;peer=now;return true;}
 void disconnect(uint32_t now){connected=false;hold(now,UNKNOWN);}
 bool suspend(bool auth,uint32_t b,uint32_t l,uint32_t r,uint32_t q,uint32_t now){
  expire(now);
  if(!valid(auth,b,l,r,q,true))return false;
  revision=r;sequence=q;peer=now;hold(now,SUSPENDED);return true;
 }
 bool resume(bool auth,uint32_t b,uint32_t l,uint32_t r,uint32_t q,uint32_t p,const Sda::Input &s,uint32_t now){
  expire(now);
  if(!valid(auth,b,l,r,q,true)||r==0xffffffffUL||q==0xffffffffUL||p!=profile||policy!=SUSPENDED)return false;
  for(uint8_t i=0;i<3;i++)if(core.pumps[i])return false;
  Sda::Control probe=core;probe.heartbeat(now);probe.step(s,now);
  for(uint8_t i=0;i<3;i++)if(probe.reasons[i]==Sda::SENSOR||probe.reasons[i]==Sda::BOOT)return false;
  revision=r;sequence=q;peer=now;core.clearAutoDemand();core.setMode(Sda::AUTO,now);policy=ENABLED;return true;
 }
 bool manual(bool auth,uint32_t b,uint32_t l,uint32_t r,uint32_t q,uint8_t id,bool on,uint32_t ms,const Sda::Input &s,uint32_t now){
  expire(now);
  if(!valid(auth,b,l,r,q,false)||q==0xffffffffUL||(on&&r==0xffffffffUL)||policy!=SUSPENDED||id<1||id>3||(on&&(!ms||ms>Config::MAX_CYCLE_MS[id-1])))return false;
  sequence=q;peer=now;if(!core.request(id,on,now,ms))return false;
  tick(s,now);Sda::Reason reason=core.reasons[id-1];
  if(on&&reason!=Sda::OK&&reason!=Sda::CAPACITY&&reason!=Sda::START_GAP){core.request(id,false,now);return false;}
  return true;
 }
 void tick(const Sda::Input &s,uint32_t now){
  expire(now);
  // Refresh interno apenas para delegar guardas ao motor legado, não à rede.
  core.heartbeat(now);core.step(s,now);if(policy!=ENABLED)core.clearAutoDemand();
  if(!connected)core.alerts|=Sda::LINK_LOST;
 }
};
}
