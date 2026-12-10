'use strict';
// Especificação executável INT-AUT-1. Objetos em memória; NÃO importar no runtime.
// Não é codec, autenticador, persistência, controlador ou transporte.
const U32 = 0xffffffff;
const REQUIRED = Object.freeze(['globalSuspend', 'safeBoot', 'session', 'policyRevision', 'appliedResult', 'query', 'profile', 'expiry']);
const CAPABILITIES = Object.freeze([...REQUIRED, 'conditionalSchedule']);
const DEADLINES = Object.freeze({ negotiation: 5000, reconciliation: 5000, queue: 5000, transmission: 1000, ack: 2500, application: 5000, state: 5000, heartbeat: 10000 });
const REASONS = Object.freeze(['OK', 'BOOT', 'SOURCE_EMPTY', 'DESTINATION_FULL', 'SENSOR', 'COOLDOWN', 'MAX_CYCLE', 'CAPACITY', 'GAP', 'SOIL_WET', 'OLD_SEQUENCE', 'BAD_FRAME', 'PARAMETER', 'UNAUTHORIZED', 'OLD_SESSION', 'OLD_REVISION', 'DIVERGENT_POLICY', 'PROFILE', 'EXPIRED', 'CANCELLED', 'COUNTER_EXHAUSTED', 'PERSISTENCE', 'INCOMPATIBLE']);
const TERMINAL = ['CONFIRMED', 'REFUSED', 'UNKNOWN', 'CANCELLED'];
const check = (condition, message) => { if (!condition) throw new Error(message); };
const uint = x => Number.isInteger(x) && x >= 0 && x <= U32;
const hex = (x, n) => typeof x === 'string' && new RegExp(`^[a-f0-9]{${n}}$`).test(x);
const ref = x => hex(x, 8) && x !== '00000000';
const session = x => hex(x, 16) && parseInt(x.slice(0, 8), 16) > 0 && parseInt(x.slice(8), 16) > 0;
function fields(m, names) {
  check(m && Object.getPrototypeOf(m) === Object.prototype, 'Objeto de contrato inválido');
  const keys = names.split(' ');
  check(Object.keys(m).length === keys.length && keys.every(k => Object.hasOwn(m, k)), 'Campos ausentes ou extras');
}
function observation(m) {
  check(['SUSPENDED', 'ENABLED'].includes(m.policy) && ['MANUAL', 'AUTO'].includes(m.mode), 'Política/modo inválidos');
  check((m.policy === 'SUSPENDED') === (m.mode === 'MANUAL'), 'Política/modo contraditórios');
  check(Array.isArray(m.pumps) && m.pumps.length === 3 && m.pumps.every(p => typeof p === 'boolean'), 'Saídas inválidas');
  check(ref(m.profile) && Number.isInteger(m.dry) && Number.isInteger(m.wet) && m.dry >= 0 && m.dry < m.wet && m.wet <= 100, 'Perfil inválido');
}
function validateMessage(m) {
  check(m && m.version === 2, 'Versão incompatível');
  const common = 'version type sequence';
  const identity = ' session backendEpoch';
  const observed = ' policy mode pumps profile dry wet';
  const schemas = {
    hello: common + ' device source boot firmware capabilities',
    negotiated: common + identity + ' capabilities',
    ack: common + identity + ' command revision accepted reason',
    result: common + identity + ' command revision outcome reason' + observed,
    state: common + identity + ' revision' + observed + ' sensorAgeMs',
    heartbeat: common + identity
  };
  check(Object.hasOwn(schemas, m.type), 'Tipo inválido');
  fields(m, schemas[m.type]);
  check(uint(m.sequence) && m.sequence > 0, 'Sequência inválida');
  if (m.type === 'hello') {
    check(typeof m.device === 'string' && /^[a-z0-9-]{1,24}$/.test(m.device), 'Dispositivo inválido');
    check(['SIMULATION', 'HARDWARE'].includes(m.source) && uint(m.boot) && m.boot > 0, 'Boot/origem inválidos');
    check(typeof m.firmware === 'string' && /^[a-zA-Z0-9.-]{1,24}$/.test(m.firmware), 'Build inválido');
  } else check(session(m.session) && hex(m.backendEpoch, 16) && m.backendEpoch !== '0000000000000000', 'Sessão/época inválidas');
  if (['hello', 'negotiated'].includes(m.type)) {
    check(Array.isArray(m.capabilities) && m.capabilities.length <= CAPABILITIES.length && new Set(m.capabilities).size === m.capabilities.length && m.capabilities.every(c => CAPABILITIES.includes(c)), 'Capacidades inválidas');
  }
  if (Object.hasOwn(m, 'revision')) check(uint(m.revision), 'Revisão inválida');
  if (['ack', 'result'].includes(m.type)) {
    check(uint(m.command) && m.command > 0 && REASONS.includes(m.reason), 'Correlação/motivo inválidos');
    if (m.type === 'ack') check(typeof m.accepted === 'boolean' && (m.accepted === (m.reason === 'OK')), 'ACK inválido');
    else {
      check(['APPLIED', 'REFUSED', 'EXPIRED', 'CANCELLED'].includes(m.outcome), 'Resultado inválido');
      check(m.outcome === 'APPLIED' ? m.reason === 'OK' : m.reason !== 'OK', 'Resultado/motivo contraditórios');
      if (['EXPIRED', 'CANCELLED'].includes(m.outcome)) check(m.reason === m.outcome, 'Motivo terminal inválido');
    }
  }
  if (['state', 'result'].includes(m.type)) observation(m);
  if (m.type === 'state') check(m.sensorAgeMs === null || uint(m.sensorAgeMs), 'Idade inválida');
  return m;
}
function initial({ backendEpoch, device = 'hydra', source = 'SIMULATION', revision = 0, anchorRevision = 0, anchorVerified = false, deadlines = {} } = {}) {
  check(hex(backendEpoch, 16) && backendEpoch !== '0000000000000000', 'Época do backend obrigatória');
  check(uint(revision) && uint(anchorRevision) && typeof anchorVerified === 'boolean', 'Estado durável inválido');
  check(typeof device === 'string' && /^[a-z0-9-]{1,24}$/.test(device) && ['SIMULATION', 'HARDWARE'].includes(source), 'Instalação inválida');
  check(Object.keys(deadlines).every(k => Object.hasOwn(DEADLINES, k)) && Object.values(deadlines).every(x => Number.isSafeInteger(x) && x > 0), 'Prazos inválidos');
  return { backendEpoch, device, source, revision, anchorRevision, anchorVerified,
    phase: revision < anchorRevision ? 'ROLLBACK' : 'UNAVAILABLE', desired: 'SUSPENDED', confirmed: 'UNKNOWN', confirmedRevision: null, mode: null,
    pumps: [null, null, null], profile: null, dry: null, wet: null, sensorAgeMs: null, commands: [],
    session: null, seenSessions: [], boot: null, lastBoot: 0, lastLink: 0, lastSequence: 0, heartbeatSequence: 0,
    capabilities: [], at: 0, stateAt: null, heartbeatAt: null, phaseAt: 0, nextCommand: 1, deadlines: { ...DEADLINES, ...deadlines } };
}
function invalidate(s, phase) {
  for (const c of s.commands) if (!TERMINAL.includes(c.status)) c.status = c.status === 'QUEUED' ? 'CANCELLED' : 'UNKNOWN';
  s.phase = phase; s.desired = 'SUSPENDED'; s.confirmed = 'UNKNOWN'; s.confirmedRevision = null; s.mode = null;
  s.pumps = [null, null, null]; s.profile = null; s.dry = null; s.wet = null; s.sensorAgeMs = null;
  s.session = null; s.stateAt = null; s.heartbeatAt = null;
}
function advance(s, now) {
  check(Number.isSafeInteger(now) && now >= 0, 'Relógio inválido');
  if (now < s.at) { invalidate(s, 'CLOCK_UNCERTAIN'); return false; }
  s.at = now;
  const elapsed = (start, limit) => start !== null && now - start >= limit;
  if (['NEGOTIATING', 'AWAITING_HELLO'].includes(s.phase) && elapsed(s.phaseAt, s.deadlines.negotiation)) invalidate(s, 'NEGOTIATION_TIMEOUT');
  if (s.phase === 'RECONCILING' && elapsed(s.phaseAt, s.deadlines.reconciliation)) invalidate(s, 'RECONCILIATION_TIMEOUT');
  if (s.session && elapsed(s.stateAt, s.deadlines.state)) invalidate(s, 'STATE_STALE');
  if (s.session && elapsed(s.heartbeatAt, s.deadlines.heartbeat)) invalidate(s, 'COMMUNICATION_LOST');
  for (const c of s.commands) {
    if (c.status === 'QUEUED' && elapsed(c.receivedAt, s.deadlines.queue)) { c.status = 'CANCELLED'; c.reason = 'QUEUE_EXPIRED'; }
    else if (c.status === 'TRANSMITTING' && elapsed(c.txAt, s.deadlines.transmission)) { invalidate(s, 'TRANSMISSION_TIMEOUT'); break; }
    else if (c.status === 'SENT' && elapsed(c.sentAt, s.deadlines.ack)) { invalidate(s, 'ACK_TIMEOUT'); break; }
    else if (c.status === 'ACCEPTED_PENDING' && elapsed(c.acceptedAt, s.deadlines.application)) { invalidate(s, 'APPLICATION_TIMEOUT'); break; }
  }
  return true;
}
function transition(previous, event) {
  const s = structuredClone(previous);
  check(event && typeof event.type === 'string', 'Evento inválido');
  if (!advance(s, event.now)) return s;
  if (event.type === 'tick') return s;
  if (event.type === 'open') {
    invalidate(s, 'AWAITING_HELLO'); s.phaseAt = s.at; return s;
  }
  if (event.type === 'disconnect' || event.type === 'negotiationFailure') { invalidate(s, event.type === 'disconnect' ? 'COMMUNICATION_LOST' : 'NEGOTIATION_FAILED'); return s; }
  if (event.type === 'restart') {
    check(hex(event.backendEpoch, 16) && event.backendEpoch !== s.backendEpoch && event.backendEpoch !== '0000000000000000', 'Nova época obrigatória');
    invalidate(s, 'UNAVAILABLE'); s.backendEpoch = event.backendEpoch; return s;
  }
  if (event.type === 'legacy') { invalidate(s, event.version === 1 ? 'LEGACY_V1_READ_ONLY' : 'INCOMPATIBLE'); return s; }
  if (event.type === 'message') {
    const m = validateMessage(event.message);
    if (m.type === 'hello') {
      if (!['AWAITING_HELLO', 'NEGOTIATING'].includes(s.phase)) invalidate(s, 'AWAITING_HELLO');
      if (m.device !== s.device || m.source !== s.source || REQUIRED.some(c => !m.capabilities.includes(c))) { invalidate(s, 'INCOMPATIBLE'); return s; }
      if (m.boot < s.lastBoot || !s.anchorVerified || s.revision < s.anchorRevision || event.bootVerified !== true) { invalidate(s, 'FRESHNESS_UNPROVEN'); return s; }
      s.boot = m.boot; s.capabilities = [...m.capabilities]; s.phase = 'NEGOTIATING'; s.phaseAt = s.at; return s;
    }
    if (m.type === 'negotiated') {
      if (s.phase !== 'NEGOTIATING' || m.backendEpoch !== s.backendEpoch || parseInt(m.session.slice(0, 8), 16) !== s.boot || s.seenSessions.includes(m.session) || REQUIRED.some(c => !m.capabilities.includes(c)) || m.capabilities.some(c => !s.capabilities.includes(c))) return s;
      const link = parseInt(m.session.slice(8), 16);
      if (s.boot === s.lastBoot && link <= s.lastLink) return s;
      s.lastBoot = s.boot; s.lastLink = link; s.seenSessions.push(m.session); s.session = m.session;
      s.capabilities = [...m.capabilities]; s.lastSequence = m.sequence; s.heartbeatSequence = 0;
      s.phase = 'RECONCILING'; s.phaseAt = s.at; s.heartbeatAt = s.at; return s;
    }
    if (!s.session || m.session !== s.session || m.backendEpoch !== s.backendEpoch) return s;
    if (m.type === 'heartbeat') {
      if (m.sequence <= s.heartbeatSequence) return s;
      s.heartbeatSequence = m.sequence; s.heartbeatAt = s.at; return s;
    }
    if (m.sequence <= s.lastSequence || m.revision < s.revision) return s;
    if (m.revision > s.revision) { invalidate(s, 'POLICY_DIVERGENT'); return s; }
    const c = ['ack', 'result'].includes(m.type) ? s.commands.find(c => c.command === m.command && c.session === m.session && c.revision === m.revision && c.backendEpoch === m.backendEpoch) : null;
    if (m.type !== 'state' && (!c || TERMINAL.includes(c.status) || !['SENT', 'ACCEPTED_PENDING'].includes(c.status))) return s;
    if (m.type === 'result' && m.outcome === 'APPLIED') {
      const policy = c.kind === 'resume' ? 'ENABLED' : 'SUSPENDED';
      const effect = c.kind === 'suspend' ? m.pumps.every(p => !p) : c.kind === 'manual' ? m.pumps[c.pump - 1] === c.on : true;
      if (m.policy !== policy || !effect || (c.kind !== 'suspend' && (m.profile !== c.profile || m.dry !== c.dry || m.wet !== c.wet))) { invalidate(s, 'RESULT_INCONSISTENT'); return s; }
    }
    s.lastSequence = m.sequence;
    if (m.type === 'ack') {
      if (c.status !== 'SENT') return s;
      c.status = m.accepted ? 'ACCEPTED_PENDING' : 'REFUSED'; c.reason = m.reason; c.acceptedAt = s.at;
      return s;
    }
    if (m.type === 'result') {
      c.status = m.outcome === 'APPLIED' ? 'CONFIRMED' : 'REFUSED'; c.reason = m.reason;
      // RESULT é causal, mas não renova a idade de sensores/telemetria.
      if (m.outcome === 'APPLIED') {
        s.confirmed = m.policy; s.confirmedRevision = m.revision; s.mode = m.mode; s.pumps = [...m.pumps]; s.profile = m.profile; s.dry = m.dry; s.wet = m.wet;
        s.phase = c.kind === 'resume' ? 'ENABLED_CONFIRMED' : 'SUSPENDED_CONFIRMED';
      }
      return s;
    }
    const enabledResult = s.commands.some(c => c.kind === 'resume' && c.status === 'CONFIRMED' && c.session === s.session && c.revision === s.revision);
    if (m.policy !== s.desired || (m.policy === 'ENABLED' && !enabledResult)) { invalidate(s, 'POLICY_DIVERGENT'); return s; }
    s.confirmed = m.policy; s.confirmedRevision = m.revision; s.mode = m.mode; s.pumps = [...m.pumps]; s.profile = m.profile; s.dry = m.dry; s.wet = m.wet;
    s.sensorAgeMs = m.sensorAgeMs; s.stateAt = s.at; s.phase = m.policy === 'SUSPENDED' ? 'SUSPENDED_CONFIRMED' : 'ENABLED_CONFIRMED';
    return s;
  }
  if (event.type === 'request') {
    check(['suspend', 'resume', 'manual'].includes(event.kind), 'Escopo não suportado');
    check(typeof event.id === 'string' && /^[a-z0-9-]{1,24}$/.test(event.id), 'ID inválido');
    const same = s.commands.find(c => c.id === event.id);
    const intention = { kind: event.kind, actor: event.actor, pump: event.pump ?? null, on: event.on ?? null, durationMs: event.durationMs ?? null };
    if (same) { check(event.authorized === true && event.role === 'master' && event.actor === same.actor, 'Autorização vigente obrigatória'); check(JSON.stringify(same.intention) === JSON.stringify(intention), 'Chave reutilizada com intenção divergente'); return s; }
    check(!Object.hasOwn(event, 'ignoreSafety'), 'Não existe exceção de segurança');
    const c = { id: event.id, ...intention, intention, command: s.nextCommand, session: s.session, backendEpoch: s.backendEpoch,
      revision: s.revision, status: 'QUEUED', reason: null, receivedAt: s.at, profile: s.profile, dry: s.dry, wet: s.wet };
    const refuse = reason => { c.command = null; c.status = 'REFUSED'; c.reason = reason; s.commands.push(c); return s; };
    if (event.authorized !== true || event.role !== 'master' || !Number.isSafeInteger(event.actor) || event.actor <= 0) return refuse('UNAUTHORIZED');
    if (!s.session || !s.anchorVerified || s.revision < s.anchorRevision) return refuse('UNAVAILABLE');
    if (s.nextCommand >= U32 || s.revision >= U32 - 1) {
      if (event.kind !== 'suspend' || s.nextCommand > U32 || s.revision === U32) return refuse('COUNTER_EXHAUSTED');
    }
    if (event.kind !== 'suspend') {
      if (s.phase !== 'SUSPENDED_CONFIRMED' || s.confirmed !== 'SUSPENDED' || s.desired !== 'SUSPENDED' || s.stateAt === null) return refuse('NOT_RECONCILED');
      if (event.kind === 'resume' || event.on !== false) {
        check(Array.isArray(event.blockers) && event.blockers.every(x => REASONS.includes(x) && x !== 'OK'), 'Guardas obrigatórias ausentes');
        if (event.conditionsValid !== true || event.blockers.length) return refuse(event.blockers[0] || 'SENSOR');
      }
      if (event.profile !== s.profile || event.dry !== s.dry || event.wet !== s.wet) return refuse('PROFILE');
      if (event.kind === 'resume' && s.pumps.some(Boolean)) return refuse('OUTPUTS_NOT_OFF');
      if (event.kind === 'manual') {
        check(Number.isInteger(event.pump) && event.pump >= 1 && event.pump <= 3 && typeof event.on === 'boolean', 'Alvo inválido');
        check(Number.isInteger(event.durationMs) && event.durationMs >= 0 && event.durationMs <= [120000, 120000, 60000][event.pump - 1] && (!event.on || event.durationMs > 0), 'Duração inválida');
      }
    }
    if (event.kind === 'suspend') {
      for (const old of s.commands) if (!TERMINAL.includes(old.status)) old.status = old.status === 'QUEUED' ? 'CANCELLED' : 'UNKNOWN';
      s.desired = 'SUSPENDED'; s.revision++; c.revision = s.revision;
    } else if (event.kind === 'resume') { s.desired = 'ENABLED'; s.revision++; c.revision = s.revision; }
    s.nextCommand++; s.commands.push(c); return s;
  }
  if (['transmit', 'transmitted'].includes(event.type)) {
    const c = s.commands.find(c => c.id === event.id);
    check(c, 'Pedido inexistente');
    if (TERMINAL.includes(c.status)) return s;
    if (event.type === 'transmit') {
      check(c.status === 'QUEUED', 'Transição inválida');
      if (event.authorized !== true || event.role !== 'master' || event.actor !== c.actor) { c.status = 'REFUSED'; c.reason = 'UNAUTHORIZED'; return s; }
      if (!s.session || c.session !== s.session || c.revision !== s.revision) { c.status = 'CANCELLED'; return s; }
      if (c.kind !== 'suspend' && (s.confirmed !== 'SUSPENDED' || c.profile !== s.profile || c.dry !== s.dry || c.wet !== s.wet || (c.kind === 'resume' && s.pumps.some(Boolean)))) { c.status = 'REFUSED'; c.reason = 'STATE_CHANGED'; return s; }
      if (s.commands.some(x => x !== c && ['TRANSMITTING', 'SENT', 'ACCEPTED_PENDING'].includes(x.status))) return s;
      if (c.kind !== 'suspend' && s.commands.some(x => x.kind === 'suspend' && x.status === 'QUEUED')) return s;
      c.status = 'TRANSMITTING'; c.txAt = s.at;
    } else { check(c.status === 'TRANSMITTING', 'Transmissão não iniciada'); c.status = 'SENT'; c.sentAt = s.at; }
    return s;
  }
  throw new Error('Evento não suportado');
}
module.exports = { U32, REQUIRED, CAPABILITIES, DEADLINES, REASONS, initial, transition, validateMessage };
