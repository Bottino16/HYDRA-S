'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initial, transition: step, validateMessage, REQUIRED, DEADLINES, U32 } = require('./support/int-aut1-contract');
const epoch = '0000000000000001';
const sess = '0000000100000001';
const hello = (extra = {}) => ({ version: 2, type: 'hello', sequence: 1, device: 'hydra', source: 'SIMULATION', boot: 1, firmware: 'fixture-2.0', capabilities: [...REQUIRED], ...extra });
const negotiated = (extra = {}) => ({ version: 2, type: 'negotiated', sequence: 1, session: sess, backendEpoch: epoch, capabilities: [...REQUIRED], ...extra });
const state = (extra = {}) => ({ version: 2, type: 'state', sequence: 2, session: sess, backendEpoch: epoch, revision: 0, policy: 'SUSPENDED', mode: 'MANUAL', pumps: [false, false, false], profile: '00000001', dry: 25, wet: 40, sensorAgeMs: 0, ...extra });
const msg = (s, message, now = s.at, proof = {}) => step(s, { type: 'message', message, now, ...proof });
const start = (options = {}) => step(initial({ backendEpoch: epoch, anchorVerified: true, ...options }), { type: 'open', now: 0 });
function ready(options = {}) {
  let s = start(options);
  s = msg(s, hello(), 1, { bootVerified: true });
  s = msg(s, negotiated(), 2);
  return msg(s, state({ revision: s.revision }), 3);
}
const auth = { role: 'master', actor: 1, authorized: true };
function request(s, kind = 'suspend', extra = {}) {
  return step(s, { type: 'request', id: 'cmd-1', kind, now: s.at, ...auth, profile: '00000001', dry: 25, wet: 40, conditionsValid: true, blockers: [], ...extra });
}
function sent(s, kind = 'suspend', extra = {}) {
  s = request(s, kind, extra);
  const id = extra.id || 'cmd-1';
  s = step(s, { type: 'transmit', id, now: s.at + 1, ...auth });
  return step(s, { type: 'transmitted', id, now: s.at + 1 });
}
const ack = (s, extra = {}) => ({ version: 2, type: 'ack', sequence: s.lastSequence + 1, session: s.session || sess, backendEpoch: s.backendEpoch,
  command: s.commands.at(-1).command, revision: s.commands.at(-1).revision, accepted: true, reason: 'OK', ...extra });
const result = (s, extra = {}) => {
  const { sensorAgeMs, ...observed } = state({ sequence: s.lastSequence + 1, revision: s.commands.at(-1).revision });
  return { ...observed, type: 'result', command: s.commands.at(-1).command, outcome: 'APPLIED', reason: 'OK', ...extra };
};

