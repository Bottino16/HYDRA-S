'use strict';
// Contrato de relógio de fixture: ambos os relógios avançam no mesmo passo em ms.
class IsolatedClock {
  #raw; #owner; #elapsed = 0; #healthy = true;
  constructor(raw = 0, owner = 0) { this.#valid(raw, owner); this.#raw = raw; this.#owner = owner; }
  #valid(raw, owner) {
    if (!Number.isInteger(raw) || raw < 0 || raw > 0xffffffff || !Number.isSafeInteger(owner) || owner < 0) throw new Error('CLOCK_INVALID');
  }
  advance(raw, owner) {
    try {
      this.#valid(raw, owner);
      const delta = owner - this.#owner;
      if (!this.#healthy || delta < 0 || delta >= 0x80000000 || ((raw - this.#raw) >>> 0) !== delta || !Number.isSafeInteger(this.#elapsed + delta)) throw new Error('CLOCK_UNCERTAIN');
      this.#elapsed += delta; this.#raw = raw; this.#owner = owner; return this.#elapsed;
    } catch (error) { this.#healthy = false; throw error; }
  }
  get healthy() { return this.#healthy; }
}
module.exports = { IsolatedClock };
