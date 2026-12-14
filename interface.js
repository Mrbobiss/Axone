"use strict";
const $ = id => document.getElementById(id);
const format = (n, digits = 1) => n.toLocaleString("fr-FR", { maximumFractionDigits: digits });
const signed = n => (n > 0 ? "+" : "") + format(n);
const definitions = [
  { key: "area", name: "Surface effective", unit: "µm²", min: 500, max: 4000, step: 10 },
  { key: "sodium", name: "Sodium · Na⁺", unit: "mS/cm²", min: 0, max: 200, step: 1 },
  { key: "potassium", name: "Potassium · K⁺", unit: "mS/cm²", min: 0, max: 70, step: 0.1 },
  { key: "leak", name: "Fuite membranaire", unit: "mS/cm²", min: 0.05, max: 0.8, step: 0.01 },
  { key: "capacitance", name: "Capacité spécifique", unit: "µF/cm²", min: 0.5, max: 2, step: 0.05, advanced: true },
  { key: "eNa", name: "Potentiel du sodium", unit: "mV", min: 35, max: 65, step: 1, advanced: true },
  { key: "eK", name: "Potentiel du potassium", unit: "mV", min: -95, max: -65, step: 1, advanced: true }
];
let sweep = Cellule.sweeps.find(s => s.id === 30);
let params = { ...Laboratoire.defaults };
let result, baseline, cursor = null, frame = 0;
let sequence = 0, lastSweepId, autoTimer, replayStart = null;
const initialRuns = new Map();
const zoomed = () => $("window").value === "start";

function redraw() {
  if (frame) return;
  frame = requestAnimationFrame(now => {
    frame = 0;
    const progress = replayStart === null ? 1 : Math.max(0, Math.min(1, (now - replayStart) / 950));
    Graphiques.draw(sweep, result, baseline, zoomed(), cursor, progress);
    let readout = "";
    if (cursor !== null) {
      const k = Math.max(0, Math.min(result.trace.length - 1, Math.round(cursor*sweep.rate/1000+sweep.on)));
      readout = format(cursor) + " ms · " + format(sweep.voltage[k]) + " / " + format(result.trace[k]) + " mV";
    }
    $("position").textContent = readout;
    if (progress < 1) redraw();
    else replayStart = null;
  });
}

function setInputs(values) {
  for (const {key} of definitions) {
    $(key).value = values[key];
    $(key+"-value").value = values[key];
  }
}

function inputValues() {
  return Object.fromEntries(definitions.map(({key}) => [key, $(key+"-value").valueAsNumber]));
}

function updateDraft() {
  clearTimeout(autoTimer);
  const invalid = definitions.find(({key}) => !$(key+"-value").validity.valid);
  const dirty = definitions.some(({key}) => $(key+"-value").valueAsNumber !== params[key]);
  $("apply").disabled = Boolean(invalid);
  $("potassium-test").disabled = Boolean(invalid);
  $("potassium-up").disabled = Boolean(invalid);
  $("export").disabled = Boolean(invalid) || dirty;
  $("series").disabled = Boolean(invalid) || dirty;
  if (invalid) {
    $("status").textContent = invalid.name + " : saisissez une valeur de " + format(invalid.min,2) +
      " à " + format(invalid.max,2) + " (pas de " + format(invalid.step,2) + ").";
    return;
  }
  if (!dirty) {
    $("status").textContent = "Les courbes correspondent aux réglages affichés.";
    return;
  }
  if ($("auto-run").checked) {
    $("status").textContent = "Nouveaux réglages en attente de calcul…";
    autoTimer = setTimeout(() => run("Courbes actualisées.", false), 220);
  } else {
    $("status").textContent = "Réglages en attente. Cliquez sur Relancer la simulation.";
  }
}

function interpreter(r) {
  const ecart = r.predicted.length - r.observed.length;
  const prefixe = ecart === 0
    ? "La cellule et le modèle émettent le même nombre de pics pendant le palier."
    : "Le modèle émet " + Math.abs(ecart) + " pic" + (Math.abs(ecart) > 1 ? "s" : "") +
      (ecart > 0 ? " de plus" : " de moins") + " que la cellule pendant le palier.";
  if (!r.observed.length || !r.predicted.length) return prefixe;
  const avance = r.observed[0] - r.predicted[0];
  if (Math.abs(avance) < 0.01) return prefixe + " Les deux premiers passages à 0 mV coïncident à 0,01 ms près.";
  return prefixe + " Son premier passage à 0 mV arrive " + format(Math.abs(avance),2) +
    " ms " + (avance > 0 ? "plus tôt." : "plus tard.");
}