test('negociação completa somente concilia suspensão; não libera AUTO', () => {
  let s = start(); s = msg(s, hello(), 1, { bootVerified: true });
  assert.equal(s.phase, 'NEGOTIATING'); assert.equal(s.session, null);
  s = msg(s, negotiated(), 2); assert.equal(s.phase, 'RECONCILING'); assert.equal(s.confirmed, 'UNKNOWN');
  s = msg(s, state(), 3); assert.equal(s.phase, 'SUSPENDED_CONFIRMED'); assert.equal(s.desired, 'SUSPENDED');
  assert.equal(s.commands.length, 0);
});
test('cada capacidade obrigatória ausente impede compatibilidade', () => {
  for (const cap of REQUIRED) {
    const s = msg(start(), hello({ capabilities: REQUIRED.filter(x => x !== cap) }), 1, { bootVerified: true });
    assert.equal(s.phase, 'INCOMPATIBLE'); assert.equal(s.session, null);
  }
});
test('origem ou dispositivo diferente não é o controlador esperado', () => {
  for (const extra of [{ source: 'HARDWARE' }, { device: 'outro' }]) assert.equal(msg(start(), hello(extra), 1, { bootVerified: true }).phase, 'INCOMPATIBLE');
});
test('v1 apenas observado; versão desconhecida/incompatível nunca recebe pedido AUT-2', () => {
  for (const version of [1, 0, 3, null]) {
    const s = step(start(), { type: 'legacy', now: 1, version });
    assert.equal(s.phase, version === 1 ? 'LEGACY_V1_READ_ONLY' : 'INCOMPATIBLE');
    assert.equal(request(s).commands.at(-1).status, 'REFUSED');
  }
});
test('silêncio e falha de negociação não significam suporte', () => {
  assert.equal(step(start(), { type: 'tick', now: DEADLINES.negotiation }).phase, 'NEGOTIATION_TIMEOUT');
  assert.equal(step(start(), { type: 'negotiationFailure', now: 1 }).phase, 'NEGOTIATION_FAILED');
});
test('negociação incompleta, capacidades diferentes e resposta de época errada não conciliam', () => {
  let s = msg(start(), hello(), 1, { bootVerified: true });
  for (const extra of [{ backendEpoch: '0000000000000002' }, { capabilities: [] }, { session: '0000000200000001' }]) assert.equal(msg(s, negotiated(extra), 2).phase, 'NEGOTIATING');
  s = msg(s, negotiated(), 2);
  assert.equal(step(s, { type: 'tick', now: 2 + DEADLINES.reconciliation }).phase, 'RECONCILIATION_TIMEOUT');
});
test('prova abstrata de boot e âncora são dependências, não flags recebidas do cliente', () => {
  assert.equal(msg(start(), hello(), 1).phase, 'FRESHNESS_UNPROVEN');
  assert.equal(msg(start({ anchorVerified: false }), hello(), 1, { bootVerified: true }).phase, 'FRESHNESS_UNPROVEN');
  assert.equal(msg(start({ revision: 2, anchorRevision: 3 }), hello(), 1, { bootVerified: true }).phase, 'FRESHNESS_UNPROVEN');
});
test('ACK válido confirma só aceitação; RESULT comprova aplicação lógica', () => {
  let s = sent(ready()); const before = [...s.pumps];
  s = msg(s, ack(s)); assert.equal(s.commands[0].status, 'ACCEPTED_PENDING'); assert.deepEqual(s.pumps, before);
  s = msg(s, result(s)); assert.equal(s.commands[0].status, 'CONFIRMED'); assert.equal(s.confirmed, 'SUSPENDED');
});
test('ACK duplicado não prolonga prazo de aplicação nem renova estado', () => {
  let s = sent(ready()); const a = ack(s); s = msg(s, a, 10);
  const before = structuredClone(s); s = msg(s, a, 11);
  assert.equal(s.commands[0].acceptedAt, before.commands[0].acceptedAt); assert.equal(s.stateAt, before.stateAt);
});
test('ACK duplicado com sequência nova também não reabre prazo', () => {
  let s = sent(ready()); s = msg(s, ack(s), 10); s = msg(s, ack(s), 11);
  assert.equal(s.commands[0].acceptedAt, 10);
});
test('ACK atrasado após timeout não reabre pedido nem presume OFF', () => {
  let s = sent(ready()); const a = ack(s);
  s = step(s, { type: 'tick', now: s.commands[0].sentAt + DEADLINES.ack });
  s = msg(s, a); assert.equal(s.commands[0].status, 'UNKNOWN'); assert.deepEqual(s.pumps, [null, null, null]);
});
test('ACK de outra sessão, época, comando ou revisão antiga é ignorado', () => {
  const s = sent(ready());
  for (const extra of [{ session: '0000000100000002' }, { backendEpoch: '0000000000000002' }, { command: 99 }, { revision: 0 }]) {
    const next = msg(s, ack(s, extra)); assert.equal(next.commands[0].status, 'SENT'); assert.equal(next.lastSequence, s.lastSequence);
  }
});
test('revisão superior é divergência; nunca adotada como autorização', () => {
  const s = msg(ready(), state({ sequence: 3, revision: 1 }));
  assert.equal(s.phase, 'POLICY_DIVERGENT'); assert.equal(s.desired, 'SUSPENDED'); assert.equal(s.revision, 0);
});
test('suspensão solicitada preserva saída conhecida ON até aplicação', () => {
  let s = msg(ready(), state({ sequence: 3, pumps: [false, false, true] }));
  s = sent(s); assert.equal(s.pumps[2], true); assert.equal(s.commands[0].status, 'SENT');
  s = msg(s, ack(s)); assert.equal(s.pumps[2], true);
  s = msg(s, result(s)); assert.deepEqual(s.pumps, [false, false, false]);
});
test('resultado com uma saída ON não confirma suspensão global', () => {
  let s = sent(ready()); s = msg(s, result(s, { pumps: [true, false, false] }));
  assert.equal(s.phase, 'RESULT_INCONSISTENT'); assert.equal(s.commands[0].status, 'UNKNOWN');
});
test('retomada explícita MASTER exige resultado AUTO, perfil e revisão corretos', () => {
  let s = sent(ready(), 'resume'); assert.equal(s.desired, 'ENABLED'); assert.equal(s.confirmed, 'SUSPENDED');
  s = msg(s, ack(s)); assert.equal(s.confirmed, 'SUSPENDED');
  s = msg(s, result(s, { policy: 'ENABLED', mode: 'AUTO' }));
  assert.equal(s.phase, 'ENABLED_CONFIRMED'); assert.deepEqual(s.pumps, [false, false, false]);
});
test('retomada sem autorização, por CLIENTE ou com saídas ON é recusada', () => {
  for (const extra of [{ authorized: false }, { role: 'cliente' }, { actor: null }]) assert.equal(request(ready(), 'resume', extra).commands[0].reason, 'UNAUTHORIZED');
  const s = msg(ready(), state({ sequence: 3, pumps: [true, false, false] }));
  assert.equal(request(s, 'resume').commands[0].reason, 'OUTPUTS_NOT_OFF');
});
test('telemetria ENABLED sem resultado causal não autoriza retomada', () => {
  const s = msg(ready(), state({ sequence: 3, policy: 'ENABLED', mode: 'AUTO' }));
  assert.equal(s.phase, 'POLICY_DIVERGENT'); assert.equal(s.confirmed, 'UNKNOWN');
});
test('telemetria não transforma pedido incerto em sucesso causal', () => {
  let s = sent(ready()); s = step(s, { type: 'tick', now: s.at + DEADLINES.ack });
  s = step(s, { type: 'open', now: s.at }); s = msg(s, hello(), s.at, { bootVerified: true });
  s = msg(s, negotiated({ session: '0000000100000002' }));
  s = msg(s, state({ session: s.session, revision: s.revision }));
  assert.equal(s.confirmed, 'SUSPENDED'); assert.equal(s.commands[0].status, 'UNKNOWN');
});
test('reconexão exige link novo; comandos e confirmações anteriores ficam inválidos', () => {
  let s = sent(ready()); const a = ack(s);
  s = step(s, { type: 'open', now: 10 }); s = msg(s, hello(), 11, { bootVerified: true });
  assert.equal(msg(s, negotiated(), 12).session, null);
  s = msg(s, negotiated({ session: '0000000100000002' }), 12);
  s = msg(s, a, 13); assert.equal(s.commands[0].status, 'UNKNOWN'); assert.equal(s.confirmed, 'UNKNOWN');
});
test('reinício de controlador durante negociação exige boot/sessão novos', () => {
  let s = msg(start(), hello(), 1, { bootVerified: true });
  s = msg(s, hello({ boot: 2 }), 2, { bootVerified: true });
  assert.equal(msg(s, negotiated(), 3).session, null);
  s = msg(s, negotiated({ session: '0000000200000001' }), 3); assert.equal(s.phase, 'RECONCILING');
});
test('reinício do backend invalida fila, evidência e confirmações de época antiga', () => {
  let s = sent(ready()); const a = ack(s);
  s = step(s, { type: 'restart', backendEpoch: '0000000000000002', now: 10 });
  s = msg(s, a); assert.equal(s.commands[0].status, 'UNKNOWN'); assert.equal(s.desired, 'SUSPENDED');
  assert.throws(() => step(s, { type: 'restart', backendEpoch: s.backendEpoch, now: 10 }));
});
test('boot antigo após nova sessão é rejeitado', () => {
  let s = step(ready(), { type: 'open', now: 10 }); s = msg(s, hello({ boot: 2 }), 11, { bootVerified: true });
  s = msg(s, negotiated({ session: '0000000200000001' }), 12);
  assert.equal(msg(s, hello({ boot: 1 }), 13, { bootVerified: true }).phase, 'FRESHNESS_UNPROVEN');
});
test('estado vencido é desconhecido; ACK e heartbeat não renovam sensores', () => {
  let s = sent(ready()); s = msg(s, ack(s), 10);
  s = msg(s, { version: 2, type: 'heartbeat', sequence: 1, session: sess, backendEpoch: epoch }, 100);
  assert.equal(s.sensorAgeMs, 0); assert.equal(s.stateAt, 3);
  s = step(s, { type: 'tick', now: 5003 }); assert.equal(s.phase, 'STATE_STALE'); assert.deepEqual(s.pumps, [null, null, null]); assert.equal(s.sensorAgeMs, null);
});
test('heartbeat vencido independe de estados recentes', () => {
  let s = ready();
  s = msg(s, state({ sequence: 3 }), 4000); s = msg(s, state({ sequence: 4 }), 8000);
  s = step(s, { type: 'tick', now: 10002 }); assert.equal(s.phase, 'COMMUNICATION_LOST');
});
test('prazos de fila, transmissão, ACK e aplicação têm inícios independentes', () => {
  const options = { deadlines: { state: 100000, heartbeat: 100000 } };
  let s = request(ready(options));
  s = step(s, { type: 'transmit', id: 'cmd-1', now: 4000, ...auth });
  s = step(s, { type: 'transmitted', id: 'cmd-1', now: 4500 });
  s = msg(s, ack(s), 6000); // Mais de 5 s após admissão, mas dentro do prazo próprio.
  s = msg(s, result(s), 10000); assert.equal(s.commands[0].status, 'CONFIRMED');
  const c = s.commands[0]; assert.equal(c.receivedAt, 3); assert.equal(c.txAt, 4000); assert.equal(c.sentAt, 4500); assert.equal(c.acceptedAt, 6000);
});
test('fila vencida cancela só o comprovadamente não transmitido', () => {
  let s = request(ready({ deadlines: { state: 100000, heartbeat: 100000 } }));
  s = step(s, { type: 'tick', now: 5003 }); assert.equal(s.commands[0].status, 'CANCELLED'); assert.equal(s.session, sess);
});
test('transmissão vencida tem efeito incerto, sem declarar cancelamento antes de envio', () => {
  let s = request(ready()); s = step(s, { type: 'transmit', id: 'cmd-1', now: 4, ...auth });
  s = step(s, { type: 'tick', now: 1004 }); assert.equal(s.phase, 'TRANSMISSION_TIMEOUT'); assert.equal(s.commands[0].status, 'UNKNOWN');
});
test('aplicação vencida não vira recusa; confirmação tardia não reabre resultado', () => {
  let s = sent(ready({ deadlines: { state: 100000, heartbeat: 100000 } })); s = msg(s, ack(s), 10); const r = result(s);
  s = step(s, { type: 'tick', now: 5010 }); s = msg(s, r);
  assert.equal(s.phase, 'APPLICATION_TIMEOUT'); assert.equal(s.commands[0].status, 'UNKNOWN');
});
test('NACK e resultado de expiração são recusas conhecidas sem inventar OFF', () => {
  let s = sent(ready()); s = msg(s, ack(s, { accepted: false, reason: 'SOIL_WET' }));
  assert.equal(s.commands[0].status, 'REFUSED'); assert.equal(s.commands[0].reason, 'SOIL_WET');
  s = sent(ready()); s = msg(s, result(s, { outcome: 'EXPIRED', reason: 'EXPIRED' })); assert.equal(s.commands[0].reason, 'EXPIRED');
});
test('manual novo em suspensão preserva política e confirma só a saída correspondente', () => {
  let s = sent(ready(), 'manual', { pump: 3, on: true, durationMs: 4000 });
  s = msg(s, ack(s)); assert.equal(s.pumps[2], false);
  s = msg(s, result(s, { pumps: [false, false, true] })); assert.equal(s.pumps[2], true); assert.equal(s.desired, 'SUSPENDED');
});
test('guardas fornecidas não podem ser ignoradas, inclusive SOIL_WET', () => {
  for (const reason of ['SOIL_WET', 'SOURCE_EMPTY', 'SENSOR', 'COOLDOWN', 'CAPACITY', 'GAP', 'MAX_CYCLE']) {
    const s = request(ready(), 'manual', { pump: 3, on: true, durationMs: 4000, blockers: [reason] }); assert.equal(s.commands[0].reason, reason);
  }
  assert.throws(() => request(ready(), 'manual', { pump: 3, on: true, durationMs: 4000, ignoreSafety: true }));
});
test('OFF e suspensão não exigem sensores saudáveis; autorização permanece obrigatória', () => {
  assert.equal(request(ready(), 'suspend', { conditionsValid: false, blockers: ['SENSOR'] }).commands[0].status, 'QUEUED');
  assert.equal(request(ready(), 'manual', { pump: 3, on: false, durationMs: 0, conditionsValid: false, blockers: ['SENSOR'] }).commands[0].status, 'QUEUED');
});
test('duração máxima, perfil e escopo individual não são flexibilizados', () => {
  assert.throws(() => request(ready(), 'manual', { pump: 3, on: true, durationMs: 60001 }));
  assert.equal(request(ready(), 'resume', { profile: '00000002' }).commands[0].reason, 'PROFILE');
  assert.throws(() => request(ready(), 'suspendPump'));
  assert.throws(() => request(ready(), 'schedule')); // Execução condicionada não foi implementada aqui.
});
test('barreira nova cancela fila, invalida retomada em trânsito e vence resultado antigo', () => {
  let s = sent(ready(), 'resume'); const oldResult = result(s, { policy: 'ENABLED', mode: 'AUTO' });
  s = request(s, 'suspend', { id: 'stop-2' }); assert.equal(s.commands[0].status, 'UNKNOWN');
  assert.equal(s.desired, 'SUSPENDED'); s = msg(s, oldResult); assert.equal(s.confirmed, 'SUSPENDED');
  const queued = request(request(ready(), 'manual', { pump: 3, on: true, durationMs: 4000 }), 'suspend', { id: 'stop-2' });
  assert.equal(queued.commands[0].status, 'CANCELLED');
});
test('idempotência exige mesma intenção, autor e autorização atual', () => {
  const s = request(ready()); assert.equal(request(s).commands.length, 1);
  assert.throws(() => request(s, 'resume')); assert.throws(() => request(s, 'suspend', { authorized: false }));
});
test('revogação na fila impede transmissão', () => {
  const s = step(request(ready()), { type: 'transmit', id: 'cmd-1', now: 4, ...auth, authorized: false });
  assert.equal(s.commands[0].reason, 'UNAUTHORIZED'); assert.equal(s.commands[0].status, 'REFUSED');
});
test('IDs recusados não colidem com IDs numéricos de novos pedidos aceitos', () => {
  let s = request(ready(), 'resume', { authorized: false }); s = sent(s, 'suspend', { id: 'stop-2' });
  s = msg(s, ack(s)); assert.equal(s.commands[0].command, null); assert.equal(s.commands[1].status, 'ACCEPTED_PENDING');
});
test('esgotamento reserva último valor para inibição e não faz wrap', () => {
  let s = ready(); s.nextCommand = U32; s.revision = U32 - 1;
  assert.equal(request(s, 'resume').commands[0].reason, 'COUNTER_EXHAUSTED');
  s = request(s); assert.equal(s.commands[0].command, U32); assert.equal(s.revision, U32);
  assert.equal(request(s, 'suspend', { id: 'stop-2' }).commands[1].reason, 'COUNTER_EXHAUSTED');
});
test('relógio regressivo falha conservadoramente', () => {
  assert.equal(step(ready(), { type: 'tick', now: 1 }).phase, 'CLOCK_UNCERTAIN');
});
test('validação fechada rejeita tipos, campos, ausências e mensagens incoerentes', () => {
  const invalid = [null, [], { ...hello(), version: 3 }, { ...hello(), boot: 0 }, { ...hello(), capabilities: [...REQUIRED, REQUIRED[0]] },
    { ...state(), extra: true }, { ...state(), pumps: [null, false, false] }, { ...state(), revision: -1 }, { ...state(), sensorAgeMs: NaN },
    { ...state(), sequence: U32 + 1 }, { ...state(), profile: '00000000' }, { ...state(), dry: null }, { ...state(), policy: 'ENABLED' },
    { ...state(), session: '0000000000000000' }, { ...state(), backendEpoch: '0000000000000000' }, { ...state(), type: 'L' }];
  for (const m of invalid) assert.throws(() => validateMessage(m));
  const good = state(); delete good.wet; assert.throws(() => validateMessage(good));
  assert.equal(validateMessage(state({ sensorAgeMs: null })).sensorAgeMs, null);
});
test('modelo é imutável inclusive em erro', () => {
  const s = ready(); const copy = structuredClone(s); request(s); assert.deepEqual(s, copy);
  assert.throws(() => msg(s, state({ pumps: [true] }))); assert.deepEqual(s, copy);
});
test('confirmação de revisão anterior não comprova suspensão nova', () => {
  let s = sent(ready()); assert.equal(s.revision, 1); assert.equal(s.confirmedRevision, 0);
  s = msg(s, ack(s)); assert.equal(s.confirmedRevision, 0);
  s = msg(s, result(s)); assert.equal(s.confirmedRevision, 1);
});
test('mudança de perfil entre admissão e envio recusa o pedido antigo', () => {
  let s = request(ready(), 'manual', { pump: 3, on: true, durationMs: 4000 });
  s = msg(s, state({ sequence: 3, profile: '00000002' }));
  s = step(s, { type: 'transmit', id: 'cmd-1', now: 4, ...auth });
  assert.equal(s.commands[0].status, 'REFUSED'); assert.equal(s.commands[0].reason, 'STATE_CHANGED');
});
test('isolamento: nenhuma importação INT-AUT-1 no runtime e VERSION v1 intacto', () => {
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  for (const file of ['server.js', ...walk('src'), ...walk('public'), ...walk('firmware/sda')].filter(f => /\.(js|html|h|ino)$/.test(f))) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /int-aut1-contract/);
  assert.equal(require('../src/protocol').VERSION, 1);
  const { encode, decode } = require('../src/protocol');
  assert.equal(encode(7, { cmd: 'heartbeat' }), '{"v":1,"seq":7,"data":{"cmd":"heartbeat"},"checksum":2046}\n');
  assert.equal(decode(encode(7, { cmd: 'heartbeat' }), { command: true }).v, 1);
  assert.throws(() => decode('{"v":2,"seq":1,"data":{},"checksum":0}\n'));
});
