// Écrit une ligne CSV par combinaison de paramètres et par essai demandé.
const fs = require("node:fs");
const cell = require("../donnees/cellule.js");
const lab = require("../modele.js");
const keys = Object.keys(lab.defaults);

function* combinations(grid, params = {}, depth = 0) {
  if (depth === keys.length) {
    yield params;
    return;
  }
  const key = keys[depth];
  for (const value of grid[key] ?? [lab.defaults[key]]) {
    yield* combinations(grid, { ...params, [key]: value }, depth + 1);
  }
}

function main(filename) {
  const config = filename ? JSON.parse(fs.readFileSync(filename, "utf8")) :
    { essais: [22,27,28,30], grille: { potassium: [36,30.6] } };
  if (!Array.isArray(config.essais) || !config.essais.length || !config.grille ||
      typeof config.grille !== "object" || Array.isArray(config.grille)) throw new Error("Format de série invalide.");
  for (const [key, values] of Object.entries(config.grille)) {
    if (!keys.includes(key) || !Array.isArray(values) || !values.length ||
        !values.every(v => lab.validParameter(key, v)))
      throw new Error("Grille invalide pour " + key);
  }
  const sweeps = config.essais.map(id => {
    const sweep = cell.sweeps.find(s => s.id === id);
    if (!sweep) throw new Error("Essai inconnu : " + id);
    return sweep;
  });
  console.log(["specimen","moteur","essai","pA",...keys,"pics_mesures","pics_simules","latence_simulee_ms","RMS_mV"].join(","));
  for (const params of combinations(config.grille)) {
    for (const sweep of sweeps) {
      const r = lab.run(sweep,params);
      console.log([cell.id,lab.version,sweep.id,sweep.amplitude,...keys.map(k => params[k]),
        r.observed.length,r.predicted.length,r.predicted[0] ?? "",r.rmse].join(","));
    }
  }
}
try { main(process.argv[2]); }
catch (error) { console.error(error.message); process.exitCode = 1; }
