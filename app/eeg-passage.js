// Les bornes sont des indices dans le signal natif : début inclus, fin exclue.
const $ = id => document.getElementById(id);
const temps = (n, fs) => (n / fs).toLocaleString("fr-FR", {maximumFractionDigits: 5});

export function selectionPointeur(canvas, point, cliquer, pause, intervalle) {
  let depart = null;
  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    const n = point(e);
    if (n == null) return;
    pause();
    depart = {n, x:e.clientX, glisse:false};
    canvas.setPointerCapture(e.pointerId);
  };
  function tracer(e) {
    if (!depart || !e.isPrimary) return;
    const n = point(e);
    if (n == null) return;
    if (Math.abs(e.clientX - depart.x) >= 4) depart.glisse = true;
    if (depart.glisse) intervalle(Math.min(depart.n, n), Math.max(depart.n, n) + 1);
  }
  canvas.onpointermove = tracer;
  canvas.onpointerup = e => {
    if (!depart || !e.isPrimary) return;
    tracer(e);
    const clic = !depart.glisse;
    depart = null;
    if (clic) cliquer(e);
  };
  canvas.onlostpointercapture = canvas.onpointercancel = () => { depart = null; };
}

export function noterPassage(m, lecteur, signaler) {
  let debut = null, fin = null, capture = null, actif = true;
  const form = $("note-passage"), panneau = $("passage");
  function afficher() {
    const complet = debut !== null && fin !== null;
    $("passage-fin").disabled = debut === null;
    $("passage-noter").hidden = !complet || !form.hidden;
    $("passage-etat").textContent = complet
      ? temps(debut,m.fs) + " à " + temps(fin,m.fs) + " s · " + temps((fin-debut)*1000,m.fs) + " ms"
      : debut === null ? "" : "Début à " + temps(debut,m.fs) + " s. Placez la fin au curseur.";
    lecteur.dessiner();
  }
  function definir(a,b) { debut=a; fin=b; afficher(); }
  $("passage-debut").onclick = () => { lecteur.pause(); definir(lecteur.instant(),null); };
  $("passage-fin").onclick = () => {
    lecteur.pause();
    const autre=lecteur.instant();
    definir(Math.min(debut,autre),Math.max(debut,autre)+1);
  };
  $("passage-noter").onclick = () => {
    lecteur.pause();
    const vue = lecteur.vue();
    if (!vue.voies.length) { signaler("Affichez au moins une voie pour noter le passage."); return; }
    capture = {id:crypto.randomUUID(),source:m.id,sha256:m.sha256,description_sha256:m.description_sha256,
      debut,fin,vue};
    $("note-contexte").textContent = temps(debut,m.fs) + " à " + temps(fin,m.fs) + " s · " +
      vue.voies.map(i => m.canaux[i]).join(", ");
    const marqueurs = m.evenements.map((e,i) => new Option(
      temps(e.sample,m.fs) + " s · " + (m.classes[e.code] || m.autres?.[e.code] || "Code " + e.code), i));
    $("note-repere").replaceChildren(new Option("Aucun · temps de l’enregistrement",""), ...marqueurs);
    const premier = m.evenements.findIndex(e => e.sample >= debut && e.sample < fin);
    if (premier >= 0) $("note-repere").value = String(premier);
    $("note-message").textContent=""; form.hidden = false; afficher(); $("note-texte").focus();
  };
  $("note-annuler").onclick = () => { form.hidden = true; form.reset(); capture=null; afficher(); };
  form.onsubmit = async e => {
    e.preventDefault();
    if (!capture || $("note-valider").disabled) return;
    const texte = $("note-texte").value.trim();
    if (!texte) { $("note-texte").focus(); return; }
    const repere = $("note-repere").value;
    $("note-annuler").disabled = $("note-valider").disabled = true;
    try {
      const res = await fetch("/api/eeg/observations", {method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...capture, texte, interpretation:$("note-interpretation").value.trim(),
          evenement:repere === "" ? null : Number(repere)})});
      if (!res.ok) {
        const detail = (await res.json().catch(()=>({}))).detail;
        throw Error(res.status===404 ? "Relancez Axone avec Demarrer-Axone.cmd pour activer le cahier EEG." :
          typeof detail==="string" ? detail : "L’observation n’a pas pu être enregistrée.");
      }
      const note=await res.json();
      if (!actif) return;
      form.reset(); form.hidden=true; capture=null; afficher();
      $("passage-cahier").href="../laboratoire.html#cahier/"+note.id;
      $("passage-cahier").hidden=false;
      signaler("Observation enregistrée. Retrouvez ce passage dans le cahier.");
    } catch (err) { if (actif) $("note-message").textContent=err.message; }
    finally { if (actif) $("note-annuler").disabled=$("note-valider").disabled=false; }
  };
  form.hidden=true; form.reset(); $("note-annuler").disabled=$("note-valider").disabled=false; $("passage-cahier").hidden=true;
  panneau.hidden=false;
  $("passage-etat").textContent=""; $("passage-noter").hidden=$("passage-fin").disabled=true;
  return {definir, bornes:()=>fin===null ? null : [debut,fin],
    placer(multi) { $(multi ? "passage-multi" : "passage-individuel").append(panneau); },
    fermer() { actif=false; }};
}
