'use strict';
// Composição de fixtures persistentes, sem protocolo/porta/rotas ou comandos físicos.
const { IsolatedController } = require('./aut2-controller');
const { IsolatedClock } = require('./int-aut2-clock');
class PersistentControllerFixture {
  #journal; #clock; #engine; #boot; #link = 0; #raw; #fault = null;
  constructor(journal, raw = 0, owner = 0) {
    if (journal.snapshot().domain !== 1) throw new Error('CONTROLLER_DOMAIN_REQUIRED');
    this.#journal = journal; this.#clock = new IsolatedClock(raw, owner); this.#raw = raw;
    this.#engine = new IsolatedController(raw);
    this.#boot = journal.boot().epoch; // Só expõe sessão depois da reserva/escrita/verificação.
  }
  #fail(error) {
    this.#fault = error.message;
    this.#engine.disconnect(this.#raw); // Inibição local em memória, sem assumir efeito físico.
    throw error;
  }
  #sample(raw, owner) {
    try {
      if (this.#fault) throw new Error(this.#fault);
      this.#clock.advance(raw, owner); this.#journal.verify(); this.#raw = raw;
    } catch (error) { this.#fail(error); }
  }
  snapshot() { return { ...this.#engine.snapshot(), session: this.#link ? this.#boot.toString(16).padStart(8, '0') + this.#link.toString(16).padStart(8, '0') : null, fault: this.#fault, persisted: this.#journal.snapshot() }; }
  connect(profile, raw, owner) {
    this.#sample(raw, owner);
    if (this.#link >= 0xffffffff) return false;
    this.#link++;
    if (!this.#engine.connect(this.#boot, this.#link, profile, raw)) return false;
    const floor = this.#journal.snapshot().revision;
    if (floor > this.#engine.snapshot().revision) return this.#engine.suspend(true, this.#boot, this.#link, floor, 1, raw);
    return true;
  }
  suspend(auth, revision, sequence, raw, owner) {
    this.#sample(raw, owner);
    if (!this.#engine.suspend(auth, this.#boot, this.#link, revision, sequence, raw)) return false;
    try { this.#journal.suspend(revision); return true; } catch (error) { this.#fail(error); }
  }
  resume(auth, revision, sequence, profile, input, raw, owner) {
    this.#sample(raw, owner);
    return this.#engine.resume(auth, this.#boot, this.#link, revision, sequence, profile, input, raw);
  }
  manual(auth, revision, sequence, pump, on, duration, input, raw, owner) {
    this.#sample(raw, owner);
    return this.#engine.manual(auth, this.#boot, this.#link, revision, sequence, pump, on, duration, input, raw);
  }
  tick(input, raw, owner) { this.#sample(raw, owner); return this.#engine.tick(input, raw); }
  heartbeat(raw, owner) { this.#sample(raw, owner); return this.#engine.heartbeat(this.#boot, this.#link, raw); }
}
module.exports = { PersistentControllerFixture };
