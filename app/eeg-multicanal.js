import {selectionPointeur} from "./eeg-passage.js";

// Les blocs contiennent toutes les voies, entrelacées par échantillon natif.
export function lecteurBlocs(m, span) {
  const cache = new Map(), controller = new AbortController();
  function lire(debut) {
    if (cache.has(debut)) return cache.get(debut);
    const promesse = fetch("/api/eeg/source/" + m.id + "/bloc?debut=" + debut, {signal: controller.signal})
      .then(async reponse => {
        if (!reponse.ok) throw Error("Lecture des tensions EEG impossible.");
        const data = new Float32Array(await reponse.arrayBuffer());
        if (data.length !== Math.min(span, m.n - debut) * m.canaux.length)
          throw Error("Le bloc EEG reçu est incomplet.");
        return data;
      });
    cache.set(debut, promesse);
    promesse.catch(() => { if (cache.get(debut) === promesse) cache.delete(debut); });
    if (cache.size > 12) cache.delete(cache.keys().next().value);
    return promesse;
  }
  async function fenetre(debut, fin) {
    const starts = [];
    for (let t = Math.floor(debut / span) * span; t < fin; t += span) starts.push(t);
    const blocs = await Promise.all(starts.map(lire));
    const n = m.canaux.length, data = new Float32Array((fin - debut) * n);
    starts.forEach((start, i) => {
      const lo = Math.max(start, debut), hi = Math.min(start + span, fin);
      data.set(blocs[i].subarray((lo - start) * n, (hi - start) * n), (lo - debut) * n);
    });
    return data;
  }
  return {lire, fenetre, fermer() { controller.abort(); cache.clear(); }};
}

const $ = id => document.getElementById(id);
const fmt = (n, d = 3) => n.toLocaleString("fr-FR", {maximumFractionDigits: d});
const borne = (n, min, max) => Math.max(min, Math.min(n, max));

