'use strict';
// AUT-2A: modelo de especificação executável. Nunca importar no runtime.
const VERSION = 2;
const COMMANDS = ['suspend', 'resume', 'manual', 'schedule'];
const STATUS = ['QUEUED', 'SENT', 'ACCEPTED_PENDING', 'CONFIRMED', 'REFUSED', 'CANCELLED', 'UNKNOWN'];
function requireThat(condition, message) { if (!condition) throw new Error(message); }
function initial(durable = null) {
  requireThat(durable === null || (Number.isInteger(durable.revision) && durable.revision >= 0 && durable.revision <= 0xffffffff && durable.desired === 'SUSPENDED'), 'Invalid durable policy');
  return { version: VERSION, session: null, communication: 'UNAVAILABLE', revision: durable?.revision ?? 0,
    desired: 'SUSPENDED', confirmed: 'UNKNOWN', requestedMode: null, confirmedMode: null,
    resume: 'NOT_REQUESTED', pumps: [null, null, null], profile: null, commands: [], occurrences: [], sessions: [], lastEvidence: -1 };
}
function validateMessage(m) {
  requireThat(m && m.version === VERSION, 'Incompatible version');
  requireThat(typeof m.session === 'string' && /^[a-f0-9]{16}$/.test(m.session), 'Invalid session');
  for (const key of ['revision', 'sequence']) requireThat(Number.isSafeInteger(m[key]) && m[key] >= 0 && m[key] <= 0xffffffff, 'Invalid '+key);
  requireThat(['AUTO', 'MANUAL'].includes(m.mode), 'Invalid mode');
  requireThat(['ENABLED', 'SUSPENDED'].includes(m.policy), 'Invalid policy');
  requireThat(Array.isArray(m.pumps) && m.pumps.length === 3 && m.pumps.every(p => typeof p === 'boolean'), 'Invalid pumps');
  requireThat(typeof m.profile === 'string' && /^[a-f0-9]{8}$/.test(m.profile), 'Invalid profile');
  if (m.type === 'ack') {
    requireThat(typeof m.id === 'string' && /^[a-z0-9-]{1,24}$/.test(m.id), 'Invalid id');
    requireThat(typeof m.ok === 'boolean' && typeof m.applied === 'boolean', 'Invalid ACK');
    requireThat(typeof m.reason === 'string' && /^[A-Z_]{1,32}$/.test(m.reason), 'Invalid reason');
  } else requireThat(m.type === 'state', 'Invalid type');
  return m;
}
function transition(previous, event) {
  const s = structuredClone(previous);
  requireThat(s.version === VERSION && event && typeof event.type === 'string', 'Invalid contract');
  const pending = c => ['QUEUED', 'SENT', 'ACCEPTED_PENDING'].includes(c.status);
  const invalidate = () => {
    for (const c of s.commands) if (pending(c)) c.status = c.status === 'QUEUED' ? 'CANCELLED' : 'UNKNOWN';
    s.confirmed = 'UNKNOWN'; s.confirmedMode = null; s.pumps = [null, null, null]; s.profile = null;
    if (s.resume === 'REQUESTED') s.resume = 'UNKNOWN';
  };
  if (event.type === 'disconnect' || event.type === 'restart') {
    invalidate(); s.communication = 'UNAVAILABLE'; s.session = null; s.desired = 'SUSPENDED';
    return s;
  }
  if (event.type === 'connect') {
    requireThat(typeof event.session === 'string' && /^[a-f0-9]{16}$/.test(event.session) && !s.sessions.includes(event.session), 'Fresh session required');
    s.sessions.push(event.session);
    invalidate(); s.session = event.session; s.lastEvidence = -1; s.communication = 'RECONCILING'; s.desired = 'SUSPENDED';
    return s;
  }
  if (event.type === 'request') {
    requireThat(COMMANDS.includes(event.kind), 'Invalid command');
    requireThat(/^[a-z0-9-]{1,24}$/.test(event.id) && !s.commands.some(c => c.id === event.id), 'Unique id required');
    const c = { id: event.id, kind: event.kind, revision: s.revision, session: s.session, status: 'QUEUED', reason: null,
      pump: event.pump ?? null, on: event.on ?? null, actor: event.actor ?? null };
    const refuse = reason => { c.status = 'REFUSED'; c.reason = reason; s.commands.push(c); return s; };
    if (event.kind !== 'schedule' && (event.role !== 'master' || event.authorized !== true || !event.actor)) return refuse('UNAUTHORIZED');
    if (event.kind === 'schedule') {
      requireThat(typeof event.occurrence === 'string' && event.occurrence.length > 0 && event.on === true && event.pump === 3, 'Automatic B3 occurrence required');
      if (s.occurrences.includes(event.occurrence)) return refuse('OCCURRENCE_SEEN');
      s.occurrences.push(event.occurrence);
    }
    if (event.kind === 'suspend') {
      requireThat(s.revision < 0xffffffff, 'Revision exhausted; no wrap');
      s.revision++; c.revision = s.revision; s.desired = 'SUSPENDED'; s.requestedMode = 'MANUAL';
      s.resume = 'NOT_REQUESTED';
      for (const old of s.commands) if (pending(old)) old.status = old.status === 'QUEUED' ? 'CANCELLED' : 'UNKNOWN';
      // A barreira não altera estado observado nem inventa OFF.
      s.commands.push(c); return s;
    }
    if (s.communication !== 'AVAILABLE' || s.confirmed === 'UNKNOWN' || !s.profile || event.profile !== s.profile) return refuse('NOT_RECONCILED');
    if (s.commands.some(old => pending(old) && ['suspend', 'resume'].includes(old.kind))) return refuse('POLICY_PENDING');
    if (event.kind === 'resume') {
      if (s.confirmed !== 'SUSPENDED' || s.pumps.some(Boolean) || event.conditionsValid !== true) return refuse('RESUME_CONDITIONS');
      requireThat(s.revision < 0xffffffff, 'Revision exhausted; no wrap');
      s.revision++; c.revision = s.revision; s.desired = 'ENABLED'; s.requestedMode = 'AUTO'; s.resume = 'REQUESTED';
    } else {
      requireThat(Number.isInteger(event.pump) && event.pump >= 1 && event.pump <= 3 && typeof event.on === 'boolean', 'Invalid output');
      if (event.kind === 'schedule') {
        if (s.desired !== 'ENABLED' || s.confirmed !== 'ENABLED' || s.confirmedMode !== 'AUTO') return refuse('AUTOMATION_SUSPENDED');
        if (s.pumps[event.pump - 1]) return refuse('ALREADY_RUNNING');
      } else if (s.confirmed !== 'SUSPENDED' || s.confirmedMode !== 'MANUAL') return refuse('MANUAL_NOT_CONFIRMED');
      if (event.on) {
        requireThat(Array.isArray(event.blockers) && event.blockers.every(b => typeof b === 'string'), 'Explicit guards required');
        if (event.blockers.length) return refuse(event.blockers[0]);
        if (event.conditionsValid !== true) return refuse('SENSOR_UNAVAILABLE');
        requireThat(Number.isInteger(event.durationMs) && event.durationMs > 0 && event.durationMs <= [120000,120000,60000][event.pump-1], 'Invalid duration');
      }
    }
    s.commands.push(c); return s;
  }
  if (event.type === 'send') {
    const c = s.commands.find(c => c.id === event.id);
    requireThat(c?.status === 'QUEUED' && s.session && c.session === s.session, 'Not sendable');
    requireThat(!s.commands.some(p => ['SENT','ACCEPTED_PENDING'].includes(p.status)), 'Channel occupied');
    const stop = s.commands.find(p => p.kind === 'suspend' && p.status === 'QUEUED');
    requireThat(!stop || stop.id === c.id, 'Stop has priority');
    c.status = 'SENT'; return s;
  }
  if (event.type === 'timeout') {
    const c = s.commands.find(c => c.id === event.id);
    requireThat(c && ['SENT','ACCEPTED_PENDING'].includes(c.status), 'Not awaiting evidence');
    c.status = 'UNKNOWN';
    if (c.kind === 'resume') s.resume = 'UNKNOWN';
    return s;
  }
  if (event.type === 'evidence') {
    const m = validateMessage(event.message);
    if (m.session !== s.session || m.revision !== s.revision || m.sequence <= s.lastEvidence) return s;
    s.lastEvidence = m.sequence; s.communication = 'AVAILABLE'; s.pumps = [...m.pumps]; s.confirmedMode = m.mode; s.profile = m.profile;
    // Estado observado não substitui o ACK causal; nunca libera AUTO por telemetria isolada.
    if (m.policy === 'SUSPENDED') s.confirmed = 'SUSPENDED';
    if (m.type === 'ack') {
      const c = s.commands.find(c => c.id === m.id);
      if (!c || !['SENT','ACCEPTED_PENDING'].includes(c.status) || c.session !== m.session || c.revision !== m.revision) return s;
      if (!m.ok) { c.status = 'REFUSED'; c.reason = m.reason; if(c.kind === 'resume') { s.resume = 'REFUSED'; s.desired = 'SUSPENDED'; } return s; }
      const matches = c.kind === 'suspend' ? m.policy === 'SUSPENDED' && m.mode === 'MANUAL' && m.pumps.every(p => !p)
        : c.kind === 'resume' ? m.policy === 'ENABLED' && m.mode === 'AUTO'
          : m.pumps[c.pump-1] === c.on;
      c.status = m.applied && matches ? 'CONFIRMED' : 'ACCEPTED_PENDING';
      if (c.kind === 'resume' && c.status === 'CONFIRMED') { s.confirmed = 'ENABLED'; s.resume = 'CONFIRMED'; }
    }
    return s;
  }
  throw new Error('Invalid transition');
}
module.exports = { VERSION, STATUS, initial, validateMessage, transition };
