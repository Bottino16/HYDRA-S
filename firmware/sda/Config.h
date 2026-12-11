#pragma once
#include <stdint.h>
#if defined(HYDRA_PHYSICAL_DIAGNOSTIC) && (defined(HYDRA_CANDIDATE_TEST) || defined(HYDRA_DUAL_TEST) || defined(HYDRA_TWO_PUMP_TEST))
#error "DIAGNOSTIC_TEST_PROFILE_CONFLICT"
#endif
#ifdef HYDRA_PHYSICAL_DIAGNOSTIC
#define HYDRA_LIBRARY_ACQUISITION 1
#define HYDRA_CANDIDATE_PIN_MAP 1
#define HYDRA_DUAL_ULTRASONIC 1
#define OP_POCO_TRIG 4
#define OP_POCO_ECHO 5
#endif
#ifdef HYDRA_CANDIDATE_TEST
#define HYDRA_CANDIDATE_PIN_MAP 1
// Somente compilação/AVR virtual. Polaridade de ensaio deve ser explícita.
#if !defined(HYDRA_TEST_RELAY_ACTIVE_LOW) || (HYDRA_TEST_RELAY_ACTIVE_LOW != 0 && HYDRA_TEST_RELAY_ACTIVE_LOW != 1)
#error "TEST_RELAY_POLARITY_REQUIRED: definir polaridade FICTICIA do ensaio"
#endif
#if defined(HYDRA_TWO_PUMP_TEST) || defined(HYDRA_DUAL_TEST)
#error "TEST_PROFILE_CONFLICT"
#endif
#define HYDRA_DUAL_ULTRASONIC 1
#define HYDRA_REAL_FLOATS_TEST 1
#define OP_POCO_TRIG 4
#define OP_POCO_ECHO 5
#endif
#ifdef HYDRA_PHYSICAL_PROFILE
#ifdef HYDRA_PROFILE_HEADER
#include HYDRA_PROFILE_HEADER
#define HYDRA_LIBRARY_ACQUISITION 1
#define HYDRA_CANDIDATE_PIN_MAP 1
#define HYDRA_INTEGRATED_OPERATIONAL 1
#define OP_POCO_TRIG 4
#define OP_POCO_ECHO 5
#else
#include "PhysicalProfile.pending.h"
#endif
#define HYDRA_DUAL_ULTRASONIC 1
#endif
#ifdef HYDRA_DUAL_TEST
// Reutiliza exclusivamente o mapa virtual MON-HW: NÃO é uma conexão física aprovada.
#define HYDRA_DUAL_ULTRASONIC 1
#define OP_POCO_TRIG 17
#define OP_POCO_ECHO 18
#endif
// Configuração única: conferir polaridades e calibrar antes de energizar as bombas.
namespace Config {
#if defined(HYDRA_INTEGRATED_OPERATIONAL)
constexpr bool PUMP_OUTPUT_ENABLED[3]={HYDRA_ENABLE_B1,HYDRA_ENABLE_B2,HYDRA_ENABLE_B3};
#elif defined(HYDRA_PHYSICAL_DIAGNOSTIC)
constexpr bool PUMP_OUTPUT_ENABLED[3]={false,false,false};
#elif defined(HYDRA_TWO_PUMP_TEST)
constexpr bool PUMP_OUTPUT_ENABLED[3]={false,true,true};
#else
constexpr bool PUMP_OUTPUT_ENABLED[3]={true,true,true};
#endif
constexpr uint8_t SOIL_PIN=14; // A0 no UNO
#ifdef HYDRA_CANDIDATE_PIN_MAP
constexpr uint8_t FLOAT_COUNT=2, FLOAT_PINS[2]={2,3};
#if defined(HYDRA_PHYSICAL_DIAGNOSTIC) || defined(HYDRA_INTEGRATED_OPERATIONAL)
constexpr uint8_t FLOAT_ACTIVE_LEVEL[2]={0,0}; // máximas LOW, informado; conferir contato físico
constexpr uint8_t RELAY_ON=0, RELAY_OFF=1; // informado LOW, saídas SEMPRE desabilitadas
#else
constexpr uint8_t FLOAT_ACTIVE_LEVEL[2]={255,255}; // desconhecidas; não interpretar
constexpr uint8_t RELAY_ON=HYDRA_TEST_RELAY_ACTIVE_LOW?0:1, RELAY_OFF=HYDRA_TEST_RELAY_ACTIVE_LOW?1:0;
#endif
// D13 pode pulsar no bootloader ANTES de setup(): relés continuam bloqueados.
#ifdef HYDRA_INTEGRATED_OPERATIONAL
constexpr uint8_t RELAY_PINS[3]={HYDRA_B01_PIN,HYDRA_B02_PIN,HYDRA_B03_PIN};
static_assert(RELAY_PINS[0]==10&&RELAY_PINS[1]==12&&RELAY_PINS[2]==11,"RELAY_MAP_REQUIRES_D10_D12_D11");
constexpr uint8_t SOURCE_PIN=HYDRA_SOURCE_PIN,SOURCE_LEVEL=HYDRA_SOURCE_LEVEL;
constexpr uint16_t RES_FULL[2]={HYDRA_RES_0_FULL,HYDRA_RES_1_FULL},RES_EMPTY[2]={HYDRA_RES_0_EMPTY,HYDRA_RES_1_EMPTY};
constexpr uint16_t RES_MIN[2]={HYDRA_RES_0_MIN,HYDRA_RES_1_MIN},RES_MAX[2]={HYDRA_RES_0_MAX,HYDRA_RES_1_MAX};
constexpr uint8_t RES_LOW[2]={HYDRA_RES_0_LOW,HYDRA_RES_1_LOW};
#else
constexpr uint8_t RELAY_PINS[3]={11,12,13};
#endif
constexpr bool BUZZER_ENABLED=false;
constexpr uint8_t BUZZER_PIN=255; // SEM pino atribuído; driver desabilitado no ensaio
constexpr uint8_t DHT_PIN=9, TRIG_PIN=6, ECHO_PIN=7;
#else
constexpr uint8_t FLOAT_COUNT=5;
constexpr uint8_t FLOAT_PINS[5]={2,3,8,9,10}; // rio, poço mínimo/máximo, caixa mínimo/máximo
// Mínimas fecham para GND com água. Máximas ABREM ao atingir cheio (falha aberta segura).
constexpr uint8_t FLOAT_ACTIVE_LEVEL[5]={0,0,1,0,1};
constexpr uint8_t RELAY_PINS[3]={7,5,4};
constexpr uint8_t RELAY_ON=0, RELAY_OFF=1;
constexpr uint8_t BUZZER_PIN=6, DHT_PIN=11, TRIG_PIN=16, ECHO_PIN=15;
constexpr bool BUZZER_ENABLED=true;
#endif
#ifdef HYDRA_DUAL_ULTRASONIC
#if !defined(OP_POCO_TRIG) || !defined(OP_POCO_ECHO)
#error "POCO_PIN_MAP_REQUIRED: TRIG/ECHO do Poco aguardam aprovacao tecnica"
#endif
constexpr uint8_t ULTRA_TRIG[2]={OP_POCO_TRIG,TRIG_PIN},ULTRA_ECHO[2]={OP_POCO_ECHO,ECHO_PIN};
constexpr bool floatPin(uint8_t pin,uint8_t i=0){return i<FLOAT_COUNT&&(pin==FLOAT_PINS[i]||floatPin(pin,i+1));}
constexpr bool freeUltra(uint8_t pin){return pin>=2&&pin<=19&&pin!=SOIL_PIN&&pin!=DHT_PIN&&pin!=TRIG_PIN&&pin!=ECHO_PIN&&pin!=RELAY_PINS[0]&&pin!=RELAY_PINS[1]&&pin!=RELAY_PINS[2]&&!floatPin(pin)&&(!BUZZER_ENABLED||pin!=BUZZER_PIN);}
static_assert(freeUltra(OP_POCO_TRIG)&&freeUltra(OP_POCO_ECHO)&&OP_POCO_TRIG!=OP_POCO_ECHO,"POCO_PIN_CONFLICT");
#ifdef HYDRA_CANDIDATE_PIN_MAP
constexpr uint8_t PIN_SET[]={RELAY_PINS[0],RELAY_PINS[1],RELAY_PINS[2],2,3,4,5,6,7,9,14};
constexpr bool uniquePins(uint8_t i=0,uint8_t j=1){return i>=10?true:j>=11?uniquePins(i+1,i+2):PIN_SET[i]!=PIN_SET[j]&&uniquePins(i,j+1);}
static_assert(uniquePins(),"CANDIDATE_PIN_CONFLICT");
#ifdef HYDRA_INTEGRATED_OPERATIONAL
static_assert(SOURCE_PIN==255||SOURCE_PIN>=2&&SOURCE_PIN<=19&&!floatPin(SOURCE_PIN)&&SOURCE_PIN!=SOIL_PIN&&SOURCE_PIN!=DHT_PIN&&SOURCE_PIN!=TRIG_PIN&&SOURCE_PIN!=ECHO_PIN&&SOURCE_PIN!=OP_POCO_TRIG&&SOURCE_PIN!=OP_POCO_ECHO&&SOURCE_PIN!=RELAY_PINS[0]&&SOURCE_PIN!=RELAY_PINS[1]&&SOURCE_PIN!=RELAY_PINS[2],"SOURCE_PIN_CONFLICT");
#ifndef HYDRA_ISOLATED_OUTPUT_TEST
static_assert(!PUMP_OUTPUT_ENABLED[0]||(SOURCE_PIN!=255&&SOURCE_LEVEL==0),"B01_SOURCE_PROTECTION_REQUIRED");
static_assert((!PUMP_OUTPUT_ENABLED[0]&&!PUMP_OUTPUT_ENABLED[1]||RES_FULL[0]>=20&&RES_FULL[0]<RES_EMPTY[0])&&(!PUMP_OUTPUT_ENABLED[1]&&!PUMP_OUTPUT_ENABLED[2]||RES_FULL[1]>=20&&RES_FULL[1]<RES_EMPTY[1]),"RESERVOIR_CALIBRATION_REQUIRED");
#endif
#endif
#endif
#endif
// Legado: A2/A1 e D12/D13 livres. Montagem atual: D13 é B03, ainda bloqueada.
constexpr bool BUZZER_ACTIVE=true; // false usa tone() para buzzer passivo.
constexpr uint16_t BUZZER_HZ=2000;
constexpr uint32_t ALERT_HOLD_MS=3000;
constexpr uint8_t WATCHDOG_PRESCALER=7; // WDTO_2S: reset em 2 s se o loop bloquear.
#if defined(HYDRA_INTEGRATED_OPERATIONAL)
#ifndef HYDRA_SERIAL_BAUD
#define HYDRA_SERIAL_BAUD 9600
#endif
constexpr uint32_t BAUD=HYDRA_SERIAL_BAUD;
static_assert(BAUD==9600||BAUD==115200,"INTEGRATED_SERIAL_BAUD_UNSUPPORTED");
#if HYDRA_SERIAL_BAUD == 115200 && (!defined(SERIAL_RX_BUFFER_SIZE) || SERIAL_RX_BUFFER_SIZE < 128)
#error "INTEGRATED_115200_REQUIRES_RX128: use as flags do gerador para sketch e core Arduino"
#endif
#elif defined(HYDRA_LIBRARY_ACQUISITION)
constexpr uint32_t BAUD=115200;
#else
constexpr uint32_t BAUD=9600;
#endif
constexpr uint32_t TELEMETRY_MS=1000, HEARTBEAT_MS=10000;
constexpr uint32_t BOOT_HOLD_MS=5000, DEBOUNCE_MS=80, FLOAT_STALE_MS=500;
constexpr uint32_t SOIL_SAMPLE_MS=100, SOIL_STALE_MS=2000, DHT_SAMPLE_MS=2200, DHT_STALE_MS=6000;
constexpr uint32_t ULTRA_SAMPLE_MS=120, ULTRA_TIMEOUT_US=25000, ULTRA_STALE_MS=1200;
constexpr uint8_t SOIL_SAMPLES=8, ULTRA_SAMPLES=5, ULTRA_MIN_SAMPLES=3;
#ifdef HYDRA_INTEGRATED_OPERATIONAL
constexpr uint16_t SOIL_DRY_RAW=HYDRA_SOIL_DRY, SOIL_WET_RAW=HYDRA_SOIL_WET;
#else
constexpr uint16_t SOIL_DRY_RAW=800, SOIL_WET_RAW=300; // Valores provisórios; calibrar em bancada.
#endif
constexpr uint16_t SOIL_RAW_MIN=5, SOIL_RAW_MAX=1018;
constexpr uint8_t DRY=25, WET=40;
constexpr uint32_t MAX_CYCLE_MS[3]={120000,120000,60000};
constexpr uint32_t MIN_OFF_MS[3]={30000,30000,30000};
constexpr uint32_t START_GAP_MS=2000;
constexpr uint8_t MAX_SIMULTANEOUS=1; // Aumentar só após medir corrente de partida/carga.
constexpr uint16_t BOX_FULL_MM=30, BOX_EMPTY_MM=200; // Geometria provisória da caixa.
constexpr uint8_t BOX_MIN_PERCENT=20, BOX_MAX_PERCENT=90, LEVEL_TOLERANCE=15;
#ifdef HYDRA_INTEGRATED_OPERATIONAL
constexpr uint16_t RX_SIZE=112,TX_SIZE=320;
#elif defined(HYDRA_LIBRARY_ACQUISITION)
constexpr uint16_t RX_SIZE=128, TX_SIZE=256; // diagnóstico fechado; reserva pilha da Adafruit DHT
#else
constexpr uint16_t RX_SIZE=192, TX_SIZE=360;
#endif
static_assert(HEARTBEAT_MS>=3000 && START_GAP_MS>=500,"Tempos de comunicação/partida inseguros");
#if defined(HYDRA_ISOLATED_OUTPUT_TEST)
static_assert(MAX_SIMULTANEOUS==1,"ISOLATED_ONE_OUTPUT_ONLY");
#elif defined(HYDRA_INTEGRATED_OPERATIONAL)
static_assert(!PUMP_OUTPUT_ENABLED[2]||((SOIL_DRY_RAW>SOIL_WET_RAW+50||SOIL_WET_RAW>SOIL_DRY_RAW+50)&&SOIL_DRY_RAW<=1023&&SOIL_WET_RAW<=1023),"B03_SOIL_CALIBRATION_REQUIRED");
#else
static_assert((SOIL_DRY_RAW>SOIL_WET_RAW+50 || SOIL_WET_RAW>SOIL_DRY_RAW+50) && SOIL_DRY_RAW<=1023 && SOIL_WET_RAW<=1023,"Calibração de solo inválida");
#endif
static_assert(MAX_SIMULTANEOUS>=1 && MAX_SIMULTANEOUS<=2,"Limite de bombas inválido");
static_assert(DRY<WET && WET<=100,"Histerese inválida");
static_assert(BOX_FULL_MM<BOX_EMPTY_MM,"Geometria inválida");
}