function creuxMedian(trace, pics, essai) {
  const minima = [];
  for (let i = 0; i < pics.length; i++) {
    const debut = essai.on + Math.ceil(pics[i] * essai.rate / 1000);
    const finMs = Math.min(pics[i] + 10, pics[i + 1] ?? Infinity);
    const fin = Math.min(essai.off, essai.on + Math.ceil(finMs * essai.rate / 1000));
    if (debut >= fin) continue;
    let minimum = Infinity;
    for (let k = debut; k < fin; k++) minimum = Math.min(minimum,trace[k]);
    minima.push(minimum);
  }
  if (!minima.length) return "—";
  minima.sort((a,b) => a-b);
  const milieu = Math.floor(minima.length/2);
  const mediane = minima.length % 2 ? minima[milieu] : (minima[milieu-1]+minima[milieu])/2;
  return format(mediane,2);
}

function run(message = "", animate = true) {
  clearTimeout(autoTimer);
  const nextParams = inputValues();
  const previous = lastSweepId === sweep.id ? result : null;
  const sameSettings = previous && definitions.every(({key}) => params[key] === nextParams[key]);
  result = Laboratoire.run(sweep, nextParams);
  params = nextParams;
  const changed = definitions.some(({key}) => params[key] !== Laboratoire.defaults[key]);
  if (!changed) initialRuns.set(sweep.id, result);
  else if (!initialRuns.has(sweep.id)) initialRuns.set(sweep.id, Laboratoire.run(sweep));
  baseline = changed ? initialRuns.get(sweep.id) : null;
  lastSweepId = sweep.id;
  $("run-number").textContent = "Simulation n° " + (++sequence);
  const count = result.predicted.length;
  if (!previous) $("run-outcome").textContent = count + " pics simulés";
  else if (sameSettings) $("run-outcome").textContent = count + " pics · mêmes réglages, même réponse";
  else $("run-outcome").textContent = previous.predicted.length + " → " + count + " pics simulés";
  replayStart = animate && !matchMedia("(prefers-reduced-motion: reduce)").matches ? performance.now() : null;
  $("status").textContent = message;
  $("apply").disabled = false;
  $("potassium-test").disabled = false;
  $("potassium-up").disabled = false;
  $("export").disabled = false;
  $("series").disabled = false;
  $("sweep-label").textContent = "ESSAI " + sweep.id + "  /  " + signed(sweep.amplitude) + " pA";
  $("footer-rate").textContent = "Acquisition " + format(sweep.rawRate/1000) + " kHz · Extrait " + format(sweep.rate/1000) + " kHz";
  const first = times => times.length ? format(times[0],2) : "—";
  $("measured-count").textContent = result.observed.length;
  $("model-count").textContent = result.predicted.length;
  $("measured-lat").textContent = first(result.observed);
  $("model-lat").textContent = first(result.predicted);
  $("measured-trough").textContent = creuxMedian(sweep.voltage,result.observed,sweep);
  $("model-trough").textContent = creuxMedian(result.trace,result.predicted,sweep);
  $("base-key").hidden = !baseline;
  document.querySelectorAll(".baseline").forEach(el => { el.hidden = !baseline; });
  if (baseline) {
    $("base-count").textContent = baseline.predicted.length;
    $("base-lat").textContent = first(baseline.predicted);
    $("base-trough").textContent = creuxMedian(baseline.trace,baseline.predicted,sweep);
  }
  $("error-stat").textContent = "Écart RMS entre cellule et modèle · " + format(result.rmse,2) + " mV";
  $("interpretation").textContent = interpreter(result);
  for (const btn of $("sweeps").children) btn.setAttribute("aria-pressed", Number(btn.dataset.id) === sweep.id);
  cursor = null;
  redraw();
}

