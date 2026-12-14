import {api} from "./dossiers.js";

export const ficheEEG = {id:"son-ou-image", title:"Son ou image ?", instrument:"EEG humain · Universal Brain Tiny", status:"Protocole"};
const classes = ["Son à gauche","Son à droite","Damier à gauche","Damier à droite"];
const modes = {tutoriel:"Tutoriel EEG", controle:"Blocs temporels"};
const nombre = n => Number(n).toLocaleString("fr-FR", {maximumFractionDigits:1});
const pct = n => nombre(100*n)+" %";
const ressources = r => r ? nombre(r.secondes)+" s · pic mémoire "+nombre(r.pic_mio)+" Mio" : "";
const route = "#experiences/son-ou-image";
const node = (tag, text) => {const e=document.createElement(tag); e.textContent=text; return e};

function courbe(canvas, values, electrode) {
  const ctx=canvas.getContext("2d"), w=canvas.width, h=canvas.height;
  const left=65, right=w-18, top=18, bottom=h-38;
  const min=Math.floor(Math.min(...values)), max=Math.max(min+1,Math.ceil(Math.max(...values)));
  const x = ms => left+(ms+100)/1095*(right-left);
  const y = uv => bottom-(uv-min)/(max-min)*(bottom-top);
  ctx.clearRect(0,0,w,h);ctx.font="15px sans-serif";
  ctx.fillStyle="#405a4f";ctx.strokeStyle="#c6d3c8";ctx.lineWidth=1;
  for(const ms of [0,250,500,750]){
    ctx.beginPath();ctx.moveTo(x(ms),top);ctx.lineTo(x(ms),bottom);ctx.stroke();
    ctx.fillText(ms+" ms",x(ms)-10,bottom+23);
  }
  for(const uv of [min,max]){
    ctx.fillText(uv+" µV",2,y(uv)+4);ctx.beginPath();ctx.moveTo(left,y(uv));ctx.lineTo(right,y(uv));ctx.stroke();
  }
  ctx.strokeStyle="#975718";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x(0),top);ctx.lineTo(x(0),bottom);ctx.stroke();
  ctx.strokeStyle="#145e4a";ctx.beginPath();
  values.forEach((v,i)=>i?ctx.lineTo(x(-100+5*i),y(v)):ctx.moveTo(x(-100),y(v)));ctx.stroke();
  canvas.setAttribute("aria-label",electrode+" · EEG enregistré entre −100 et 995 ms, de "+min+" à "+max+" microvolts.");
}

function matrice(name, score) {
  const section=node("section",""), table=node("table",""), head=node("tr","");
  section.append(node("h4",name+" · "+pct(score.equilibre)));
  head.append(node("th","Réel ↓ / Prédit →"),...["Son G","Son D","Damier G","Damier D"].map(t=>node("th",t)));
  table.append(head);
  score.confusion.forEach((row,i)=>{
    const tr=node("tr","");tr.append(node("th",classes[i]),...row.map(value=>node("td",value)));table.append(tr);
  });
  section.append(table);return section;
}

