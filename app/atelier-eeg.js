import {mesures} from "./eeg-mesures.js";
import {questionProposee} from "./questions-etude.js";
import {classiques} from "./instruments-classiques.js";
import {lireObservation} from "./cahier-eeg.js";
import {el,resultat,comparer} from "./eeg-resultats.js";

const $=id=>document.getElementById(id);
let state={},m,viewer,selected=[],origin=null,current=null,computing=false,watch=null,loadVersion=0,openVersion=0,comparisonVersion=0;
const available=new Map();
let instruments;
const say=text=>{$("status").textContent=text;};
const report=e=>say(e.message||String(e));
const handle=fn=>(...args)=>Promise.resolve().then(()=>fn(...args)).catch(report);
async function api(path,options){
  const res=await fetch("/api/eeg/"+path,options);
  if(!res.ok){
    const err=await res.json().catch(()=>({}));
    if(res.status===404&&path==="atelier/etat")throw Error("Ce serveur utilise une version précédente. Ouvrez le laboratoire avec le lanceur Démarrer Axone pour accéder à l’atelier EEG.");
    throw Error(typeof err.detail==="string"?err.detail:"Le serveur ne peut pas traiter cette demande ("+res.status+").");
  }
  return res.json();
}
function tab(id){
  for(const b of document.querySelectorAll("#tabs button")){const active=b.dataset.page===id;b.setAttribute("aria-current",String(active));$(b.dataset.page).hidden=!active;}
  if(id!=="mesures")viewer?.pause();
}
function lockChannels(){return !!origin&&$("factor").value!=="canaux";}
function settings(){
  $("param").textContent=m?selected.length+" électrodes sur "+m.canaux.length+" · cinq blocs chronologiques · EEG simple et Tiny sur les mêmes essais.":"";
  for(const id of ["debut","fin","question","temoin"])$(id).disabled=computing||!!origin&&$("factor").value!==({debut:"fenetre",fin:"fenetre",question:"question",temoin:"temoin"})[id];
  $("factor-label").hidden=!origin;$("factor").disabled=computing;$("source").disabled=computing||!!origin;
  $("run").disabled=computing||!m||m.tiny===false;$("new").disabled=computing;$("hyp").disabled=computing;
  if(m?.decodage){
    const manque=selected.filter(i=>!m.mm[i]).length;
    const raison=m.fs<=150?"La fréquence d’acquisition doit dépasser 150 Hz.":
      m.decodage.length<2?"Il faut deux catégories d’au moins cinq événements chacune.":
      $("cible-a").value===$("cible-b").value?"Choisissez deux marqueurs différents.":
      !selected.length?"Choisissez des voies d’analyse dans Mesures.":
      manque&&!$("montage-standard").checked?manque+" voie(s) sans position. Décochez-les dans Mesures ou autorisez un montage standard.":"";
    $("run").disabled=computing||!!raison;
    $("param").textContent=raison||selected.length+" voies. Les deux méthodes seront testées sur les mêmes cinq blocs chronologiques de cette séance. Chaque bloc doit contenir les deux conditions après exclusions.";
    for(const id of ["cible-a","cible-b"])$(id).disabled=computing||!!origin&&$("factor").value!=="question";
    $("montage-standard").disabled=computing||!!origin;
  }else if(m?.tiny===false)$("param").textContent="Cette séance utilise les instruments classiques accessibles dans Mesures.";
  for(const item of document.querySelectorAll("#groups button,#channels input"))item.disabled=computing||lockChannels();
}
function restore(c){
  $("debut").value=c.fenetre[0];$("fin").value=c.fenetre[1];$("question").value=c.question;$("temoin").checked=c.temoin;
  if(c.codes){$("cible-a").value=c.codes[0];$("cible-b").value=c.codes[1];$("montage-standard").checked=!!c.montage_standard;}
  viewer.setSelection(c.canaux);settings();
}
async function loadSource(id){
  if(!id)return;
  const version=++loadVersion;
  const [meta,skin]=await Promise.all([api("source/"+id+"/manifest"),api("source/"+id+"/tete")]);if(version!==loadVersion)return;
  instruments?.fermer();viewer?.dispose();m=meta;$("source").value=id;
  $("question").replaceChildren(...Object.entries(m.questions).map(([k,q])=>new Option(q.titre,k)));
  $("cibles-importees").hidden=!m.decodage;$("montage-standard").checked=false;
  $("duree-tiny").textContent="Temps relatif au marqueur · de 100 à "+(m.decodage?"1 000":"500")+" ms. Tiny reçoit des tranches de 500 ms complétées par des zéros si nécessaire.";
  if(m.decodage){
    $("question").add(new Option("Comparer deux marqueurs","marqueurs"));
    for(const id of ["cible-a","cible-b"]){$(id).replaceChildren(...m.decodage.map(c=>new Option(c.nom+" · "+c.effectif+" événements",c.id)));$(id).onchange=settings;}
    if(m.decodage.length>1)$("cible-b").selectedIndex=1;
    $("montage-standard").onchange=settings;
  }
  viewer=mesures(m,skin,ids=>{selected=ids;settings();},()=>computing||lockChannels(),say);
  instruments=classiques(m,viewer);
  $("head").hidden=!m.mm.some(Boolean);
  $("vue").disabled=$("head-png").disabled=$("head").hidden;
  $("montage-etat").textContent=$("head").hidden?"Positions inconnues. Les signaux restent disponibles.":"";
  settings();
}
const archiveLabel=a=>a.hypothese+" · "+new Date(a.date).toLocaleString("fr-FR");
function showArchives(){
  $("archives").replaceChildren(new Option("Ouvrir une expérience…",""),...(state.archives||[]).map(a=>new Option(archiveLabel(a),a.id)));
  if(current)$("archives").value=current.id;
  const peers=state.archives.filter(a=>a.id!==current?.id);
  $("peers").replaceChildren(...peers.map(a=>new Option(archiveLabel(a),a.id)));
  $("comparison").hidden=!current||!peers.length;$("paired").replaceChildren();comparisonVersion++;
}
function showReserve(){
  $("sealed").replaceChildren(...state.reserve.map(r=>{
    const d=el("details");d.append(el("summary",r.participant+" · "+r.nom),
      el("p",r.origine),el("p",(r.octets/1024/1024).toFixed(1)+" Mio · SHA-256 "+r.sha256),
      el("p","Déposé le "+new Date(r.date).toLocaleString("fr-FR")));return d;
  }));
  if(!state.reserve.length)$("sealed").append(el("p","Aucun enregistrement déposé."));
}
async function refresh(){
  state=await api("atelier/etat");const last=$("source").value;
  $("source").replaceChildren(...state.sources.map(s=>new Option(s.titre,s.id)));
  if(state.sources.some(s=>s.id===last))$("source").value=last;
  $("index").hidden=state.sources.some(s=>s.id==="mne-sample");showArchives();showReserve();
}
async function result(id){
  if(!available.has(id))available.set(id,await api(id+"/resultat"));return available.get(id);
}
async function openResult(id){
  if(!id)return;const version=++openVersion;
  const r=await result(id);if(version!==openVersion)return;
  if(r.mode!=="atelier")throw Error("Cette expérience appartient à une autre fiche du laboratoire.");
  current=r;resultat(r,$("out"),{
    open:handle(openResult),
    duplicate:handle(async r=>{
      if(computing)throw Error("Un calcul est en cours.");
      if(m?.id!==r.source)await loadSource(r.source);
      origin=r;$("hyp").value=r.config.hypothese;$("factor").value="fenetre";restore(r.config);
      tab("protocole");say("Copie préparée. Choisissez le facteur à modifier et écrivez la prédiction correspondante.");
    }),
    seek:handle(async (r,s)=>{
      if(m?.id!==r.source){origin=null;await loadSource(r.source);}
      tab("mesures");viewer.pause();await viewer.seek(s);
    })
  });showArchives();tab("resultats");
}
async function run(mode){
  if(computing)return;
  const config=mode==="atelier"?{source:m.id,hypothese:$("hyp").value.trim(),question:$("question").value,
    fenetre:[Number($("debut").value),Number($("fin").value)],canaux:selected,temoin:$("temoin").checked}:null;
  if(config&&config.hypothese.length<6){$("hyp").focus();throw Error("Écrivez d’abord une hypothèse (au moins six caractères).");}
  if(config&&!selected.length)throw Error("Sélectionnez au moins une électrode dans Mesures.");
  if(config&&m.decodage){config.codes=[+$("cible-a").value,+$("cible-b").value].sort((a,b)=>a-b);
    config.version_source=m.description_sha256;config.montage_standard=$("montage-standard").checked;}
  if(origin&&config&&["fenetre","canaux","question","temoin","codes"].every(k=>JSON.stringify(config[k])===JSON.stringify(origin.config[k])))throw Error("Modifiez le facteur choisi avant de lancer la copie.");
  computing=true;settings();$("index").disabled=true;
  try{
    const reply=await api("calcul",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode,config,parent:origin?.id||""})});
    say("Calcul lancé. Les paramètres et l’hypothèse sont enregistrés.");monitor(reply.id);
  }catch(e){computing=false;$("index").disabled=false;settings();throw e;}
}
function monitor(id){
  clearTimeout(watch);computing=true;settings();$("index").disabled=true;
  async function check(){
    let info;
    try{info=await api(id+"/etat");}
    catch(e){say("Connexion au calcul interrompue. Nouvelle lecture dans cinq secondes.");watch=setTimeout(check,5000);return;}
    say(info.message);
    if(info.etat==="calcul"){watch=setTimeout(check,1500);return;}
    computing=false;$("index").disabled=false;settings();if(info.etat==="erreur")return;
    if(info.mode==="indexer"){await refresh();await loadSource("mne-sample");tab("mesures");}
    else{await api(id+"/enregistrer",{method:"POST"});await refresh();await openResult(id);say("Expérience enregistrée dans le cahier.");}
  }watch=setTimeout(handle(check),300);
}
$("tabs").onclick=e=>{if(e.target.dataset.page)tab(e.target.dataset.page);};
$("source").onchange=handle(async()=>{origin=null;$("hyp").value="";await loadSource($("source").value);say("");});
$("factor").onchange=()=>{if(origin)restore(origin.config);};
$("archives").onchange=handle(()=>openResult($("archives").value));
$("new").onclick=()=>{origin=null;$("hyp").value="";settings();$("hyp").focus();say("Nouvelle hypothèse. Les réglages affichés sont modifiables.");};
$("run").onclick=handle(()=>run("atelier"));$("index").onclick=handle(()=>run("indexer"));
$("peers").onchange=handle(async()=>{
  const version=++comparisonVersion,base=current;
  const others=await Promise.all([...$("peers").selectedOptions].map(o=>result(o.value)));
  if(comparisonVersion===version&&current===base)comparer(base,others,$("paired"));
});
$("seal").onclick=handle(async()=>{
  const file=$("file").files[0],participant=$("subject").value.trim(),provenance=$("origin").value.trim();
  if(!file||!participant||!provenance)throw Error("Renseignez le participant, la provenance et le fichier à réserver.");
  $("seal").disabled=true;
  try{const params=new URLSearchParams({nom:file.name,participant,provenance});
    await api("atelier/reserve?"+params,{method:"POST",body:file});await refresh();
    $("file").value="";say("Enregistrement déposé. Son contenu reste réservé à une validation future.");
  }finally{$("seal").disabled=false;}
});
window.addEventListener("message",e=>{if(e.origin===location.origin&&e.data?.type==="axone-pause-eeg")viewer?.pause();});
document.addEventListener("visibilitychange",()=>{if(document.hidden)viewer?.pause();});
async function init(){
  tab("mesures");await refresh();
  const params=new URLSearchParams(location.search), noteId=params.get("observation");
  if(noteId){
    const note=await lireObservation(noteId);
    if(!state.sources.some(s=>s.id===note.source))throw Error("L’observation est conservée. Restaurez la source "+note.source+" pour revoir ce passage.");
    const meta=await api("source/"+note.source+"/manifest");
    if(meta.sha256!==note.sha256||meta.description_sha256!==note.description_sha256)
      throw Error("Le passage est conservé dans le cahier. Restaurez la version d’origine du signal et de sa description.");
    await loadSource(note.source);await viewer.revoir(note);
    say("Passage de l’observation · "+note.texte);
    if(params.has("protocole"))instruments.depuisNote(note);
  }else if(params.has("classique")){
    const r=await fetch("/api/classique/"+encodeURIComponent(params.get("classique")));
    if(!r.ok)throw Error("Protocole classique indisponible.");
    const item=await r.json();await loadSource(item.source);await instruments.restaurer(item,params);
  }else if(state.sources.length){
    await loadSource(params.get("source")||$("source").value);
    const outil=params.get("outil");
    if(outil==="tiny"){
      tab("protocole");
      $("hyp").value=m.decodage?questionProposee("tiny"):"Les stimulations sont-elles mieux distinguées avec Tiny qu’avec l’EEG simple ?";
      $("hyp").focus();
    }else if(["evoque","motif"].includes(outil))instruments.proposer(outil,params);
    else if(params.has("protocole")||outil==="protocole")instruments.ouvrir();
  }else say("Importez une séance dans la bibliothèque ou préparez le jeu de développement.");
  const id=params.get("experience");
  if(id)await openResult(id);
  if(state.dernier?.etat==="calcul")monitor(state.dernier.id);
  settings();
}
init().catch(report);
