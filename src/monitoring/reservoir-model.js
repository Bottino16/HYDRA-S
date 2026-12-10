'use strict';
// Monitoramento complementar. Nenhum resultado deste módulo autoriza saídas.
const ids = ['poco', 'caixa'];
const references = require('./reservoir-references.json');
// Referências escolhidas pelo usuário, separadas da calibração física persistida.
function reservoirReference(id) { return ids.includes(id) ? structuredClone(references[id]) : null; }
const number = x => typeof x === 'number' && Number.isFinite(x);
const positive = x => number(x) && x > 0 && x <= 1e9;
const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
function emptyCalibration() { return { sensorId: null, model: null, emptyMm: null, fullMm: null, minMm: null, maxMm: null, orientation: null, capacityL: null, usefulHeightMm: null, geometry: 'none', points: [] }; }
function validateCalibration(input) {
  const defaults = emptyCalibration();
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !Object.hasOwn(defaults, k))) fail('Campos de calibração inválidos.');
  const c = { ...defaults, ...input };
  for (const k of ['sensorId', 'model']) if (c[k] !== null && (typeof c[k] !== 'string' || !c[k].trim() || c[k].length > 80)) fail('Identificador/modelo inválido.');
  for (const k of ['emptyMm', 'fullMm', 'minMm', 'maxMm']) if (c[k] !== null && (!number(c[k]) || c[k] < 0 || c[k] > 1e9)) fail('Distância inválida; use medida não negativa ou deixe vazia.');
  for (const k of ['capacityL', 'usefulHeightMm']) if (c[k] !== null && !positive(c[k])) fail('Use capacidade/altura positivas ou deixe o campo vazio.');
  if (![null, 'above_down'].includes(c.orientation) || !['none', 'constant', 'points'].includes(c.geometry)) fail('Orientação/geometria não suportada.');
  if (c.emptyMm !== null && c.fullMm !== null && c.emptyMm <= c.fullMm) fail('Na orientação superior, vazio deve estar mais distante que cheio.');
  if (c.minMm !== null && c.maxMm !== null && c.minMm >= c.maxMm) fail('Faixa de distância inválida.');
  if (c.minMm !== null && c.fullMm !== null && c.fullMm < c.minMm || c.maxMm !== null && c.emptyMm !== null && c.emptyMm > c.maxMm) fail('Calibração fora da faixa do sensor.');
  if (c.usefulHeightMm !== null && c.emptyMm !== null && c.fullMm !== null && Math.abs(c.usefulHeightMm - (c.emptyMm - c.fullMm)) > 0.001) fail('Altura útil deve corresponder ao intervalo vertical calibrado.');
  if (!Array.isArray(c.points) || c.points.length > 32) fail('Pontos de volume inválidos.');
  c.points = Array.from(c.points).map(p => {
    if (!p || Object.keys(p).length !== 2 || !number(p.heightMm) || !number(p.litres) || p.heightMm < 0 || p.litres < 0) fail('Cada ponto requer heightMm e litres não negativos.');
    return { heightMm: p.heightMm, litres: p.litres };
  });
  if (c.points.length) {
    if (c.geometry !== 'points' || !positive(c.capacityL) || !positive(c.usefulHeightMm) || c.points.length < 2) fail('Pontos exigem capacidade e altura útil calibradas.');
    if (c.points[0].heightMm !== 0 || c.points[0].litres !== 0 || c.points.at(-1).heightMm !== c.usefulHeightMm || c.points.at(-1).litres !== c.capacityL) fail('Pontos devem cobrir de vazio a cheio com a capacidade útil.');
    for (let i = 1; i < c.points.length; i++) if (c.points[i].heightMm <= c.points[i - 1].heightMm || c.points[i].litres <= c.points[i - 1].litres) fail('Pontos precisam ser estritamente crescentes.');
  }
  return c;
}
function calibrationState(c) {
  try { c = validateCalibration(c); } catch { return 'INVALID'; }
  return c.sensorId && c.model && c.orientation === 'above_down' && positive(c.emptyMm) && number(c.fullMm) && number(c.minMm) && positive(c.maxMm) ? 'READY' : 'MISSING';
}
function volumeAt(percent, config) {
  const c = validateCalibration(config);
  if (!number(percent) || percent < 0 || percent > 100 || !positive(c.capacityL) || !positive(c.usefulHeightMm)) return null;
  if (c.geometry === 'constant') return percent / 100 * c.capacityL;
  if (c.geometry !== 'points' || c.points.length < 2) return null;
  const height = percent / 100 * c.usefulHeightMm;
  for (let i = 1; i < c.points.length; i++) if (height <= c.points[i].heightMm) {
    const a = c.points[i - 1], b = c.points[i]; return a.litres + (height - a.heightMm) / (b.heightMm - a.heightMm) * (b.litres - a.litres);
  }
  return null;
}
function convertDistance(distance, unit, config) {
  const result = { percent: null, litres: null, distanceMm: null, valid: false, reason: 'CALIBRATION_REQUIRED' };
  let c; try { c = validateCalibration(config); } catch { return { ...result, reason: 'INVALID_CALIBRATION' }; }
  if (!number(distance) || distance < 0 || !['mm', 'cm', 'm'].includes(unit)) return { ...result, reason: 'INVALID_DISTANCE' };
  const mm = distance * { mm: 1, cm: 10, m: 1000 }[unit];
  result.distanceMm = mm;
  if (calibrationState(c) !== 'READY') return result;
  if (mm < c.minMm || mm > c.maxMm || mm < c.fullMm || mm > c.emptyMm) return { ...result, reason: 'OUT_OF_RANGE' };
  const percent = (c.emptyMm - mm) / (c.emptyMm - c.fullMm) * 100;
  return { percent, litres: volumeAt(percent, c), distanceMm: mm, valid: true, reason: 'OK' };
}
class IsolatedDistanceMonitor {
  #config; #source; #clock; #stale; #session = null; #samples = new Map(); #lastNow = null; #sessions = new Set();
  constructor({ config, source = 'SIMULATION', clock = Date.now, staleMs = 5000 }) {
    if (!['SIMULATION', 'HARDWARE'].includes(source) || !number(staleMs) || staleMs <= 0) fail('Canal de monitoramento inválido.');
    this.#config = Object.fromEntries(ids.map(id => [id, validateCalibration(config[id])])); this.#source = source; this.#clock = clock; this.#stale = staleMs;
  }
  connect(session) { if (typeof session !== 'string' || !session || session.length > 64 || this.#sessions.has(session)) fail('Sessão nova obrigatória.'); this.#sessions.add(session); this.#session = session; this.#samples.clear(); }
  disconnect() { this.#session = null; this.#samples.clear(); }
  ingest(m) {
    if (!m || !ids.includes(m.reservoirId) || !this.#session || m.session !== this.#session) return false;
    if (m.source !== this.#source) { const old = this.#samples.get(m.reservoirId); if (old) this.#samples.set(m.reservoirId, { ...old, valid: false, percent: null, litres: null, reason: 'SOURCE_MISMATCH' }); return false; }
    const c = this.#config[m.reservoirId], now = this.#clock();
    if (!number(now) || this.#lastNow !== null && now < this.#lastNow) { this.disconnect(); return false; } this.#lastNow = now;
    const previous = this.#samples.get(m.reservoirId);
    if (!Number.isSafeInteger(m.sequence) || m.sequence < 0 || previous && m.sequence <= previous.sequence) return false;
    if (m.sensorId !== c.sensorId || m.model !== c.model) return false;
    const fresh = number(m.sampledAt) && m.sampledAt <= now && now - m.sampledAt < this.#stale;
    const converted = fresh && number(m.raw) && m.valid === true && m.status === 'OK' ? convertDistance(m.distance, m.unit, c) : { percent: null, litres: null, valid: false, reason: fresh ? 'SENSOR_INVALID_OR_UNSTABLE' : 'STALE' };
    this.#samples.set(m.reservoirId, { reservoirId: m.reservoirId, sensorId: c.sensorId, model: c.model, source: this.#source, raw: number(m.raw) ? m.raw : null, unit: ['mm', 'cm', 'm'].includes(m.unit) ? m.unit : null, sampledAt: fresh ? m.sampledAt : null, sequence: m.sequence, ...converted });
    return true;
  }
  snapshot(id) {
    const m = this.#samples.get(id), now = this.#clock();
    if (!number(now) || this.#lastNow !== null && now < this.#lastNow) this.disconnect();
    else this.#lastNow = now;
    const available = this.#session && m?.valid && m.sampledAt !== null && now - m.sampledAt < this.#stale;
    return { reservoirId: id, sensorId: this.#config[id]?.sensorId ?? null, model: this.#config[id]?.model ?? null, calibration: calibrationState(this.#config[id]), source: this.#source, connected: !!this.#session, ...m, valid: !!available, percent: available ? m.percent : null, litres: available ? m.litres : null, reason: !this.#session ? 'DISCONNECTED' : !m ? 'NO_READING' : available ? 'OK' : m.valid ? 'STALE' : m.reason };
  }
}
module.exports = { ids, reservoirReference, emptyCalibration, validateCalibration, calibrationState, convertDistance, volumeAt, IsolatedDistanceMonitor };
