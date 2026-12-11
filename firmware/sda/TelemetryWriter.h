#pragma once
#include "Protocol.h"
// Escrita limitada sem heap nem listas longas de argumentos no ATmega328P.
struct TelemetryWriter {
 char* out;uint16_t size,at=0;bool good=true;
 TelemetryWriter(char* p,uint16_t n):out(p),size(n){out[0]=0;}
 void character(char c){if(at+1>=size){good=false;return;}out[at++]=c;out[at]=0;}
 void text(PGM_P value){char c;while((c=pgm_read_byte(value++)))character(c);}
 void number(uint32_t value){char small[11];SD_PRINTF(small,sizeof(small),"%lu",(unsigned long)value);for(char* p=small;*p;p++)character(*p);}
 void decimal10(uint16_t value){number(value/10);character('.');number(value%10);}
 void boolean(bool value){text(value?PSTR("true"):PSTR("false"));}
 void missing(){text(PSTR("null"));}
};
