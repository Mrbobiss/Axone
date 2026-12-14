// Exemple : node executer.cjs 30
const cell = require("./donnees/cellule.js");
const lab = require("./modele.js");
const sweep = cell.sweeps.find(s => s.id === Number(process.argv[2] ?? 30));
if (!sweep) {
  console.error("Choisir un essai parmi " + cell.sweeps.map(s => s.id).join(", "));
  process.exitCode = 1;
} else {
  const r = lab.run(sweep);
  console.log(JSON.stringify({ specimen: cell.id, essai: sweep.id, amplitude_pA: sweep.amplitude,
    modele: lab.version, parametres: lab.defaults, empreinte_NWB: cell.sha256,
    pics_mesures_ms: r.observed, pics_simules_ms: r.predicted, erreur_RMS_mV: r.rmse }, null, 2));
}
