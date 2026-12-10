'use strict';
// Compilação/CPU AVR virtual, NVM virtual em RAM. Não enumera/abre serial ou faz upload.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), cp = require('node:child_process'), assert = require('node:assert/strict');
const { CPU, avrInstruction } = require('avr8js');
const { encodeRecord, decodeRecord, recover, FakeNvm, FakeIndependentAnchor, provision, IsolatedJournal } = require('../test/support/int-aut2-persistence');
const { IsolatedClock } = require('../test/support/int-aut2-clock');
function clockScenarios() {
  const groups = [
    { raw: 0xfffff000, owner: 0, ops: [[904, 5000], [905, 5001]] },
    { raw: 0, owner: 0, ops: [[100, 100], [99, 99], [101, 101]] },
    { raw: 0, owner: 0, ops: [[0, 0x100000000], [1, 0x100000001]] },
    { raw: 0, owner: 0, ops: [[0x80000000, 0x80000000]] },
    { raw: 0, owner: 0, ops: [[0x7fffffff, 0x7fffffff], [0xfffffffe, 0xfffffffe]] },
    { raw: 1000, owner: 9007199254740000, ops: [[1001, 9007199254740001], [1002, 9007199254740001]] },
    { raw: 0, owner: 0, ops: Array.from({ length: 24 }, (_, i) => [((i + 1) * 0x40000000) >>> 0, (i + 1) * 0x40000000]) }
  ];
  return groups;
}
function execute() {
  const expected = [];
  function report(record, image, anchor, domain, identity) {
    let valid = false, recovered = false;
    try { decodeRecord(record, domain, identity); valid = true; } catch {}
    try { recover(image, anchor, domain, identity); recovered = true; } catch {}
    expected.push([...record, Number(valid), Number(recovered), 0]);
  }
  for (const domain of [1, 2]) for (const identity of [1, 0xffffffff]) for (const revision of [0, 1, 0xffffffff]) {
    const record = encodeRecord({ domain, identity, generation: 1, epoch: 2, revision });
    const image = Buffer.alloc(64, 0xff); record.copy(image); report(record, image, record, domain, identity);
  }
  const anchor = encodeRecord({ domain: 1, identity: 1, generation: 2, epoch: 3, revision: 7 });
  for (let bit = 0; bit < 256; bit++) {
    const record = Buffer.from(anchor); record[bit >> 3] ^= 1 << (bit % 8);
    const image = Buffer.alloc(64, 0xff); record.copy(image); report(record, image, anchor, 1, 1);
  }
  const image = Buffer.alloc(64, 0xff); anchor.copy(image, 32);
  report(anchor, image, anchor, 1, 1); report(anchor, image, anchor, 2, 1); report(anchor, image, anchor, 1, 2);
  anchor.copy(image); report(anchor, image, anchor, 1, 1);
  encodeRecord({ domain: 1, identity: 1, generation: 1, epoch: 2, revision: 6 }).copy(image); image.fill(0xff, 32); report(anchor, image, anchor, 1, 1);
  anchor.copy(image); report(anchor, image, encodeRecord({ domain: 1, identity: 1, generation: 1, epoch: 2, revision: 6 }), 1, 1);
  const recordVectors = expected.length;
  for (const [cut, anchorFail, drop, domain] of [...Array.from({ length: 34 }, (_, cut) => [cut, false, false, 1]), [33, true, false, 1], [33, false, true, 1], [33, false, false, 2]]) {
    const nvm = new FakeNvm(), a = new FakeIndependentAnchor(); provision(nvm, a, { domain });
    nvm.writes = 0; nvm.cutAfter = cut; nvm.dropWrites = drop; a.failCommit = anchorFail;
    const journal = new IsolatedJournal(nvm, a, { domain }); let ok = true;
    try { journal.boot(); } catch { ok = false; }
    const snap = journal.snapshot(), record = encodeRecord(snap); let recovered = true;
    try { recover(nvm.read(), a.read(`${domain}:1`), domain, 1); } catch { recovered = false; }
    expected.push([Number(ok), Number(snap.healthy), ...record, Number(recovered)]);
    for (const block of [nvm.bytes.subarray(0, 32), nvm.bytes.subarray(32), a.read(`${domain}:1`)]) expected.push([...block, 0, 0, 0]);
  }
  const journalVectors = expected.length - recordVectors, source = [];
  for (const group of clockScenarios()) {
    const clock = new IsolatedClock(group.raw, group.owner); let elapsed = 0;
    source.push(`{IntAut2::Clock c(${group.raw}UL,${group.owner}ULL);`);
    for (const [raw, owner] of group.ops) {
      let accepted = true;
      try { elapsed = clock.advance(raw, owner); } catch { accepted = false; }
      const b = Buffer.alloc(35); b[0] = Number(accepted); b[1] = Number(clock.healthy); b.writeBigUInt64LE(BigInt(elapsed), 2); expected.push([...b]);
      source.push(`clockReport(c,c.advance(${raw}UL,${owner}ULL));`);
    }
    source.push('}');
  }
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hydra-int-aut2-'));
  try {
    const base = path.join(process.env.LOCALAPPDATA || '', 'Arduino15/packages/arduino/tools/avr-gcc');
    const versions = fs.existsSync(base) ? fs.readdirSync(base).sort().reverse() : [];
    const tools = process.env.AVR_BIN || (versions[0] && path.join(base, versions[0], 'bin'));
    assert.ok(tools, 'Toolchain AVR ausente: não executado; nenhuma instalação automática');
    const run = (name, args) => {
      const result = cp.spawnSync(path.join(tools, name + (process.platform === 'win32' ? '.exe' : '')), args, { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr || result.error?.message); return result.stdout;
    };
    fs.writeFileSync(path.join(directory, 'int-aut2-clocks.inc'), source.join('\n'));
    const elf = path.join(directory, 'test.elf'), bin = path.join(directory, 'test.bin');
    run('avr-g++', ['-std=gnu++11', '-Os', '-mmcu=atmega328p', '-fno-exceptions', '-fno-rtti', '-I', directory, 'firmware/tests/int_aut2_tests.cpp', '-o', elf]);
    run('avr-objcopy', ['-O', 'binary', elf, bin]); const symbols = run('avr-nm', [elf]);
    const address = name => { const match = symbols.match(new RegExp('^([0-9a-f]+) [A-Za-z] ' + name + '$', 'm')); assert.ok(match, name); return parseInt(match[1], 16) - 0x800000; };
    const programBytes = fs.readFileSync(bin); assert.ok(programBytes.length <= 32768, 'Harness excedeu flash');
    const program = new Uint16Array(16384); new Uint8Array(program.buffer).set(programBytes); const cpu = new CPU(program);
    const ready = address('intAut2Ready'), done = address('intAut2Done'), mail = address('intAut2Mailbox'); let count = 0;
    for (let i = 0; i < 50000000; i++) {
      avrInstruction(cpu); cpu.tick();
      if (cpu.data[ready]) { assert.deepEqual([...cpu.data.slice(mail, mail + 35)], expected[count], 'Vetor INT-AUT-2 ' + count); count++; cpu.data[ready] = 0; }
      if (cpu.data[done]) { assert.equal(count, expected.length); return { vectors: count, recordVectors, journalVectors, clockVectors: count - recordVectors - journalVectors, harnessFlashBytes: programBytes.length, physicalHardware: false }; }
    }
    throw new Error('Orçamento de emulação excedido');
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}
if (require.main === module) console.log(JSON.stringify(execute(), null, 2));
module.exports = { execute, clockScenarios };