for (const s of Cellule.sweeps) {
  const btn = document.createElement("button");
  btn.className = "sweep"; btn.dataset.id = s.id;
  btn.innerHTML = '<span class="id">Essai ' + s.id + '</span>' +
    (s.id === 35 ? '<span class="reserve">Test</span>' : '') + '<span class="amp">' + signed(s.amplitude) + ' pA</span>';
  btn.addEventListener("click", () => {
    const invalid = definitions.find(({key}) => !$(key+"-value").validity.valid);
    if (invalid) {
      if (invalid.advanced) document.querySelector(".advanced-settings").open = true;
      $(invalid.key+"-value").reportValidity();
      return;
    }
    sweep = s; run();
  });
  $("sweeps").append(btn);
}
for (const {key,name,unit,min,max,step,advanced} of definitions) {
  const field = document.createElement("div");
  field.className = "param";
  const bounds = ' min="' + min + '" max="' + max + '" step="' + step + '"';
  field.innerHTML = '<div class="param-heading"><label for="'+key+'">'+name+'<small>'+unit+'</small></label>' +
    '<input type="number" required id="'+key+'-value" aria-label="'+name+' en '+unit+'"'+bounds+'></div>' +
    '<input type="range" id="'+key+'"'+bounds+'>';
  $(advanced ? "advanced-controls" : "controls").append(field);
  $(key).addEventListener("input", () => {
    $(key+"-value").value = $(key).value;
    updateDraft();
  });
  $(key+"-value").addEventListener("input", event => {
    if (event.target.validity.valid) $(key).value = event.target.value;
    updateDraft();
  });
}
$("apply").addEventListener("click", () => run("Calcul terminé · essai " + sweep.id + "."));
$("auto-run").addEventListener("change", updateDraft);
$("reset").addEventListener("click", () => { setInputs(Laboratoire.defaults); run("Paramètres initiaux rétablis."); });
$("default-experiment").addEventListener("click", () => {
  sweep = Cellule.sweeps.find(s => s.id === 30);
  setInputs(Laboratoire.defaults);
  $("auto-run").checked = true;
  $("window").value = "all";
  run("Conditions de base rétablies · +110 pA pendant une seconde.");
});
function adjustPotassium(factor) {
  const slider = $("potassium");
  const before = slider.valueAsNumber;
  slider.value = Math.round(before * factor * 10) / 10;
  $("potassium-value").value = slider.value;
  run("K⁺ : " + format(before) + " → " + format(slider.valueAsNumber) + " mS/cm².");
}
$("potassium-test").addEventListener("click", () => adjustPotassium(0.85));
$("potassium-up").addEventListener("click", () => adjustPotassium(1.15));
$("window").addEventListener("change", () => { cursor = null; redraw(); });
$("voltage").addEventListener("pointermove", e => { cursor = Graphiques.timeAtPointer(e,zoomed()); redraw(); });
$("voltage").addEventListener("pointerleave", () => { cursor = null; redraw(); });

