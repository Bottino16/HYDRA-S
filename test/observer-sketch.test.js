'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('MON-HW-7: sketch Uno compilado, UART/GPIO/EEPROM virtuais e bytes MON-HW-5',()=>{
 const r=require('../scripts/check-observer-sketch').execute();console.log(JSON.stringify(r));assert.equal(r.compiled,true);assert.equal(r.physicalHardware,false);assert.equal(r.negativeBuilds,6);assert.equal(r.shaVectors,6);assert.equal(r.bootFaultChecks,8);assert.ok(r.staticRamBytes<1200);assert.ok(r.stackGapBytesObserved>80);assert.deepEqual(r.bootEpochs,[2,3]);
});
test('MON-HW-7: sketch observador não tem rotina de atuação, parser ou dependência v1',()=>{
 const ino=fs.readFileSync('firmware/monitoring-readonly/monitoring-readonly.ino','utf8');
 assert.doesNotMatch(ino,/Control\.h|Protocol\.h|control\.step|applyRelays|Serial\.(?:read|parse|available\()|pulseIn|delay\(/);
 assert.match(ino,/RXEN0/);assert.match(ino,/HcSr04Monitor/);
 const runner=fs.readFileSync('scripts/check-observer-sketch.js','utf8');assert.doesNotMatch(runner,/SerialPort|serialport|serial-transport|['"]upload['"]|['"]--port['"]/);
 assert.equal(require('../src/protocol').VERSION,1);assert.doesNotMatch(fs.readFileSync('server.js','utf8'),/monitoring-readonly|ObserverFrame/);
});
