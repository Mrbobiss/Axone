"use strict";

// Hodgkin–Huxley classique. Unités internes : mV, ms, µA/cm², mS/cm² et µF/cm².
const Laboratoire = (() => {
  const defaults = Object.freeze({
    area: 1600, sodium: 120, potassium: 36, leak: 0.3,
    capacitance: 1, eNa: 50, eK: -77
  });
  const version = "HH-1.1";

  function validParameter(key, value) {
    if (!Number.isFinite(value)) return false;
    if (key === "eNa" || key === "eK") return true;
    if (key === "sodium" || key === "potassium") return value >= 0;
    return Object.hasOwn(defaults, key) && value > 0;
  }

  function voltageRatio(x) {
    return Math.abs(x) < 1e-8 ? 1 + x / 2 : x / -Math.expm1(-x);
  }

  function rates(v) {
    return [
      voltageRatio((v + 40) / 10), 4 * Math.exp(-(v + 65) / 18),
      0.07 * Math.exp(-(v + 65) / 20), 1 / (1 + Math.exp(-(v + 35) / 10)),
      0.1 * voltageRatio((v + 55) / 10), 0.125 * Math.exp(-(v + 65) / 80)
    ];
  }

  function relax(gate, alpha, beta, dt) {
    const total = alpha + beta;
    return gate + (alpha / total - gate) * -Math.expm1(-dt * total);
  }

  function simulate(sweep, p) {
    for (const key of Object.keys(defaults)) {
      if (!validParameter(key, p[key])) throw new Error("Paramètre invalide : " + key);
    }
    const step = 1000 / sweep.rate;
    const substeps = Math.ceil(step / 0.025);
    const dt = step / substeps;
    const trace = new Float64Array(sweep.voltage.length);
    let v = -65;
    const [am, bm, ah, bh, an, bn] = rates(v);
    let m = am / (am + bm), h = ah / (ah + bh), n = an / (an + bn);
    let segment = 0;
    for (let k = 0; k < trace.length; k++) {
      trace[k] = v;
      if (segment + 1 < sweep.current.length && k === sweep.current[segment + 1][0]) segment++;
      const currentDensity = 100 * sweep.current[segment][1] / p.area;
      for (let j = 0; j < substeps; j++) {
        const [am, bm, ah, bh, an, bn] = rates(v);
        m = relax(m, am, bm, dt);
        h = relax(h, ah, bh, dt);
        n = relax(n, an, bn, dt);
        const gNa = p.sodium * m ** 3 * h;
        const gK = p.potassium * n ** 4;
        const total = gNa + gK + p.leak;
        const equilibrium = (currentDensity + p.eNa * gNa + p.eK * gK - 54.387 * p.leak) / total;
        v += (equilibrium - v) * -Math.expm1(-dt * total / p.capacitance);
      }
    }
    return trace;
  }

  function spikes(sweep, trace) {
    const times = [];
    for (let k = Math.max(1, sweep.on); k < sweep.off; k++) {
      const prev = trace[k - 1], next = trace[k];
      if (prev < 0 && next >= 0) {
        const time = (k - 1 - sweep.on - prev / (next - prev)) * 1000 / sweep.rate;
        if (time >= 0 && (!times.length || time - times[times.length - 1] >= 2)) times.push(time);
      }
    }
    return times;
  }

  function run(sweep, params = defaults) {
    const trace = simulate(sweep, { ...defaults, ...params });
    const observed = spikes(sweep, sweep.voltage);
    const predicted = spikes(sweep, trace);
    let error = 0;
    for (let k = sweep.on; k < sweep.off; k++) error += (trace[k] - sweep.voltage[k]) ** 2;
    return { trace, observed, predicted, rmse: Math.sqrt(error / (sweep.off - sweep.on)) };
  }
  return { defaults, version, validParameter, run };
})();
if (typeof module !== "undefined") module.exports = Laboratoire;