export async function ouvrirEEG(card, archiveId, active) {
  // Le gabarit est fixe. Les textes provenant du calcul passent par textContent.
  card.innerHTML=`
    <div class="eeg"><p class="overline">EEG humain · MNE Sample</p><h2>Son ou image ?</h2>
    <p>Peut-on retrouver ce qu’une personne a entendu ou vu à partir de ses électrodes ?</p>
    <div class="actions"><a class="button primary" href="#laboratoire/eeg">Ouvrir l’atelier EEG 3D</a><a href="#cahier/eeg">Protocole historique</a><a href="#cahier/audit-meta">Audit du score de Meta</a></div>
    <section><h3>Préparer les données</h3><p>Un participant, quatre événements. Le premier accès récupère MNE Sample (environ 1,6 Go) et les poids Tiny. Les accès suivants réutilisent les fichiers locaux.</p>
    <div class="actions"><button data-id="prep">Préparer</button><small data-id="env"></small></div>
    <p data-id="etat" role="status"></p><div data-id="inventaire"></div></section>
    <section data-id="explore" hidden><h3>Explorer un essai</h3>
    <div class="actions"><label>Essai <select data-id="trial"></select></label><label>Électrode <select data-id="channel"></select></label></div>
    <canvas data-id="trace" width="760" height="200" role="img"></canvas>
    <small>EEG enregistré en microvolts. Le trait ocre marque la présentation à 0 ms.</small>
    <p data-id="pred"></p><button data-id="reveal" hidden>Révéler l’événement réel</button><strong data-id="answer" aria-live="polite"></strong></section>
    <section><h3>Comparer les méthodes</h3>
    <p>Le tutoriel utilise une seconde par essai. La comparaison contrôlée utilise les 500 premières millisecondes et réserve des blocs entiers pour le test.</p>
    <div class="actions"><label>Protocole <select data-id="mode"><option value="tutoriel">Reproduire le tutoriel EEG</option><option value="controle">Comparer sur blocs temporels</option></select></label>
    <label data-id="setting" hidden>Paramètre de régularisation (C) <select data-id="c"><option>0.1</option><option selected>1</option><option>10</option></select></label>
    <button class="primary" data-id="run" disabled>Lancer la comparaison</button></div>
    <div data-id="result"></div></section>
    <section><h3>Expériences enregistrées</h3><div data-id="archives"></div></section></div>`;
  const $ = id=>card.querySelector('[data-id="'+id+'"]');
  let state, prep, result, parent="", busy=false, drawing=0, pinned=archiveId, timer;
  const status = text=>{if(active())$("etat").textContent=text;};
  function actions(){
    $("prep").disabled=busy||!state?.python;
    $("run").disabled=busy||!prep||!state?.python;
    $("mode").disabled=busy||!!parent;$("c").disabled=busy;
    $("setting").hidden=$("mode").value!=="controle";
  }
  function clearResult(){
    result=null;$("result").replaceChildren();$("pred").textContent="";$("answer").textContent="";
    $("reveal").hidden=true;
  }
  function resetTrials(){
    const previous=$("trial").value;
    const ids=result?result.predictions.map(p=>p.index):prep.essais.map((_,i)=>i);
    $("trial").replaceChildren(...ids.map(i=>new Option(String(i+1),i)));
    if(ids.includes(Number(previous)))$("trial").value=String(Number(previous));
  }
  async function draw(){
    if(!prep)return;
    const generation=++drawing, i=Number($("trial").value);
    const n=Number($("channel").value);
    $("answer").textContent="";
    const p=result?.predictions.find(p=>p.index===i);
    $("pred").textContent=p?"Prédictions sur le lot réservé "+(p.lot+1)+" · EEG simple : "+classes[p.observe_signal]+" · Tiny : "+classes[p.observe_tiny]:"";
    $("reveal").hidden=!p;
    $("reveal").onclick=()=>{$("answer").textContent=" Événement enregistré · "+classes[p.vrai];};
    const trace=await api("/api/eeg/"+prep.id+"/essai/"+i+"?canal="+n);
    if(active() && generation===drawing)courbe($("trace"),trace.uv,prep.canaux[n]);
  }
  async function setup(id){
    if(prep?.id===id)return;
    const p=await api("/api/eeg/"+id+"/preparation");if(!active())return;
    prep=p;
    const excluded=p.essais.filter(t=>t.exclusion);
    $("inventaire").replaceChildren(node("p",p.canaux.length+" électrodes EEG · "+p.essais.length+" essais · "+
      p.effectifs.map((n,i)=>classes[i]+" "+n).join(" / ")),node("p","Autres marqueurs exclus (code × nombre) : "+
      Object.entries(p.autres).map(([k,v])=>k+" × "+v).join(", ")+". Fenêtres exclues du contrôle : "+excluded.length+
      (excluded.length?" ("+excluded.map(t=>t.id+" · "+t.exclusion).join(", ")+")":"")+". Canaux signalés : "+(p.mauvais.join(", ")||"aucun")+"."),
      node("small","Test Tiny sur 8 s · dimensions "+p.extrait.join(" × ")+" · préparation "+ressources(p.ressources)));
    $("channel").replaceChildren(...p.canaux.map((s,i)=>new Option(s,i)));
    const dataLink=node("a","Acquisition, essais, environnement et empreintes (JSON)");
    dataLink.href="/api/eeg/"+p.id+"/preparation";dataLink.download="Axone-EEG-preparation-"+p.id+".json";
    const line=node("p","");line.append(dataLink);$("inventaire").append(line);
    $("explore").hidden=false;resetTrials();await draw();if(active())actions();
  }
  async function showResult(id){
    if(result?.id===id)return;
    const r=await api("/api/eeg/"+id+"/resultat");if(!active())return;
    await setup(r.preparation);if(!active())return;
    result=r;parent="";$("mode").value=r.mode;$("c").value=String(r.c);actions();
    const panel=$("result"), matrices=node("div","");matrices.className="scroll";
    for(const [key,name] of [["observe_signal","EEG simple"],["observe_tiny","Tiny"]])matrices.append(matrice(name,r.scores[key]));
    panel.replaceChildren(node("h4",modes[r.mode]+(r.mode==="controle"?" · C = "+nombre(r.c):"")),node("p",r.resume+" Hasard théorique : 25 %."),
      node("small","Calcul "+ressources(r.ressources)+(r.reutilise?" · caractéristiques reprises du cache":" · caractéristiques calculées")),matrices);
    if(r.mode==="controle")panel.append(node("p","Témoin permuté dans chaque bloc · EEG simple "+pct(r.scores.permute_signal.equilibre)+" · Tiny "+pct(r.scores.permute_tiny.equilibre)+"."));
    else panel.append(node("p","Moyenne des cinq taux de réussite du tutoriel · EEG simple "+pct(r.scores.observe_signal.moyenne_plis)+" · Tiny "+pct(r.scores.observe_tiny.moyenne_plis)+"."));
    const buttons=node("div","");buttons.className="actions";panel.append(buttons);
    const save=node("button","Enregistrer"), copy=node("button","Dupliquer"), exportLink=node("a","Données et prédictions (JSON)");
    exportLink.href="/api/eeg/"+id+"/resultat";exportLink.download="Axone-EEG-"+id+".json";
    buttons.append(save,copy,exportLink);
    save.onclick=async()=>{try{await api("/api/eeg/"+id+"/enregistrer",{});await refresh(false);status("Expérience enregistrée dans le cahier et dans cette fiche.");}catch(e){status(e.message);}};
    copy.onclick=()=>{
      parent=id;pinned=null;history.replaceState(null,"",route);clearResult();resetTrials();actions();
      status(r.mode==="controle"?"Copie prête. Vous pouvez modifier C, puis lancer la comparaison.":"Copie du tutoriel prête à rejouer avec les mêmes réglages.");
      $("run").focus();
    };
    resetTrials();await draw();
  }
  async function refresh(follow=true){
    state=await api("/api/eeg/etat");if(!active())return;
    const last=state.dernier;busy=last?.etat==="calcul";
    $("env").textContent=state.python?"Python EEG indépendant disponible":"Python EEG à installer · voir le cahier";
    const archives=state.archives.filter(a=>a.mode!=="atelier").map(a=>{
      const line=node("p",""), link=node("a",modes[a.mode]+" · "+new Date(a.date).toLocaleString("fr-FR"));
      link.href=route+"/"+a.id;line.append(link);return line;
    });
    $("archives").replaceChildren(...(archives.length?archives:[node("p","Aucune comparaison enregistrée.")]));
    if(follow){
      if(pinned)await showResult(pinned);
      else if(last?.etat==="termine" && last.mode!=="preparer")await showResult(last.id);
      else if(state.preparation)await setup(state.preparation);
      status(pinned?"Consultation d’une expérience conservée.":last?.message||"Prêt à préparer les données.");
    }
    if(!active())return;
    actions();clearTimeout(timer);
    if(busy)timer=setTimeout(poll,1600);
  }
  async function poll(){
    if(!active())return;
    try {await refresh();}
    catch(e){
      if(!active())return;
      status("Lecture de la progression interrompue. Nouvelle tentative en cours… "+e.message);
      timer=setTimeout(poll,2400);
    }
  }
  async function launch(mode){
    try{
      busy=true;actions();
      await api("/api/eeg/calcul",{mode,preparation:prep?.id||"",c:Number($("c").value),parent:mode==="preparer"?"":parent});
      if(!active())return;
      pinned=null;parent="";history.replaceState(null,"",route);clearResult();if(prep)resetTrials();
      await poll();
    }catch(e){busy=false;if(active()){actions();status(e.message);}}
  }
  $("prep").onclick=()=>launch("preparer");$("run").onclick=()=>launch($("mode").value);
  $("mode").onchange=actions;
  $("channel").onchange=$("trial").onchange=()=>draw().catch(e=>status(e.message));
  try {await refresh();} catch(e){
    if(!active())return;
    status("Ouverture impossible · "+e.message+". Relancez Demarrer-Axone.cmd pour ouvrir la version EEG.");
    $("prep").disabled=true;
  }
}
