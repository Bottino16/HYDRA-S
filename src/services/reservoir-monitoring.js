'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { ids, reservoirReference, emptyCalibration, validateCalibration, calibrationState, volumeAt, convertDistance } = require('../monitoring/reservoir-model');
class ReservoirMonitoring {
  constructor({ file, clock = Date.now } = {}) {
    this.file = file; this.clock = clock; this.healthy = true;
    this.config = { schema: 1, revision: 0, reservoirs: Object.fromEntries(ids.map(id => [id, emptyCalibration()])) };
    try { this.privatePath(); if (file && fs.existsSync(file)) { if (fs.statSync(file).size > 32768) throw new Error('Configuração excessiva'); this.config = this.validate(JSON.parse(fs.readFileSync(file, 'utf8'))); } } catch { this.healthy = false; }
  }
  privatePath() {
    if (!this.file) return;
    const root = path.resolve(__dirname, '../../public'), inside = p => { const rel = path.relative(root, p); return rel === '' || !rel.startsWith('..') && !path.isAbsolute(rel); };
    if (inside(path.resolve(this.file)) || fs.existsSync(path.dirname(this.file)) && inside(fs.realpathSync(path.dirname(this.file))) || fs.existsSync(this.file) && inside(fs.realpathSync(this.file))) throw new Error('Configuração não pode ficar na pasta pública.');
  }
  validate(data) {
    if (!data || data.schema !== 1 || !Number.isSafeInteger(data.revision) || data.revision < 0 || !data.reservoirs || Object.keys(data.reservoirs).sort().join(',') !== 'caixa,poco') throw Object.assign(new Error('Configuração dos reservatórios inválida.'), { status: 400 });
    return { schema: 1, revision: data.revision, reservoirs: Object.fromEntries(ids.map(id => [id, validateCalibration(data.reservoirs[id])])) };
  }
  get() { if (!this.healthy) throw Object.assign(new Error('Configuração de monitoramento indisponível; arquivo preservado para revisão.'), { status: 503 }); return structuredClone(this.config); }
  save(data) {
    this.get(); const next = this.validate(data);
    if (next.revision !== this.config.revision) throw Object.assign(new Error('Configuração mudou em outra sessão. Recarregue antes de salvar.'), { status: 409 });
    next.revision++;
    if (this.file) {
      fs.mkdirSync(path.dirname(this.file), { recursive: true }); this.privatePath(); const temp = this.file + '.' + crypto.randomBytes(6).toString('hex') + '.tmp';
      try { const fd = fs.openSync(temp, 'wx', 0o600); try { fs.writeFileSync(fd, JSON.stringify(next)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); } fs.renameSync(temp, this.file); }
      finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
    }
    this.config = next; return this.get();
  }
  snapshot(state) {
    const now = this.clock(), staleMs = state.dataStaleMs || 5000;
    const recent = state.connected === true && typeof state.receivedAt === 'number' && now >= state.receivedAt && now - state.receivedAt < staleMs;
    return { generatedAt: now, staleMs, operationalHardware:state.simulate===false, calibrationAvailable: this.healthy, river: { percent: 50, source: 'ILLUSTRATIVE_SIMULATION', valid: false, illustrative: true, label: 'SIMULADO · ilustração fixa, não comprova água disponível' }, reservoirs: Object.fromEntries(ids.map(id => {
      const c = this.config.reservoirs[id], raw = state[id], simulation = state.simulate === true;
      const valid = this.healthy && simulation && recent && typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && raw <= 100;
      if(!simulation){
        const distance=id==='caixa'?state.caixa_mm:state.poco_mm;
        const received=recent&&(state.firmwareManualCompativel===true||state.diagnosticReadOnly===true)&&Number.isInteger(distance)&&distance>=20&&distance<=4000;
        const reviewed=this.healthy&&state.hardwareCalibrationHash===crypto.createHash('sha256').update(JSON.stringify(this.get())).digest('hex');
        const rangeReviewed=reviewed&&c.fullMm>=20&&c.emptyMm<=4000&&c.minMm>=20&&c.maxMm<=4000;
        const level=received&&rangeReviewed?convertDistance(distance,'mm',c):{valid:false,percent:null,litres:null,reason:!received?'DISCONNECTED_OR_STALE':'INSTALLATION_OR_CALIBRATION_PENDING'};
        return [id,{...level,reservoirId:id,reference:reservoirReference(id),sensorId:c.sensorId,model:c.model,raw:received?distance:null,distanceMm:received?distance:null,source:received?'HARDWARE':'UNAVAILABLE',physical:received,connected:received,calibration:calibrationState(c),calibrationReviewed:reviewed,sampledAt:received?state.receivedAt:null,volumeLabel:'ESTIMATIVA de água armazenada — não é consumo'}];
      }
      return [id, { reservoirId: id, reference: reservoirReference(id), sensorId: c.sensorId, model: c.model, raw: null, distanceMm: null, unit: null, source: simulation ? 'SIMULATION' : 'UNAVAILABLE', connected: recent, calibration: this.healthy ? calibrationState(c) : 'INVALID', sampledAt: recent ? state.receivedAt : null, valid, percent: valid ? raw : null, litres: valid ? volumeAt(raw, c) : null, reason: !this.healthy ? 'CONFIG_UNAVAILABLE' : !recent ? 'DISCONNECTED_OR_STALE' : !simulation ? 'PHYSICAL_ADAPTER_PENDING' : valid ? 'OK' : 'NO_READING', volumeLabel: 'ESTIMATIVA de água armazenada — não é consumo' }];
    })) };
  }
}
module.exports = { ReservoirMonitoring };