export function multicanal(m, lecteur, commandes) {
  const axe = $("multi-axis"), traces = $("multi-traces"), plot = $("multi-plot");
  const tous = m.canaux.map((nom, i) => i), noms = {...m.autres, ...m.classes};
  const droite = 13, hauteurAxe = 46;
  let gauche = 72, ajuster = false;
  let actif = false, selection = [], voies = tous, sample = 0, debut = -1;
  let longueur = 0, data = null, generation = 0, largeur = 0, hauteurLigne = 0;
  let evenements = [];
  const surbrillance = document.createElement("i");
  surbrillance.className = "multi-selection";
  surbrillance.setAttribute("aria-hidden", "true");
  traces.after(surbrillance);
  function montrerPassage() {
    const b = commandes.bornes();
    surbrillance.hidden = !b || !data || b[1] <= debut || b[0] >= debut + longueur;
    if (surbrillance.hidden) return;
    const left = x(Math.max(b[0], debut)), right = x(Math.min(b[1], debut + longueur - 1));
    surbrillance.style.left = left + "px";
    surbrillance.style.width = Math.max(1, right-left) + "px";
  }
  function duree() { return Math.min(m.n, Math.max(1, Math.round(+$("multi-duration").value * m.fs))); }
  function x(t) { return gauche + (t - debut) * (largeur - gauche - droite) / Math.max(1, longueur - 1); }
  function statut(message) { $("multi-state").textContent = message; $("multi-state").hidden = !message; }
  function calerCanvas(canvas, hauteur) {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(largeur * ratio);
    canvas.height = Math.round(hauteur * ratio);
    canvas.style.height = hauteur + "px";
    const ctx = canvas.getContext("2d");
    ctx.scale(canvas.width / largeur, canvas.height / hauteur);
    ctx.fillStyle = "#fbfcf6"; ctx.fillRect(0, 0, largeur, hauteur);
    ctx.font = "12px sans-serif";
    return ctx;
  }
  function trait(ctx, x1, y1, x2, y2, couleur) {
    ctx.strokeStyle = couleur;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  function curseur() {
    // Translation seule pendant la lecture. Les signaux natifs restent en mémoire.
    $("multi-cursor").style.left = x(sample) + "px";
    $("multi-time").textContent = fmt(sample / m.fs, 4) + " s · éch. " + (sample + m.premier);
    $("multi-prev").disabled = debut <= 0;
    $("multi-next").disabled = debut + longueur >= m.n;
  }
  function dessiner() {
    if (!actif || !data || !voies.length || plot.hidden) return;
    largeur = Math.floor(plot.getBoundingClientRect().width);
    if (largeur <= gauche + droite) return;
    hauteurLigne = voies.length > 32 ? 16 : voies.length > 12 ? 24 : 44;
    if (ajuster) hauteurLigne = Math.min(hauteurLigne, Math.max(3, (window.innerHeight - hauteurAxe - 16) / voies.length));
    const etiquettesAlternees = hauteurLigne < 12;
    gauche = etiquettesAlternees ? 95 : 72;
    const hauteur = voies.length * hauteurLigne, amplitude = +$("multi-gain").value;
    const a = calerCanvas(axe, hauteurAxe), g = calerCanvas(traces, hauteur);
    if (etiquettesAlternees) g.font = "10px sans-serif";
    // Chaque milieu de ligne est une origine locale. Les origines sont séparées à l'écran.
    for (let j = 0; j < voies.length; j++) {
      if (j % 2 === 0) { g.fillStyle = "#f1f5ed"; g.fillRect(0, j * hauteurLigne, largeur, hauteurLigne); }
    }
    const divisions = Math.max(2, Math.min(8, Math.floor((largeur - gauche - droite) / 95)));
    for (let k = 0; k <= divisions; k++) {
      const t = debut + Math.round((longueur - 1) * k / divisions), px = x(t);
      a.textAlign = k === divisions ? "right" : k === 0 ? "left" : "center";
      a.fillStyle = "#344d41"; a.fillText(fmt(t / m.fs) + " s", px, 13);
      trait(g, px, 0, px, hauteur, "#d5dfd1");
    }
    a.textAlign = "left"; a.font = "11px sans-serif";
    let finEtiquette = -1;
    for (const e of evenements) {
      const px = x(e.sample), sensoriel = m.stimuli.includes(e.code);
      const couleur = sensoriel ? "#a5642f" : "#747d82";
      trait(g, px, 0, px, hauteur, sensoriel ? "#c39765" : "#adb4b5");
      trait(a, px, 29, px, hauteurAxe, couleur);
      const label = noms[e.code] || "Code " + e.code, w = a.measureText(label).width;
      const pos = Math.min(px + 2, largeur - w - 2);
      if (pos > finEtiquette) { a.fillStyle = couleur; a.fillText(label, pos, 27); finEtiquette = pos + w + 4; }
    }
    for (const [j, canal] of voies.entries()) {
      const centre = (j + .5) * hauteurLigne, demi = hauteurLigne / 2 - 1;
      trait(g, gauche, centre, largeur - droite, centre, "#d5dfd1");
      const mauvais = m.mauvais.includes(m.canaux[canal]);
      g.fillStyle = mauvais ? "#924a22" : "#294637";
      const labelX = etiquettesAlternees && j % 2 ? 48 : 3;
      g.fillText(m.canaux[canal] + (mauvais ? " ⚑" : ""), labelX, centre + (etiquettesAlternees ? 3 : 4), etiquettesAlternees ? 45 : gauche - 6);
      let somme = 0, nb = 0;
      if ($("multi-center").checked) {
        for (let i = canal; i < data.length; i += tous.length) {
          if (Number.isFinite(data[i])) { somme += data[i]; nb++; }
        }
      }
      const origine = nb ? somme / nb : 0;
      g.beginPath(); g.strokeStyle = "#204c42";
      let continu = false;
      const limites = new Set();
      for (let k = 0, i = canal; k < longueur; k++, i += tous.length) {
        const ecart = (data[i] - origine) / amplitude;
        if (!Number.isFinite(ecart)) { continu = false; continue; }
        const px = x(debut + k), py = centre + borne(ecart, -1, 1) * demi;
        if (continu) g.lineTo(px, py); else g.moveTo(px, py);
        continu = true;
        if (Math.abs(ecart) > 1) limites.add((Math.round(px) + 1) * Math.sign(ecart));
      }
      g.stroke(); g.fillStyle = "#b44d32";
      for (const lim of limites) g.fillRect(Math.abs(lim) - 1, centre + Math.sign(lim) * demi - .5, 1, 1.4);
    }
    montrerPassage(); curseur();
  }
  function afficherEvenements() {
    $("multi-events").replaceChildren(...evenements.map(e => {
      const bouton = document.createElement("button");
      bouton.textContent = (noms[e.code] || "Code " + e.code) + " · " + fmt(e.sample / m.fs, 4) + " s";
      bouton.onclick = () => commandes.aller(e.sample);
      return bouton;
    }));
    if (!evenements.length) $("multi-events").textContent = "Aucun marqueur dans cette fenêtre.";
  }
  async function charger(start) {
    const jeton = ++generation;
    debut = start; longueur = duree(); data = null;
    plot.hidden = !voies.length || !largeur;
    plot.style.visibility = "hidden"; $("multi-events").replaceChildren();
    $("multi-png").disabled = $("multi-csv").disabled = true;
    if (!voies.length) { statut("Cliquez sur des électrodes sur la tête, ou choisissez « Tout le montage »."); return; }
    statut("Lecture de la fenêtre EEG…");
    try {
      const lu = await lecteur.fenetre(debut, debut + longueur);
      if (jeton !== generation) return;
      data = lu; evenements = m.evenements.filter(e => e.sample >= debut && e.sample < debut + longueur);
      plot.hidden = false; plot.style.visibility = ""; statut(""); dessiner(); afficherEvenements();
      $("multi-png").disabled = $("multi-csv").disabled = false;
    } catch (e) {
      if (jeton === generation) {
        statut(e.message); commandes.pause(); debut = -1;
      }
    }
  }
  function position(n, recentrer = false) {
    sample = n;
    if (!actif) return;
    const l = duree();
    if (debut < 0 || recentrer || n < debut || n >= debut + longueur) {
      const start = debut < 0 || recentrer ? n - Math.floor(l / 2) : debut + Math.floor((n - debut) / l) * l;
      charger(borne(start, 0, m.n - l));
    }
    curseur();
  }
  function actualiserVoies() {
    voies = $("multi-scope").value === "all" ? tous : selection;
    $("multi-count").textContent = voies.length + " / " + tous.length + " électrodes affichées";
    if (actif) {
      if (!data || !voies.length) position(sample, true); else dessiner();
    }
  }
  function activer(oui) {
    actif = oui;
    $("multi-panel").hidden = !oui;
    if (oui) { actualiserVoies(); position(sample); }
    else { generation++; data = null; debut = -1; }
  }
  $("multi-scope").onchange = actualiserVoies;
  $("multi-duration").onchange = () => position(sample, true);
  $("multi-gain").onchange = $("multi-center").onchange = dessiner;
  $("multi-prev").onclick = () => commandes.aller(Math.max(0, sample - duree()));
  $("multi-next").onclick = () => commandes.aller(Math.min(m.n - 1, sample + duree()));
  $("multi-play").onclick = commandes.lecture;
  $("multi-fit").setAttribute("aria-pressed", "false");
  $("multi-fit").onclick = () => {
    ajuster = !ajuster;
    $("multi-fit").setAttribute("aria-pressed", String(ajuster));
    dessiner();
    if (ajuster && data) plot.scrollIntoView({block:"start"});
  };
  function echantillon(e) {
    if (!data || !voies.length) return null;
    const rect = e.currentTarget.getBoundingClientRect();
    const part = borne((e.clientX - rect.left - gauche) / (largeur - gauche - droite), 0, 1);
    return debut + Math.round(part * (longueur - 1));
  }
  for (const canvas of [traces,axe]) {
    selectionPointeur(canvas, echantillon, e => {
      const n = echantillon(e);
      if (n === null) return;
      const ligne = borne(Math.floor((e.clientY - canvas.getBoundingClientRect().top)/hauteurLigne),0,voies.length-1);
      commandes.aller(n, canvas === traces ? voies[ligne] : undefined);
    }, commandes.pause, commandes.intervalle);
  }
  $("multi-csv").onclick = () => { if (data) commandes.csv(debut, data, voies, "multicanal"); };
  $("multi-png").onclick = () => {
    if (!data) return;
    const sheet = document.createElement("canvas");
    sheet.width = largeur; sheet.height = hauteurAxe + hauteurLigne * voies.length + 66;
    const ctx = sheet.getContext("2d"), hauteur = hauteurLigne * voies.length;
    ctx.fillStyle = "#fbfcf6"; ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.drawImage(axe, 0, 0, largeur, hauteurAxe); ctx.drawImage(traces, 0, hauteurAxe, largeur, hauteur);
    trait(ctx, x(sample), hauteurAxe, x(sample), hauteurAxe + hauteur, "#087350");
    ctx.font = "12px sans-serif"; ctx.fillStyle = "#204c42";
    const lignes = [m.id + " · " + voies.length + " voies · curseur " + fmt(sample / m.fs, 4) + " s",
      "±" + $("multi-gain").value + " µV par ligne · négatif vers le haut",
      "Origine de chaque ligne · " + ($("multi-center").checked ? "moyenne de la fenêtre" : "0 µV")];
    lignes.forEach((texte, j) => ctx.fillText(texte, 5, hauteurAxe + hauteur + 16 + j * 18));
    commandes.png(sheet, m.id + "-multicanal-" + debut);
  };
  const observateur = new ResizeObserver(() => {
    if (Math.floor(plot.getBoundingClientRect().width) !== largeur) dessiner();
  });
  observateur.observe(plot);
  const redimensionner = () => { if (ajuster) dessiner(); };
  window.addEventListener("resize", redimensionner);
  actualiserVoies();
  return {activer, position, montrerPassage, fenetre:()=>Math.max(0,debut),
    voies:()=>[...voies], recaler:start=>charger(borne(start, 0, m.n-duree())), choisir(ids) {
    selection = [...ids].sort((a, b) => a - b);
    $("multi-scope").value = "selection"; actualiserVoies();
  }, fermer() { actif = false; generation++; surbrillance.remove(); observateur.disconnect(); window.removeEventListener("resize", redimensionner); }};
}