function exportRun() {
  const record = {
    logiciel: "Axone", moteur: Laboratoire.version, cellule: Cellule.id, sha256_NWB: Cellule.sha256,
    essai: sweep.id, amplitude_pA: sweep.amplitude, parametres: params, pas_export_ms: 1000/sweep.rate,
    debut_palier_indice: sweep.on, fin_palier_indice_exclu: sweep.off, courant_pA_par_indice: sweep.current,
    potentiels_mesures_ms: result.observed, potentiels_simules_ms: result.predicted,
    annotations_allen_nombre: sweep.publishedSpikes, erreur_RMS_mV: result.rmse,
    tension_mesuree_mV: sweep.voltage, tension_simulee_mV: Array.from(result.trace),
  };
  const blob = new Blob([JSON.stringify(record)], {type:"application/json"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = "Axone-"+Cellule.id+"-essai-"+sweep.id+".json"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
$("export").addEventListener("click", exportRun);
$("import").addEventListener("change", async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const saved = JSON.parse(await file.text());
    const selected = Cellule.sweeps.find(s => s.id === saved.essai);
    const legacy = saved.moteur === "HH-1.0";
    if (saved.cellule !== Cellule.id || saved.sha256_NWB !== Cellule.sha256 ||
        (!legacy && saved.moteur !== Laboratoire.version) || !selected) throw new Error("Source ou moteur incompatible.");
    const imported = {};
    for (const {key,min,max,step,advanced} of definitions) {
      const value = legacy && advanced ? Laboratoire.defaults[key] : saved.parametres?.[key];
      const steps = (value-min)/step;
      if (!Number.isFinite(value) || value < min || value > max || Math.abs(steps-Math.round(steps)) > 1e-6)
        throw new Error("Paramètre invalide.");
      imported[key] = value;
    }
    sweep = selected; setInputs(imported); run("Expérience rejouée depuis le fichier.");
    $("details").close();
  } catch (error) {
    $("import-status").textContent = "Impossible de relire ce fichier. " + error.message;
  } finally { e.target.value = ""; }
});

function renderSeries() {
  const rows = [];
  for (const s of Cellule.sweeps) {
    if (s.id === 35 && !$("with-test").checked) continue;
    if (!initialRuns.has(s.id)) initialRuns.set(s.id, Laboratoire.run(s));
    const initial = initialRuns.get(s.id);
    const current = baseline ? Laboratoire.run(s,params) : initial;
    const row = document.createElement("tr");
    for (const v of [s.id,signed(s.amplitude)+" pA",initial.observed.length,initial.predicted.length,current.predicted.length]) {
      const td = document.createElement("td");
      td.textContent = v;
      row.append(td);
    }
    rows.push(row);
  }
  $("series-rows").replaceChildren(...rows);
}
function openDetails(view) {
  const titles = { anatomy: "Anatomie de la cellule", method: "Protocole expérimental", series: "Réponse selon le courant" };
  for (const key of Object.keys(titles)) $(key+"-content").hidden = key !== view;
  $("dialog-title").textContent = titles[view];
  $("import-status").textContent = "";
  $("details").showModal();
  if (view === "anatomy") Graphiques.anatomy($("morphology"),Number($("rotation").value));
  if (view === "series") { $("with-test").checked = false; renderSeries(); }
}
$("specimen").addEventListener("click", () => openDetails("anatomy"));
$("protocol").addEventListener("click", () => openDetails("method"));
$("series").addEventListener("click", () => openDetails("series"));
$("with-test").addEventListener("change", renderSeries);
document.querySelector(".close").addEventListener("click", () => $("details").close());
$("rotation").addEventListener("input", () => {
  $("angle").textContent = $("rotation").value + "°";
  Graphiques.anatomy($("morphology"),Number($("rotation").value));
});
window.addEventListener("resize", () => {
  Graphiques.anatomy($("thumbnail")); redraw();
  if ($("details").open && !$("anatomy-content").hidden) Graphiques.anatomy($("morphology"),Number($("rotation").value));
});
const embedded = window.parent !== window && new URLSearchParams(location.search).has("atelier");
if (embedded) {
  document.body.classList.add("embedded");
  const config = window.parent.configurationAxone?.() || {};
  sweep = Cellule.sweeps.find(s => s.id === config.protocol?.sweep) || sweep;
  for (const {key,min,max} of definitions) {
    const value = config.params?.[key];
    if (Number.isFinite(value) && value>=min && value<=max) params[key]=value;
  }
  $("window").value = config.instruments?.window === "start" ? "start" : "all";
}
window.axoneAtelier = {snapshot() {
  if ($("export").disabled) throw Error("Appliquez les réglages avant d’enregistrer.");
  return {schema:1,model:"hh",params:{...params},protocol:{sweep:sweep.id},
    instruments:{window:$("window").value}, solver:{engine:Laboratoire.version,sha256:Cellule.sha256,initialMv:-65},
    result:{complete:true,engine:Laboratoire.version,dt:1000/sweep.rate,t0:-1000*sweep.on/sweep.rate,
      series:[{label:"Cellule Allen · soma",kind:"mesure",site:0,mv:Array.from(sweep.voltage)},
        {label:"Modèle HH · membrane",kind:"simulation",site:0,mv:Array.from(result.trace)}]}};
}};
Graphiques.logo($("logo")); Graphiques.anatomy($("thumbnail")); setInputs(params); run("", false);
