import {questionsEtude} from "./questions-etude.js";
const $=id=>document.getElementById(id);
const element=(tag,texte)=>{const n=document.createElement(tag);if(texte!=null)n.textContent=texte;return n;};
const statut=t=>$("statut").textContent=t;
const agir=fn=>async(...args)=>{try{await fn(...args);}catch(e){statut(e.message);}};
const bouton=(texte,fn)=>{const b=element("button",texte);b.type="button";b.onclick=agir(fn);return b;};
const lien=(texte,href)=>{const a=element("a",texte);a.href=href;a.target="_top";return a;};
const inconnu="À vérifier";
const taille=n=>Number.isFinite(n)?new Intl.NumberFormat("fr-FR",{maximumFractionDigits:1}).format(n/1048576)+" Mio":inconnu;
const champ=(titre,control)=>{const l=element("label",titre);l.append(control);return l;};
async function api(path,body,options={}){
  const res=await fetch("/api/bibliotheque/"+path,body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),...options}:options);
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw Error(typeof data.detail==="string"?data.detail:"Demande impossible ("+res.status+").");
  return data;
}
const lexique={"prise de décision":["decision making","choice"],"vision":["visual","vision"],"audition":["auditory","sound"],"attention":["attention"],"repos":["resting state","rest"],"mouvement":["motor","movement"],"imagerie motrice":["motor imagery"],"mémoire":["memory"],"sommeil":["sleep"],"langage":["language"],"émotions":["emotion"]};
for(const mot of Object.keys(lexique))$("themes").append(new Option(mot));
$("mots").oninput=()=>{
  const text=$("mots").value.trim(), mots=Object.entries(lexique).filter(([k])=>text.toLowerCase().includes(k)).flatMap(([,v])=>v);
  $("termes").value=[...new Set([text,...mots])].filter(Boolean).join("\n");
};
let onglet="recherche",generation=0,selectionVersion=0,timer;
function mode(nom){
  onglet=nom;generation++;clearTimeout(timer);statut("");
  if(nom==="recherche")$("notice").hidden=true;
  for(const key of ["recherche","locale","fichier"])$(key).hidden=key!==nom;
  for(const b of $("modes").children)b.setAttribute("aria-pressed",String(b.dataset.mode===nom));
  if(nom==="locale")agir(locale)();
}
$("modes").onclick=e=>{if(e.target.dataset.mode)mode(e.target.dataset.mode);};
$("chercher").onsubmit=agir(async e=>{
  e.preventDefault();const token=++generation;
  $("notice").hidden=true;$("resultats").replaceChildren();statut("Recherche dans NEMAR…");
  const mots=$("termes").value.trim().split(/\n+/).map(s=>s.trim()).filter(Boolean).slice(0,5);
  const rows=await api("recherche?"+new URLSearchParams({termes:mots.join("|"),eeg:$("eeg").checked}));
  if(token!==generation)return;
  statut(rows.length+" étude(s) proposée(s).");
  for(const r of rows){
    const card=element("article");card.append(element("h3",r.nom),element("p",r.id+" · "+(r.modalites||inconnu)),bouton("Consulter l’étude",()=>ouvrir(r.id)));$("resultats").append(card);
  }
  if(rows.length===1)await ouvrir(rows[0].id);
});
async function ouvrir(id){
  const token=++generation,box=$("notice");box.hidden=true;statut("Lecture de la fiche…");
  const d=await api("etude/"+id);
  if(token!==generation)return;
  box.replaceChildren(element("h2",d.nom));box.hidden=false;box.scrollIntoView({block:"start"});statut("");
  const orig=element("details");orig.append(element("summary","Texte original des auteurs"),element("pre",d.original||inconnu));
  const trad=element("p");
  const traduire=bouton("Lire la notice en français",async()=>{
    traduire.disabled=true;trad.textContent="Traduction locale…";
    try{const t=await api("traduction/"+id,{});trad.textContent=t.texte+(t.tronque?"\nExtrait traduit. Le texte intégral est disponible dans l’original.":"")+"\nTraduction automatique · vérifier la consigne dans l’original.";}
    catch(e){trad.textContent=e.message;}finally{traduire.disabled=false;}
  });
  box.append(traduire,trad,orig);
  const dl=element("dl");
  for(const [key,val] of [["Identifiant / version",id+" · "+(d.version||inconnu)],["Participants",d.participants],["Séances",d.seances],["Tâches",d.taches],["Électrodes",d.capteurs],["Fréquence (Hz)",d.hz],["Référence",d.reference],["Événements","À confirmer dans la séance"],["Étude entière",taille(d.taille)],["Licence",d.licence],["DOI",d.doi]])
    dl.append(element("dt",key),element("dd",val??inconnu));
  box.append(dl);
  if(!d.version)return;
  const passages=await api("passages/"+id+"/"+encodeURIComponent(d.version));
  if(token!==generation)return;
  const controls=element("div"),preview=element("div");controls.className="choix-passage";
  box.append(element("h3","Choisir une séance"),controls,preview);
  if(!passages.length){preview.textContent="Aucun enregistrement EEG du cuir chevelu dans un format pris en charge pour cette version.";return;}
  const picks=[];
  async function choisir(index){
    const rev=++selectionVersion;
    let rows=passages;
    for(const [i,[cle,label]] of [["sub","Participant"],["ses","Séance"],["task","Tâche"],["path","Enregistrement"]].entries()){
      if(i>=index){
        const select=element("select");
        for(const v of [...new Set(rows.map(r=>r[cle]||""))].sort())select.add(new Option(cle==="path"?v.split("/").pop():v||"Non spécifiée",v));
        select.onchange=agir(()=>choisir(i+1));
        const l=champ(label,select);
        if(picks[i])picks[i].parentElement.replaceWith(l);else controls.append(l);
        picks[i]=select;
      }
      rows=rows.filter(r=>(r[cle]||"")===picks[i].value);
    }
    preview.replaceChildren(element("p","Vérification du manifeste…"));
    const s={etude:id,version:d.version,passage:picks[3].value};
    let plan;
    try{plan=await api("selection",s);}catch(e){if(rev===selectionVersion)preview.textContent=e.message;return;}
    if(token!==generation||rev!==selectionVersion)return;
    const details=element("details"),files=element("ul");
    for(const f of plan.fichiers)files.append(element("li",f.path+" · "+taille(f.size)));
    details.append(element("summary",plan.fichiers.length+" fichiers · sélection "+taille(plan.taille)),files);
    preview.replaceChildren(details);
    if(plan.apercu){
      const graph=element("div");preview.append(bouton("Prévisualiser quelques secondes",async()=>{
        graph.textContent="Lecture de l’extrait…";try{
          const ex=await api("apercu",s);graph.replaceChildren(element("p",ex.nom+" · µV · "+ex.version+" · extrait de l’original BrainVision"));
          if(ex.uv.length){
            const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg"),p=document.createElementNS(ns,"polyline");
            svg.setAttribute("viewBox","0 0 500 100");const lo=Math.min(...ex.uv),hi=Math.max(...ex.uv);
            p.setAttribute("points",ex.uv.map((v,i)=>[500*i/Math.max(1,ex.uv.length-1),90-80*(v-lo)/(hi-lo||1)].join(",")).join(" "));
            p.setAttribute("fill","none");p.setAttribute("stroke","#17664c");svg.append(p);graph.append(svg,element("small",lo.toFixed(2)+" à "+hi.toFixed(2)+" µV · durée "+(ex.uv.length*ex.pas/ex.fs).toFixed(2)+" s"));
          }
        }catch(e){graph.textContent=e.message;}
      }),graph);
    }else preview.append(element("p","Aperçu distant indisponible pour ce format. Les courbes seront accessibles après import."));
    const panneau=element("section"),retour=element("p");
    panneau.className="questions-etude";panneau.hidden=true;retour.setAttribute("role","status");
    const explorer=bouton("Que puis-je tester avec cette étude ?",async()=>{
      explorer.disabled=true;panneau.hidden=false;panneau.textContent="Lecture des annotations de cette séance…";
      try{
        const bilan=await api("questions",s);
        if(token!==generation||rev!==selectionVersion)return;
        questionsEtude(panneau,bilan,s,question=>{
          sessionStorage.setItem("axone-question-"+bilan.ident,question);
          if(bilan.locale){window.top.location.hash="laboratoire/eeg/source/"+bilan.ident+"/"+question;return;}
          retour.textContent="Question choisie. Importez cette sélection puis ouvrez « Reprendre ma question » dans Sur mon PC.";
          boutonImport.scrollIntoView({block:"center"});boutonImport.focus({preventScroll:true});
        });
      }catch(e){panneau.textContent=e.message==="Not Found"||e.message==="Method Not Allowed"?"Cet onglet utilise un ancien serveur. Rouvrez Axone avec Demarrer-Axone.cmd pour découvrir les questions de cette séance.":e.message;}finally{explorer.disabled=false;}
    });
    const boutonImport=bouton("Importer la sélection",async()=>{boutonImport.disabled=true;try{await api("importer",s);mode("locale");}finally{boutonImport.disabled=false;}});
    preview.append(explorer,panneau,retour);
    boutonImport.className="primary";preview.append(boutonImport);
  }
  await choisir(0);
}
async function locale(){
  const token=generation;const data=await api("locale");if(token!==generation||onglet!=="locale")return;
  $("disque").replaceChildren();$("travaux").replaceChildren();
  for(const s of data.sources){
    const card=element("section"),actions=element("div");actions.className="actions";
    const path="../laboratoire.html#laboratoire/eeg/source/"+s.id;
    const question=sessionStorage.getItem("axone-question-"+s.id);
    if(["tiny","evoque","motif"].includes(question))actions.append(lien("Reprendre ma question",path+"/"+question));
    actions.append(lien("Ouvrir dans Mesures",path),lien("Préparer un protocole classique",path+"/protocole"));
    if(s.id.startsWith("acq-"))actions.append(lien("Configurer la comparaison avec Tiny",path+"/tiny"));
    card.append(element("h3",s.titre),element("p",s.participant+" · "+s.canaux.length+" voies · "+s.fs+" Hz"),
      element("p","Signal lisible · "+s.evenements+" marqueurs · "+s.positions+" positions connues · "+(s.tiny?"Tiny préparé":"Compatibilité Tiny à vérifier dans le protocole")),actions);
    if(s.provenance)card.append(element("small",s.provenance.catalogue+" · "+s.provenance.version+" · "+(s.provenance.licence||"Licence à vérifier")));
    $("disque").append(card);
  }
  if(!data.sources.length)$("disque").textContent="Aucune séance importée.";
  for(const j of data.imports){
    const card=element("section");card.append(element("strong",j.titre),element("p",j.etat+" · "+j.message+(j.recu?" · "+taille(j.recu):"")));
    if(j.etat!=="Disponible"){
      const actif=j.etat==="En cours";card.append(bouton(actif?"Interrompre":"Reprendre",async()=>{
        await api("imports/"+j.id+"/"+(actif?"interrompre":"reprendre"),{});await locale();
      }));
    }
    $("travaux").append(card);
  }
  if(!data.imports.length)$("travaux").textContent="Aucun transfert.";
  clearTimeout(timer);
  if(data.imports.some(j=>["En cours","Prêt"].includes(j.etat)))timer=setTimeout(agir(locale),1500);
}
let fichiers=[];
function ajouter(input,dossier){
  fichiers=[...input.files].map(f=>({f,path:dossier?f.webkitRelativePath.split("/").slice(1).join("/"):f.name}));
  $("principal").replaceChildren(...fichiers.filter(x=>/\.(fif|edf|bdf|vhdr|set)$/i.test(x.path)).map(x=>new Option(x.path,x.path)));
}
$("fichiers").onchange=()=>{$("dossier").value="";ajouter($("fichiers"),false);};
$("dossier").onchange=()=>{$("fichiers").value="";ajouter($("dossier"),true);};
$("envoyer").onsubmit=agir(async e=>{
  e.preventDefault();const button=e.submitter;button.disabled=true;
  try{
    const selection=fichiers.slice();
    const res=await api("local",{titre:$("provenance").value,participant:$("participant").value,passage:$("principal").value,
      fichiers:selection.map(x=>({path:x.path,size:x.f.size}))});
    for(const path of res.fichiers){
      statut("Copie locale · "+path);
      await api("local/"+res.id+"?"+new URLSearchParams({path}),null,{method:"PUT",body:selection.find(x=>x.path===path).f});
    }
    await api("imports/"+res.id+"/reprendre",{});mode("locale");
  }finally{button.disabled=false;}
});
mode("recherche");
const etudeInitiale=new URLSearchParams(location.search).get("etude");
if(/^(on|nm)\d{6}$/.test(etudeInitiale||""))agir(ouvrir)(etudeInitiale);
