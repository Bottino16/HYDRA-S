'use strict';
// INT-AUT-2: NVM e âncora SOMENTE EM MEMÓRIA. Nunca importar no runtime.
const SIZE = 32, U32 = 0xffffffff;
const uint = n => Number.isInteger(n) && n >= 0 && n <= U32;
const need = (yes, message) => { if (!yes) throw new Error(message); };
const keyOf = (domain, identity) => `${domain}:${identity}`;
function digest(bytes) {
  let hash = 2166136261;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 16777619) >>> 0;
  return hash;
}
function encodeRecord({ domain, identity, generation, epoch, revision }) {
  need([1, 2].includes(domain) && uint(identity) && identity > 0, 'IDENTITY');
  need([generation, epoch, revision].every(uint) && generation > 0 && epoch > 0, 'COUNTER');
  const bytes = Buffer.alloc(SIZE);
  bytes[0] = 0x48; bytes[1] = 0x59; bytes[2] = 1; bytes[3] = domain;
  [identity, generation, epoch, revision].forEach((value, i) => bytes.writeUInt32LE(value, 4 + 4 * i));
  bytes[20] = 1; // Único estado persistido: SUSPENDED. Origem deste formato: SIMULATION.
  bytes.writeUInt32LE(digest(bytes.subarray(0, 27)), 27); bytes[31] = 0xa5;
  return bytes;
}
function decodeRecord(bytes, domain, identity) {
  need(Buffer.isBuffer(bytes) && bytes.length === SIZE, 'SIZE');
  need(bytes[0] === 0x48 && bytes[1] === 0x59 && bytes[2] === 1 && bytes[3] === domain && bytes.readUInt32LE(4) === identity, 'IDENTITY');
  need(bytes[20] === 1 && [...bytes.subarray(21, 27)].every(x => x === 0) && bytes[31] === 0xa5 && bytes.readUInt32LE(27) === digest(bytes.subarray(0, 27)), 'INTEGRITY');
  const result = { domain, identity, generation: bytes.readUInt32LE(8), epoch: bytes.readUInt32LE(12), revision: bytes.readUInt32LE(16), desired: 'SUSPENDED' };
  need(result.generation > 0 && result.epoch > 0, 'COUNTER'); return result;
}
class FakeNvm {
  constructor(image = Buffer.alloc(2 * SIZE, 0xff)) {
    need(Buffer.isBuffer(image) && image.length === 2 * SIZE, 'NVM_SIZE');
    this.bytes = Buffer.from(image); this.writes = 0; this.cutAfter = Infinity; this.failRead = false; this.dropWrites = false;
  }
  read() { need(!this.failRead, 'READ_FAILED'); return Buffer.from(this.bytes); }
  write(at, value) {
    need(Number.isInteger(at) && at >= 0 && at < this.bytes.length, 'ADDRESS');
    need(this.writes < this.cutAfter, 'POWER_CUT'); this.writes++;
    if (!this.dropWrites) this.bytes[at] = value;
  }
}
class FakeIndependentAnchor {
  #records = new Map();
  constructor() { this.available = true; this.failCommit = false; }
  read(key) { need(this.available, 'ANCHOR_UNAVAILABLE'); const b = this.#records.get(key); need(b, 'UNPROVISIONED'); return Buffer.from(b); }
  provision(key, record) { need(this.available && !this.#records.has(key), 'ALREADY_PROVISIONED'); this.#records.set(key, Buffer.from(record)); }
  compareAndSwap(key, expected, next) {
    need(this.available && !this.failCommit, 'ANCHOR_UNAVAILABLE');
    need(this.read(key).equals(expected), 'CONCURRENT_WRITER'); this.#records.set(key, Buffer.from(next));
  }
}
function recover(image, anchor, domain, identity) {
  const floor = decodeRecord(anchor, domain, identity);
  const matches = [];
  for (let slot = 0; slot < 2; slot++) {
    const record = image.subarray(slot * SIZE, (slot + 1) * SIZE);
    let data; try { data = decodeRecord(record, domain, identity); } catch { continue; }
    need(data.generation <= floor.generation && data.epoch <= floor.epoch && data.revision <= floor.revision && (data.generation !== floor.generation || record.equals(anchor)), 'DIVERGENT_RECORD');
    if (record.equals(anchor)) matches.push({ slot, ...data });
  }
  need(matches.length === 1, 'ROLLBACK_OR_INCOMPLETE'); return matches[0];
}
// Provisionamento explícito de fixture. Boot nunca formata/zera NVM automaticamente.
function provision(nvm, anchor, { domain = 1, identity = 1, epoch = 1, revision = 0 } = {}) {
  need(nvm.read().every(x => x === 0xff), 'NOT_BLANK');
  const record = encodeRecord({ domain, identity, generation: 1, epoch, revision });
  anchor.provision(keyOf(domain, identity), record);
  for (let i = 0; i < SIZE; i++) nvm.write(i, record[i]);
  recover(nvm.read(), anchor.read(keyOf(domain, identity)), domain, identity);
}
class IsolatedJournal {
  #nvm; #anchor; #record; #domain; #identity; #key; #healthy = true;
  constructor(nvm, anchor, { domain = 1, identity = 1 } = {}) {
    this.#nvm = nvm; this.#anchor = anchor; this.#domain = domain; this.#identity = identity; this.#key = keyOf(domain, identity);
    this.#record = anchor.read(this.#key);
    recover(nvm.read(), this.#record, domain, identity);
  }
  snapshot() { return { ...decodeRecord(this.#record, this.#domain, this.#identity), healthy: this.#healthy }; }
  verify() {
    try {
      need(this.#healthy && this.#anchor.read(this.#key).equals(this.#record), 'JOURNAL_UNAVAILABLE');
      return recover(this.#nvm.read(), this.#record, this.#domain, this.#identity);
    } catch (error) { this.#healthy = false; throw error; }
  }
  #commit(epoch, revision) {
    need(this.#healthy, 'JOURNAL_UNAVAILABLE');
    try {
      const current = recover(this.#nvm.read(), this.#anchor.read(this.#key), this.#domain, this.#identity);
      need(this.#anchor.read(this.#key).equals(this.#record), 'CONCURRENT_WRITER');
      need(current.generation < U32, 'GENERATION_EXHAUSTED');
      const next = encodeRecord({ domain: this.#domain, identity: this.#identity, generation: current.generation + 1, epoch, revision });
      // Reserva primeiro na âncora independente: falha posterior bloqueia; nunca reutiliza época antiga.
      this.#anchor.compareAndSwap(this.#key, this.#record, next);
      const at = (1 - current.slot) * SIZE;
      this.#nvm.write(at + 31, 0); // Invalida alvo antes de sobrescrever o payload.
      for (let i = 0; i < 31; i++) this.#nvm.write(at + i, next[i]);
      this.#nvm.write(at + 31, next[31]); // Marca de conclusão por último.
      recover(this.#nvm.read(), next, this.#domain, this.#identity); this.#record = next;
      return this.snapshot();
    } catch (error) { this.#healthy = false; throw error; }
  }
  boot() { const current = this.snapshot(); need(current.epoch < U32, 'EPOCH_EXHAUSTED'); return this.#commit(current.epoch + 1, current.revision); }
  suspend(revision) {
    const current = this.snapshot(); need(uint(revision) && revision >= current.revision, 'OLD_REVISION');
    if (revision === current.revision) { this.verify(); return current; }
    return this.#commit(current.epoch, revision);
  }
}
module.exports = { SIZE, U32, digest, encodeRecord, decodeRecord, recover, FakeNvm, FakeIndependentAnchor, provision, IsolatedJournal };
