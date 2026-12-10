#pragma once
#include <Arduino.h>
// Configuração física OBRIGATÓRIA. O perfil abaixo é exclusivo de compilação/emulação.
#if defined(MON_TEST_PROFILE) && MON_TEST_PROFILE != 1
#error "MON_TEST_PROFILE_INVALID: use exclusivamente MON_TEST_PROFILE=1 em computador"
#endif
#if defined(MON_TEST_PROFILE) && defined(MON_HARDWARE_PROFILE)
#error "MON_PROFILE_CONFLICT: TEST e HARDWARE nao podem coexistir"
#elif defined(MON_HARDWARE_PROFILE)
#include "HardwareProfile.pending.h"
#elif !defined(MON_TEST_PROFILE)
#error "MON_HARDWARE_PROFILE_BLOCKED: perfil fisico pendente de revisao e autorizacao"
#endif
#ifdef MON_TEST_PROFILE
#ifndef MON_POCO_TRIG
#define MON_POCO_TRIG 17
#endif
#ifndef MON_POCO_ECHO
#define MON_POCO_ECHO 18
#endif
#ifndef MON_CAIXA_TRIG
#define MON_CAIXA_TRIG 16
#endif
#ifndef MON_CAIXA_ECHO
#define MON_CAIXA_ECHO 15
#endif
#define MON_DEVICE_ID "MON_TEST"
#define MON_POCO_ID "P_TEST"
#define MON_CAIXA_ID "C_TEST"
#define MON_PROVISION_EMPTY_BOOT 1
#define MON_WIRE_SOURCE "TEST"
#define MON_WIRE_NAMESPACE "HYDRA_MON_TEST"
#else
#define MON_WIRE_SOURCE "HARDWARE"
#define MON_WIRE_NAMESPACE "HYDRA_MON_HW"
#endif
#define MON_OBSERVER_BUILD "MON-HW-7"
#if !defined(MON_POCO_TRIG) || !defined(MON_POCO_ECHO) || !defined(MON_CAIXA_TRIG) || !defined(MON_CAIXA_ECHO)
#error "MON_PIN_MAP_REQUIRED: mapa fisico pendente; perfil MON_TEST_PROFILE apenas em emulacao"
#endif
#if !defined(MON_DEVICE_ID) || !defined(MON_POCO_ID) || !defined(MON_CAIXA_ID)
#error "MON_ID_REQUIRED: identidade explicita obrigatoria"
#endif
#ifndef MON_PROVISION_EMPTY_BOOT
#define MON_PROVISION_EMPTY_BOOT 0
#endif
#if !defined(__AVR_ATmega328P__) || F_CPU != 16000000UL
#error "MON_UNO_ONLY: ATmega328P 16 MHz"
#endif
namespace ObsConfig {
constexpr uint8_t trig[2]={MON_POCO_TRIG,MON_CAIXA_TRIG},echo[2]={MON_POCO_ECHO,MON_CAIXA_ECHO};
constexpr bool permitted(uint8_t p){return p>=12&&p<=19&&p!=14;}
static_assert(permitted(trig[0])&&permitted(trig[1])&&permitted(echo[0])&&permitted(echo[1]),"MON_RESERVED_PIN: UART, boias, reles, buzzer, DHT ou solo");
static_assert(trig[0]!=trig[1]&&trig[0]!=echo[0]&&trig[0]!=echo[1]&&trig[1]!=echo[0]&&trig[1]!=echo[1]&&echo[0]!=echo[1],"MON_DUPLICATE_PIN");
constexpr bool ascii(char c){return (c>='A'&&c<='Z')||(c>='a'&&c<='z')||(c>='0'&&c<='9')||c=='_'||c=='-';}
constexpr bool id(const char* p,uint8_t n=0){return *p?(n<16&&ascii(*p)&&id(p+1,n+1)):n>0;}
constexpr bool same(const char* a,const char* b){return *a==*b&&(*a==0||same(a+1,b+1));}
static_assert(id(MON_DEVICE_ID)&&id(MON_POCO_ID)&&id(MON_CAIXA_ID),"MON_INVALID_ID");
static_assert(!same(MON_POCO_ID,MON_CAIXA_ID),"MON_DUPLICATE_SENSOR_ID");
constexpr uint32_t baud=115200,cycleUs=100000,timeoutUs=30000;
constexpr uint8_t queueSize=8;
}
