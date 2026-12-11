'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path');
test('pinagem candidata conserva matriz de proteções e três bombas no núcleo AVR/JS',()=>{
 const r=require('../scripts/check-firmware').execute({source:'firmware/tests/candidate_pin_tests.cpp',tag:'candidate-pins'});assert.equal(r.failures,0);assert.equal(r.parityVectors,3072);
});
test('compilação recusa polaridade não fornecida e mantém bloqueio do perfil físico',()=>{
 const cli=process.env.ARDUINO_CLI||'C:/Program Files/Arduino IDE/resources/app/lib/backend/resources/arduino-cli.exe',dir=path.resolve('.data/candidate-negative');fs.mkdirSync(dir,{recursive:true});
 for(const [flags,reason] of [['-DHYDRA_CANDIDATE_TEST=1',/TEST_RELAY_POLARITY_REQUIRED/],['-DHYDRA_CANDIDATE_TEST=1 -DHYDRA_TEST_RELAY_ACTIVE_LOW=1 -DHYDRA_PHYSICAL_PROFILE=1',/HYDRA_PHYSICAL_PROFILE_BLOCKED/]]){
  const r=cp.spawnSync(cli,['compile','--fqbn','arduino:avr:uno','--build-path',dir,'--build-property','compiler.cpp.extra_flags='+flags,'firmware/sda'],{encoding:'utf8',timeout:60000});assert.notEqual(r.status,0);assert.match(r.stdout+r.stderr,reason);
 }
});
