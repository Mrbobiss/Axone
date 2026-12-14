// Contrôle des unités, du comptage expérimental et de l'intégration numérique.
const assert = require("node:assert/strict");
const cell = require("../donnees/cellule.js");
const lab = require("../modele.js");
const ref = require("../donnees/controle-brian2.json");
assert.equal(ref.sha256, cell.sha256);
// Le contrôle archivé utilise les potentiels d'inversion et la capacité HH classiques.
assert.deepEqual({ ...ref.params, capacitance: 1, eNa: 50, eK: -77 }, lab.defaults);
assert.equal(ref.model, "HH-1.0");
for (const sweep of cell.sweeps) {
  const row = ref.rows.find(r => r.id === sweep.id);
  const r = lab.run(sweep);
  assert.ok(r.trace.every(Number.isFinite));
  assert.equal((sweep.off-sweep.on)/sweep.rate, 1);
  assert.equal(r.observed.length, sweep.publishedSpikes);
  assert.equal(r.predicted.length, row.count);
  if (row.count) assert.ok(Math.abs(r.predicted[0]-row.firstMs) < 0.01);
  const withoutSodium = lab.run(sweep, { ...lab.defaults, sodium: 0 });
  assert.equal(withoutSodium.predicted.length, 0);
}
const sweep30 = cell.sweeps.find(s => s.id === 30);
const original = lab.run(sweep30);
assert.deepEqual(lab.run(sweep30, ref.params).trace, original.trace);
assert.equal(original.predicted.length, 58);
assert.equal(lab.run(sweep30, { potassium: 30.6 }).predicted.length, 67);
for (const params of [{ capacitance: 1.5 }, { eNa: 40 }, { eK: -85 }]) {
  const adjusted = lab.run(sweep30, params);
  assert.ok(adjusted.trace.every(Number.isFinite));
  assert.notDeepEqual(adjusted.trace, original.trace);
  assert.deepEqual(adjusted.observed, original.observed);
}
console.log("Contrôles réussis sur les cinq essais Allen et les cinq références Brian2.");
