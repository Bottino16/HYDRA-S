'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { SIZE, U32, encodeRecord, decodeRecord, recover, FakeNvm, FakeIndependentAnchor, provision, IsolatedJournal } = require('./support/int-aut2-persistence');
const { IsolatedClock } = require('./support/int-aut2-clock');
const { PersistentControllerFixture } = require('./support/int-aut2-controller');
const { initial: initialContract } = require('./support/int-aut1-contract');
function fixture(options = {}) {
  const nvm = new FakeNvm(), anchor = new FakeIndependentAnchor(); provision(nvm, anchor, options);
  const journal = () => new IsolatedJournal(nvm, anchor, options); return { nvm, anchor, journal };
}
const good = (now, extra = {}) => ({ floats: [true, true, false, true, false], validFloats: 31, soil: 10, boxPercent: 50, soilValid: true, ultraValid: true, dhtValid: true, floatAt: now, soilAt: now, ultraAt: now, dhtAt: now, ...extra });

test('NVM vazia não é formatada nem autoriza boot automaticamente', () => {
  const nvm = new FakeNvm(), anchor = new FakeIndependentAnchor();
  assert.throws(() => new IsolatedJournal(nvm, anchor)); assert.equal(nvm.writes, 0);
});
test('formato mínimo guarda somente suspensão, identidade, época e revisão', () => {
  const b = encodeRecord({ domain: 1, identity: 3, generation: 4, epoch: 5, revision: 6 });
  assert.equal(b.length, SIZE); assert.deepEqual(decodeRecord(b, 1, 3), { domain: 1, identity: 3, generation: 4, epoch: 5, revision: 6, desired: 'SUSPENDED' });
  for (let bit = 0; bit < 256; bit++) { const bad = Buffer.from(b); bad[bit >> 3] ^= 1 << (bit % 8); assert.throws(() => decodeRecord(bad, 1, 3)); }
});
test('incompatibilidade de schema, identidade e domínio falha conservadoramente', () => {
  const f = fixture(); assert.throws(() => new IsolatedJournal(f.nvm, f.anchor, { domain: 2 }));
  assert.throws(() => new IsolatedJournal(f.nvm, f.anchor, { identity: 2 }));
  const b = encodeRecord({ domain: 1, identity: 1, generation: 1, epoch: 1, revision: 0 }); b[2] = 2; assert.throws(() => decodeRecord(b, 1, 1));
});
test('boot reserva época nova antes de expor sessão; novas instâncias não a reutilizam', () => {
  const f = fixture(); assert.equal(f.journal().boot().epoch, 2); assert.equal(f.journal().boot().epoch, 3);
  assert.equal(f.journal().snapshot().desired, 'SUSPENDED');
});
test('suspensão sobrevive à recriação do journal e do controlador', () => {
  const f = fixture(); let c = new PersistentControllerFixture(f.journal());
  assert.equal(c.connect(1, 5000, 5000), true); assert.equal(c.suspend(true, 7, 2, 5001, 5001), true);
  const previous = c.snapshot().session; c = new PersistentControllerFixture(f.journal());
  assert.deepEqual(c.snapshot().pumps, [false, false, false]); assert.equal(c.snapshot().policy, 'UNKNOWN');
  assert.equal(c.connect(1, 5000, 5000), true); assert.notEqual(c.snapshot().session, previous);
  assert.equal(c.snapshot().revision, 7); assert.equal(c.snapshot().policy, 'SUSPENDED');
  assert.equal(c.manual(true, 6, 2, 3, true, 1000, good(5001), 5001, 5001), false);
  assert.equal(c.manual(true, 7, 2, 3, true, 1000, good(5001), 5001, 5001), true);
});
test('retomada em RAM nunca é persistida como autorização de boot', () => {
  const f = fixture(); let c = new PersistentControllerFixture(f.journal()); c.connect(1, 5000, 5000);
  assert.equal(c.resume(true, 1, 1, 1, good(5000), 5000, 5000), true);
  assert.equal(c.snapshot().policy, 'ENABLED'); assert.equal(c.snapshot().persisted.desired, 'SUSPENDED');
  c = new PersistentControllerFixture(f.journal()); assert.equal(c.snapshot().policy, 'UNKNOWN'); assert.deepEqual(c.snapshot().pumps, [false, false, false]);
});
test('cortes em cada escrita de atualização deixam estado recuperável novo ou bloqueado, nunca antigo autorizado', () => {
  for (let cut = 0; cut <= 33; cut++) {
    const f = fixture(), journal = f.journal(); f.nvm.cutAfter = f.nvm.writes + cut;
    if (cut < 33) { assert.throws(() => journal.boot(), /POWER_CUT/); assert.equal(journal.snapshot().healthy, false); assert.throws(() => f.journal(), /ROLLBACK_OR_INCOMPLETE/); }
    else { assert.equal(journal.boot().epoch, 2); assert.equal(f.journal().snapshot().epoch, 2); }
  }
});
test('provisionamento interrompido também falha fechado; sem reprovisionar automaticamente', () => {
  for (let cut = 0; cut < SIZE; cut++) {
    const nvm = new FakeNvm(), anchor = new FakeIndependentAnchor(); nvm.cutAfter = cut;
    assert.throws(() => provision(nvm, anchor)); assert.throws(() => new IsolatedJournal(nvm, anchor));
    nvm.cutAfter = Infinity; assert.throws(() => provision(nvm, anchor));
  }
});
test('perda de confirmação após commit não reutiliza a época já gravada', () => {
  const f = fixture(); f.journal().boot(); // Retorno ao proprietário deliberadamente descartado.
  assert.equal(f.journal().boot().epoch, 3);
});
test('slot antigo danificado não impede recuperação quando âncora aponta para novo íntegro', () => {
  const f = fixture(); f.journal().boot(); f.nvm.bytes[0] ^= 1;
  assert.equal(f.journal().snapshot().epoch, 2);
});
test('slot atual danificado não permite retornar silenciosamente à cópia antiga', () => {
  const f = fixture(); f.journal().boot(); f.nvm.bytes[32] ^= 1;
  assert.throws(() => f.journal(), /ROLLBACK_OR_INCOMPLETE/);
});
test('restauração de NVM antiga com âncora independente atual é detectada após reinício', () => {
  const f = fixture(), old = f.nvm.read(); f.journal().boot(); f.journal().suspend(8);
  assert.throws(() => new IsolatedJournal(new FakeNvm(old), f.anchor), /ROLLBACK_OR_INCOMPLETE/);
});
test('revisão antiga e alteração recalculada com checksum válido não passam pela âncora', () => {
  const f = fixture(), journal = f.journal(); journal.suspend(8); assert.throws(() => journal.suspend(7), /OLD_REVISION/);
  const validButWrong = encodeRecord({ domain: 1, identity: 1, generation: 2, epoch: 1, revision: 7 });
  validButWrong.copy(f.nvm.bytes, 32); assert.throws(() => f.journal());
});
test('limitação demonstrada: restaurar também a âncora elimina a prova independente', () => {
  const f = fixture(), oldImage = f.nvm.read(), oldAnchor = f.anchor.read('1:1'); f.journal().suspend(8);
  const restoredAnchor = new FakeIndependentAnchor(); restoredAnchor.provision('1:1', oldAnchor);
  const restored = new IsolatedJournal(new FakeNvm(oldImage), restoredAnchor);
  assert.equal(restored.snapshot().revision, 0); // Controle negativo: NÃO é antirollback completo.
  assert.equal(restored.snapshot().desired, 'SUSPENDED');
});
test('âncora antiga isoladamente também diverge quando a NVM contém registro mais novo', () => {
  const f = fixture(), oldAnchor = f.anchor.read('1:1'); f.journal().suspend(8);
  const restoredAnchor = new FakeIndependentAnchor(); restoredAnchor.provision('1:1', oldAnchor);
  assert.throws(() => new IsolatedJournal(f.nvm, restoredAnchor), /DIVERGENT_RECORD/);
});
test('âncora indisponível ou com falha não fornece sucesso durável', () => {
  for (const field of ['available', 'failCommit']) {
    const f = fixture(), journal = f.journal(); f.anchor[field] = field === 'failCommit';
    assert.throws(() => journal.boot()); assert.equal(journal.snapshot().healthy, false);
  }
});
test('readback detecta escrita perdida e erro de leitura', () => {
  const f = fixture(), journal = f.journal(); f.nvm.dropWrites = true; assert.throws(() => journal.boot());
  assert.throws(() => f.journal());
  const other = fixture(), j = other.journal(); other.nvm.failRead = true; assert.throws(() => j.verify()); assert.equal(j.snapshot().healthy, false);
});
test('duas instâncias não sobrescrevem reserva confirmada por outra', () => {
  const f = fixture(), a = f.journal(), b = f.journal(); a.boot(); const bytes = f.nvm.read();
  assert.throws(() => b.boot(), /CONCURRENT_WRITER/); assert.deepEqual(f.nvm.read(), bytes);
});
test('cópias idênticas ambíguas são rejeitadas, não escolhidas por posição', () => {
  const f = fixture(); f.nvm.bytes.copy(f.nvm.bytes, 32, 0, 32); assert.throws(() => f.journal(), /ROLLBACK_OR_INCOMPLETE/);
});
test('limites de época/geração/revisão não fazem wrap', () => {
  const f = fixture({ epoch: U32 }); assert.throws(() => f.journal().boot(), /EPOCH_EXHAUSTED/);
  const g = fixture({ revision: U32 }); assert.equal(g.journal().boot().revision, U32); assert.throws(() => g.journal().suspend(U32 + 1));
  const nvm = new FakeNvm(), anchor = new FakeIndependentAnchor();
  const record = encodeRecord({ domain: 1, identity: 1, generation: U32, epoch: 1, revision: 0 }); record.copy(nvm.bytes); anchor.provision('1:1', record);
  assert.throws(() => new IsolatedJournal(nvm, anchor).boot(), /GENERATION_EXHAUSTED/);
});
test('heartbeat/tick/repetição de suspensão não desgastam NVM', () => {
  const f = fixture(), c = new PersistentControllerFixture(f.journal()); c.connect(1, 5000, 5000); const writes = f.nvm.writes;
  for (let now = 5001; now < 5020; now++) { c.heartbeat(now, now); c.tick(good(now), now, now); }
  assert.equal(f.nvm.writes, writes); const j = f.journal(); j.suspend(0); assert.equal(f.nvm.writes, writes);
});
test('falha de persistência em suspensão mantém inibição e impede retomada', () => {
  const f = fixture(), c = new PersistentControllerFixture(f.journal()); c.connect(1, 5000, 5000);
  c.resume(true, 1, 1, 1, good(5000), 5000, 5000); f.nvm.cutAfter = f.nvm.writes;
  assert.throws(() => c.suspend(true, 2, 2, 5001, 5001)); assert.deepEqual(c.snapshot().pumps, [false, false, false]);
  assert.equal(c.snapshot().connected, false); assert.throws(() => c.resume(true, 3, 3, 1, good(5002), 5002, 5002));
});
test('restauração detectada em instância viva também a inibe', () => {
  const f = fixture(), old = f.nvm.read(), c = new PersistentControllerFixture(f.journal()); c.connect(1, 5000, 5000);
  old.copy(f.nvm.bytes); assert.throws(() => c.heartbeat(5001, 5001)); assert.equal(c.snapshot().connected, false);
});
test('backend tem domínio separado e época nova sem restaurar ENABLED', () => {
  const f = fixture({ domain: 2 }), first = f.journal().boot(); const second = f.journal().boot();
  const contract = initialContract({ backendEpoch: second.epoch.toString(16).padStart(16, '0'), anchorVerified: true, revision: second.revision, anchorRevision: second.revision });
  assert.notEqual(first.epoch, second.epoch); assert.equal(contract.desired, 'SUSPENDED'); assert.equal(contract.confirmed, 'UNKNOWN');
  assert.throws(() => new PersistentControllerFixture(f.journal()), /CONTROLLER_DOMAIN_REQUIRED/);
});
test('clock converte wrap em tempo crescente e admite múltiplas voltas observadas', () => {
  const clock = new IsolatedClock(0xfffff000, 0); assert.equal(clock.advance(904, 5000), 5000);
  const many = new IsolatedClock(); for (let i = 1; i <= 24; i++) assert.equal(many.advance((i * 0x40000000) >>> 0, i * 0x40000000), i * 0x40000000);
});
test('pausa de volta inteira não parece intervalo zero; clock fica inválido até reconstrução', () => {
  const clock = new IsolatedClock(); assert.throws(() => clock.advance(0, 0x100000000)); assert.equal(clock.healthy, false);
  assert.throws(() => clock.advance(1, 1));
});
test('regressão, meia faixa, divergência entre relógios e tipos inválidos são recusados', () => {
  for (const [raw, owner] of [[-1, 1], [0, -1], [NaN, 1], [1, null], [1, 2], [0x80000000, 0x80000000]]) assert.throws(() => new IsolatedClock().advance(raw, owner));
  const clock = new IsolatedClock(100, 100); assert.throws(() => clock.advance(99, 99));
});
test('owner detecta pausa longa e mantém controlador isolado sem autorização', () => {
  const f = fixture(), c = new PersistentControllerFixture(f.journal()); c.connect(1, 5000, 5000);
  c.manual(true, 0, 1, 3, true, 4000, good(5000), 5000, 5000);
  assert.throws(() => c.tick(good(5000), 5000, 5000 + 0x100000000));
  assert.deepEqual(c.snapshot().pumps, [false, false, false]); assert.equal(c.snapshot().connected, false);
});
test('SOIL_WET, sensor inválido, fonte seca e duração continuam guardas obrigatórias', () => {
  for (const extra of [{ soil: 40 }, { soilValid: false }, { dhtValid: false }, { floats: [false, true, false, false, false], boxPercent: 0 }]) {
    const f = fixture(), c = new PersistentControllerFixture(f.journal()); c.connect(1, 5000, 5000);
    assert.equal(c.manual(true, 0, 1, 3, true, 4000, good(5000, extra), 5000, 5000), false);
  }
  const f = fixture(), c = new PersistentControllerFixture(f.journal()); c.connect(1, 5000, 5000);
  assert.equal(c.manual(true, 0, 1, 3, true, 60001, good(5000), 5000, 5000), false);
});
test('ciclos e cooldown das três bombas atravessam wrap sem perder limites', () => {
  for (const pump of [1, 2, 3]) {
    const f = fixture(), start = 0xfffffff0, raw = delta => (start + delta) >>> 0;
    const c = new PersistentControllerFixture(f.journal(), (start - 6000) >>> 0, 0);
    const duration = [120000, 120000, 60000][pump - 1];
    c.connect(1, start, 6000);
    assert.equal(c.manual(true, 0, 1, pump, true, duration, good(start), start, 6000), true);
    for (let d = 9000; d < duration; d += 9000) { c.heartbeat(raw(d), 6000 + d); c.tick(good(raw(d)), raw(d), 6000 + d); }
    c.heartbeat(raw(duration), 6000 + duration); c.tick(good(raw(duration)), raw(duration), 6000 + duration);
    assert.equal(c.snapshot().pumps[pump - 1], false);
    assert.equal(c.manual(true, 0, 2, pump, true, 4000, good(raw(duration + 1)), raw(duration + 1), 6000 + duration + 1), false);
    for (let d = duration + 9000; d < duration + 30000; d += 9000) { c.heartbeat(raw(d), 6000 + d); c.tick(good(raw(d)), raw(d), 6000 + d); }
    const end = duration + 30000; c.heartbeat(raw(end), 6000 + end);
    assert.equal(c.manual(true, 0, 3, pump, true, 4000, good(raw(end)), raw(end), 6000 + end), true);
  }
});
test('idade de sensor não é rejuvenescida pela persistência ou pelo clock', () => {
  for (const extra of [{ soilAt: null }, { soilAt: 0 }, { floatAt: 0 }, { dhtAt: null }]) {
    const f = fixture(), c = new PersistentControllerFixture(f.journal()); c.connect(1, 7000, 7000);
    assert.equal(c.manual(true, 0, 1, 3, true, 4000, good(7000, extra), 7000, 7000), false);
    assert.deepEqual(c.snapshot().pumps, [false, false, false]);
  }
});
test('paridade C++ AVR/JS de registros, recuperação e relógios em computador', () => {
  const result = require('../scripts/check-int-aut2').execute(); console.log(JSON.stringify(result));
  assert.ok(result.recordVectors >= 274); assert.ok(result.journalVectors >= 148); assert.ok(result.clockVectors >= 36); assert.equal(result.physicalHardware, false);
});
test('isolamento: novos componentes não são importados pelo sistema ativo', () => {
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  for (const file of ['server.js', ...walk('src'), ...walk('public'), ...walk('firmware/sda')].filter(f => /\.(js|html|h|ino)$/.test(f))) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /int-aut2|IntAut2/);
  assert.equal(require('../src/protocol').VERSION, 1);
});
