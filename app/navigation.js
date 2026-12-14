import {models, initial, samples, notes} from "./catalogue.js";
import {api,getRecord,results,description,compatible,stimulus,plot} from "./dossiers.js";
import {ouvrirEEG, ficheEEG} from "./eeg.js";
import {observations,estObservation,estBrouillon,lireObservation,carteObservation,editerBrouillon,ligneBrouillon} from "./cahier-eeg.js";

const $=id=>document.getElementById(id);
const el=(tag,text="",cls="")=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
function issue(err){$("message").textContent=err.message || String(err);$("message").hidden=false;}
function act(label,fn,cls=""){const b=el("button",label,cls);b.type="button";b.onclick=()=>Promise.resolve().then(fn).catch(issue);return b;}
function show(title,...children){$("modal-title").textContent=title;$("dialog-body").replaceChildren(...children);if(!$("modal").open)$("modal").showModal();}
function field(title,input){const label=el("label",title);label.append(input);return label;}
function submitForm(title,fields,onSave){
  const form=el("form");const button=el("button","Enregistrer","primary"),error=el("span");
  error.setAttribute("role","status");form.append(...fields,button,error);
  form.onsubmit=async ev=>{ev.preventDefault();button.disabled=true;try{await onSave();$("modal").close()}catch(e){error.textContent=e.message}finally{button.disabled=false}};
  show(title,form);
}
let current={model:"passif-initial",title:"Session de travail",protocol:{...initial}},mounted=false;
let listed=[],selected="",generation=0,detailToken=0;
window.configurationAxone=()=>structuredClone(current);
function mount(config){
  current=structuredClone(config);mounted=true;
  $("model").value=current.model;$("active-title").textContent=current.title||"Session de travail";
  $("instrument").src=(current.model==="hh"?"index.html":"3d/")+"?atelier=1";
}
function openLab(d,replay=false){
  mount({...d,result:undefined,replay});location.hash="laboratoire";
}
const historical=document.createElement("optgroup");historical.label="Ateliers historiques";
for(const [id,title] of Object.entries(models)){
  const option=new Option(title,id);
  if(id.startsWith("atelier-"))historical.append(option);else $("model").add(option);
}
$("model").append(historical);
$("model").add(new Option("Atelier EEG humain","atelier-eeg"));
$("model").add(new Option("Bibliothèque scientifique · Études EEG","bibliotheque"));
for(const title of ["Neurone 3D avec HCN · à venir","Neurone 3D actif · à venir"]){
  const option=new Option(title,"");option.disabled=true;$("model").add(option);
}
$("model").onchange=()=>{
  const id=$("model").value;
  if(id==="bibliotheque"){location.hash="laboratoire/bibliotheque";return}
  if(id==="atelier-eeg"){location.hash="laboratoire/eeg";return}
  if(!$("eeg-instrument").hidden){
    location.hash="laboratoire";
    if(id===current.model)return;
  }
  const editor=$("instrument").contentWindow?.axoneAtelier;
  let previous=current;
  try {if(editor)previous=editor.snapshot()}catch(err){$("model").value=current.model;issue(err);return}
  const cfg={title:"Session de travail",model:id,parent:current.id||current.parent};
  const distributed=m=>m.startsWith("passif-");
  const p=stimulus(previous);
  let retained=true;
  if(id==="hh"){
    const sweeps={"-50":22,50:27,70:28,110:30,210:35};
    retained=!previous.swc && p.site===0 && p.duration===1000 && p.delay===100 && p.after===100 && !!sweeps[p.pa];
    cfg.protocol={sweep:retained?sweeps[p.pa]:30};
  }else if(p.pa>=-200 && p.pa<=200 && (p.site===0 || distributed(previous.model) && distributed(id))){
    cfg.protocol={pa:p.pa,duration:p.duration,delay:p.delay,after:p.after,site:p.site};
  }else{
    retained=false;cfg.protocol=id.startsWith("atelier-")?{...initial,pa:id==="atelier-hh"?100:10,duration:50,after:40}:{...initial};
  }
  if(distributed(previous.model)&&distributed(id)){
    Object.assign(cfg,{swc:previous.swc,name:previous.name,instruments:previous.instruments});
  }
  if(previous.model.startsWith("atelier-")&&id.startsWith("atelier-"))cfg.surface=previous.surface;
  $("message").hidden=retained;
  if(!retained)issue(Error("Le nouveau modèle ouvre son protocole de référence. Le palier précédent est incompatible avec ses instruments."));
  mount(cfg);
};
$("close").onclick=()=>$("modal").close();
function save(){
  const editor=$("instrument").contentWindow?.axoneAtelier;
  if(!editor)throw Error("Attendez l’ouverture des instruments.");
  const d=editor.snapshot(),input=el("input"),note=el("textarea");
  input.required=true;input.maxLength=140;input.value=current.title==="Session de travail"?"":current.title;
  note.value=current.memo||"";note.maxLength=20000;
  submitForm("Enregistrer l’expérience",[field("Nom de l’expérience",input),field("Objectif, observations ou limites",note),
    el("small",d.result?(d.result.complete?"Calcul terminé · les tracés affichés seront conservés.":"Calcul partiel · la portion calculée des sondes sera conservée."):"Configuration et instruments prêts à rejouer.")],async()=>{
    const item={...d,title:input.value,memo:note.value,parent:current.id||current.parent||null};
    const reply=await api("/api/experiences",item);current={...item,id:reply.id};
    $("active-title").textContent=current.title;location.hash="experiences/"+reply.id;
  });
}
$("save").onclick=()=>{try{save()}catch(e){issue(e)}};
function download(d){
  const blob=new Blob([JSON.stringify(d)],{type:"application/json"}),url=URL.createObjectURL(blob);
  const a=el("a");a.href=url;a.download="Axone-"+(d.id||"experience")+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
$("import").onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    if(file.size>12000000)throw Error("Le fichier dépasse la limite de 12 Mo.");
    const saved=JSON.parse(await file.text());const r=await api("/api/experiences",saved);location.hash="experiences/"+r.id;
  }catch(err){issue(err)}finally{e.target.value=""}
};
function rows(){
  const q=$("search").value.trim().toLocaleLowerCase("fr");
  const matches=listed.filter(d=>(d.title+" "+(d.instrument||models[d.model])).toLocaleLowerCase("fr").includes(q));
  $("rows").replaceChildren(...matches.map(d=>{
    const button=act("",()=>{location.hash="experiences/"+d.id},"row"),name=el("span",d.title);
    name.append(el("small",d.instrument||models[d.model]));button.append(name,el("span",d.status||"Enregistrée","state"));
    button.setAttribute("aria-current",String(d.id===selected));return button;
  }));
  if(!matches.length)$("rows").append(el("p","Aucune expérience ne correspond à la recherche."));
}
$("search").oninput=rows;
async function duplicate(d,r) {
  const title=el("input");title.required=true;title.maxLength=140;title.value=d.title+" · copie";
  submitForm("Dupliquer l’expérience",[field("Nom de la copie",title)],async()=>{
    const reply=await api("/api/experiences",{...d,id:undefined,date:undefined,schema:1,title:title.value,parent:d.id,result:r});
    location.hash="experiences/"+reply.id;
  });
}
async function comparison(d,r){
  const picker=el("select"),panel=el("div"),status=el("p");picker.add(new Option("Choisir une expérience…",""));
  for(const item of listed.filter(x=>x.id!==d.id && x.id!==ficheEEG.id && !estBrouillon(x.id) && !x.id.startsWith("cls-")))picker.add(new Option(item.title,item.id));
  show("Comparer les expériences",el("p",d.title),field("Deuxième expérience",picker),status,panel);
  let request=0;
  picker.onchange=async()=>{
    const turn=++request;panel.replaceChildren();if(!picker.value){status.textContent="";return}
    try{
      const other=await getRecord(picker.value);if(turn!==request)return;
      const table=el("table"),head=el("tr");for(const name of ["Dossier","Modèle et palier"])head.append(el("th",name));table.append(head);
      for(const row of [d,other]){const tr=el("tr");tr.append(el("td",row.title),el("td",description(row)));table.append(tr)}
      panel.append(table);
      if(!compatible(d,other)){status.textContent="Les conditions de stimulation diffèrent. Pour superposer les tensions, enregistrez une copie avec le même courant, la même durée et le même site.";return}
      const b=await results(other);if(turn!==request)return;
      if(!r||!b){status.textContent="Une configuration attend encore un résultat. Reproduisez-la et enregistrez ses courbes.";return}
      status.textContent="Même palier et même site d’injection. Temps alignés sur le début du palier.";
      const graph=el("div","","plot");panel.append(graph);await plot(graph,[["1",r],["2",b]]);
    }catch(err){status.textContent=err.message}
  };
}
async function detail(id){
  const token=++detailToken;selected=id;rows();
  if(id.startsWith("cls-")){
    const n=await api("/api/classique/"+id.slice(4));if(token!==detailToken)return;
    const a=el("a","Ouvrir les réglages et résultats");a.href="#laboratoire/eeg/classique/"+n.id;
    const items=[el("p",n.etat,"overline"),el("h2",n.titre),el("p",n.config.hypothese),a];
    if(n.parent){const p=el("a","Version précédente");p.href="#experiences/cls-"+n.parent;items.push(el("p"),p);}
    $("record").replaceChildren(...items);return;
  }
  if(estBrouillon(id)){
    const n=await lireObservation(id.slice(4));if(token!==detailToken)return;
    editerBrouillon($("record"),n,item=>{
      if(token!==detailToken)return;
      listed=[item,...listed.filter(x=>x.id!==item.id)];rows();
    });
    return;
  }
  if(id===ficheEEG.id){
    await ouvrirEEG($("record"),location.hash.split("/")[2],()=>token===detailToken);
    return;
  }
  const d=await getRecord(id);if(token!==detailToken)return;
  const r=await results(d);if(token!==detailToken)return;
  const card=$("record"),actions=el("div","","actions");
  actions.append(act("Reproduire",()=>openLab(d,true),"primary"),act("Dupliquer",()=>duplicate(d,r)),act("Comparer",()=>comparison(d,r)),
    act("Exporter",()=>download({...d,schema:1,result:r})));
  const intro=el("p",d.summary||d.memo||"","description");card.replaceChildren(el("p",d.status||"Expérience enregistrée","overline"),el("h2",d.title),intro,
    el("p",description(d),"facts"),actions);
  if(d.summary && d.memo)card.append(el("p",d.memo,"description"));
  const details=el("details"),settings=el("dl","","settings");
  details.append(el("summary","Paramètres et instruments"));
  const names={cm:"Capacité (µF/cm²)",capacitance:"Capacité (µF/cm²)",leak:"Fuite (mS/cm²)",ra:"Résistivité axiale (Ω·cm)",potassium:"Potassium (mS/cm²)",sodium:"Sodium (mS/cm²)",area:"Surface (µm²)",eNa:"Potentiel sodium (mV)",eK:"Potentiel potassium (mV)"};
  for(const [key,value] of Object.entries(d.params||{}))settings.append(el("dt",names[key]||key),el("dd",String(value).replace(".",",")));
  if(d.model==="hh")settings.append(el("dt","Enregistrement Allen"),el("dd","Essai "+d.protocol.sweep));
  else {
    settings.append(el("dt","Sondes A et B"),el("dd",[d.instruments?.a,d.instruments?.b].map(i=>Number.isInteger(i)?i+1:"—").join(" / ")));
    settings.append(el("dt","Morphologie"),el("dd",d.model.startsWith("atelier-")?"Un compartiment · "+(d.surface||1000)+" µm²":d.swc?d.name:"Allen 464212183"));
  }
  details.append(settings);card.append(details);
  if(d.parent){const source=listed.find(x=>x.id===d.parent);if(source){const a=el("a","Dossier d’origine · "+source.title);a.href="#experiences/"+source.id;const line=el("p");line.append(a);card.append(line)}}
  const source=samples.find(s=>s.id===d.id||s.id===d.parent);
  if(source?.report){
    const note=notes.find(n=>n.url===source.report),line=el("p"),a=el("a","Lire le rapport complet dans le cahier");
    a.href="#cahier/"+note.id;line.append(a);card.append(line);
  }
  if(r){
    const graph=el("div","","plot");card.append(graph,el("small",(r.complete?"Tracé complet":"Tracé partiel")+" · "+r.engine+" · tensions en mV."));
    await plot(graph,[["",r]]);
  }else card.append(el("p","Configuration enregistrée. Lancez le protocole dans le laboratoire pour obtenir les tensions."));
}
async function book(token,id){
  const doc=notes.find(n=>n.id===id);
  $("reader").hidden=!doc;$("notes").hidden=!!doc;document.querySelector(".resources").hidden=!!doc;
  if(doc){$("reader-frame").src=doc.url;$("reader-source").href=doc.url;return}
  $("reader-frame").removeAttribute("src");
  const [personal,signaux]=await Promise.all([api("/api/notes"),observations()]);if(token!==generation)return;
  $("notes").replaceChildren(...[...personal,...notes].map(n=>{
    const card=el("article","","note");
    card.append(el("span",n.category,"overline"),el("h2",n.title),el("p",n.text));
    if(n.url){const a=el("a","Lire dans le cahier →");a.href="#cahier/"+n.id;card.append(a);}
    else card.append(el("small",new Date(n.date).toLocaleDateString("fr-FR")));
    return card;
  }));
  $("notes").prepend(...signaux.map(carteObservation));
  const mesures=await classiquesArchives();if(token!==generation)return;
  for(const c of mesures.filter(x=>x.etat==="Terminé")){
    const article=el("article","","note"),a=el("a","Ouvrir la mesure et son protocole");a.href="#laboratoire/eeg/classique/"+c.id;
    article.append(el("small","EEG classique · "+c.instrument),el("h2",c.titre),a);$("notes").append(article);
  }
  if(estObservation(id)){
    const target=$("observation-"+id);
    if(target)target.scrollIntoView({block:"start"});else issue(Error("Cette observation est introuvable dans le cahier."));
  }
  // Les anciens serveurs ne proposent que le cahier neuronal.
  const eeg=await api("/api/eeg/etat").catch(()=>null);
  if(token!==generation || !eeg)return;
  for(const a of eeg.archives){
    const card=el("article","","note"),link=el("a","Ouvrir les prédictions →");
    link.href=(a.mode==="atelier"?"#laboratoire/eeg/":"#experiences/son-ou-image/")+a.id;
    card.append(el("span","EEG humain · résultat conservé","overline"),
      el("h2",a.mode==="atelier"?a.hypothese:"Son ou image ? · "+(a.mode==="controle"?"Blocs temporels":"Tutoriel EEG")),
      el("p",a.resume),el("small",new Date(a.date).toLocaleString("fr-FR")),link);
    $("notes").append(card);
  }
}
$("new-note").onclick=()=>{
  const title=el("input"),text=el("textarea"),category=el("select");title.required=text.required=true;title.maxLength=140;text.maxLength=20000;
  for(const c of ["Hypothèse","Observation","Question ouverte","Lecture","Conclusion"])category.add(new Option(c));
  submitForm("Écrire dans le cahier",[field("Titre",title),field("Nature de la note",category),field("Texte",text)],async()=>{
    await api("/api/notes",{title:title.value,text:text.value,category:category.value});if(location.hash==="#cahier")await book(generation);else location.hash="cahier";
  });
};
async function classiquesArchives(){
  const r=await fetch("/api/classique");if(r.status===404||r.status===405)return [];
  if(!r.ok)throw Error("Historique des mesures classiques indisponible.");return r.json();
}
async function navigate(){
  const token=++generation;detailToken++;$("message").hidden=true;
  const [route,id]=location.hash.slice(1).split("/");
  const active=["experiences","cahier"].includes(route)?route:"laboratoire";
  for(const a of document.querySelectorAll("nav a"))a.hash.split("/")[0]==="#"+active?a.setAttribute("aria-current","page"):a.removeAttribute("aria-current");
  for(const [key,section] of Object.entries({laboratoire:"lab",experiences:"library",cahier:"book"}))$(section).hidden=key!==active;
  document.title=({experiences:"Expériences",laboratoire:"Laboratoire",cahier:"Cahier de recherche"})[active]+" · Axone";
  const biblio=active==="laboratoire"&&id==="bibliotheque";
  const eeg=active==="laboratoire" && id==="eeg", frame=$("eeg-instrument");
  const retourAuSignal=frame.hidden;
  frame.hidden=!eeg&&!biblio;$("instrument").hidden=eeg||biblio;$("save").hidden=eeg||biblio;
  if(biblio){
    const cible=location.hash.split("/")[2]||"";
    const src="app/bibliotheque.html"+(/^(on|nm)\d{6}$/.test(cible)?"?etude="+cible:cible==="locale"?"?vue=locale":"");
    if(frame.getAttribute("src")!==src)frame.src=src;
    $("model").value="bibliotheque";$("active-title").textContent="Bibliothèque scientifique";return;
  }
  if(!eeg)frame.contentWindow?.postMessage({type:"axone-pause-eeg"},location.origin);
  if(eeg){
    const fragment=location.hash.slice(1),separateur=fragment.indexOf("?");
    const chemin=separateur<0?fragment:fragment.slice(0,separateur);
    const [, ,ref,note,outil]=chemin.split("/");
    const query=ref==="observation"&&estObservation(note)?"?observation="+note+(location.hash.endsWith("/protocole")?"&protocole=1":""):
      ref==="source"?"?source="+encodeURIComponent(note||"")+"&outil="+encodeURIComponent(outil||""):
      ref==="classique"?"?classique="+encodeURIComponent(note||""):ref?"?experience="+encodeURIComponent(ref):"";
    let src="app/atelier-eeg.html"+query;
    if(ref==="source"&&outil==="evoque"&&separateur>=0){
      const options=new URLSearchParams(fragment.slice(separateur+1));
      for(const [cle,valeur] of options){
        if(["question","voie","condition"].includes(cle))src+="&"+cle+"="+encodeURIComponent(valeur);
      }
    }
    if(ref==="classique"&&separateur>=0){
      const options=new URLSearchParams(fragment.slice(separateur+1));
      for(const cle of ["debutLecture","finLecture"]){
        if(options.has(cle))src+="&"+cle+"="+encodeURIComponent(options.get(cle));
      }
    }
    if(frame.getAttribute("src")!==src || retourAuSignal&&ref==="observation")frame.src=src;
    $("model").value="atelier-eeg";$("active-title").textContent="Enregistrements cérébraux humains";return;
  }
  if(active==="laboratoire"){$("model").value=current.model;$("active-title").textContent=current.title||"Session de travail";if(!mounted)mount(current);else window.dispatchEvent(new Event("resize"));return}
  if(active==="cahier"){await book(token,id);return}
  const [saved,signaux,mesures]=await Promise.all([api("/api/experiences"),observations(),classiquesArchives()]);if(token!==generation)return;
  listed=[...saved,...mesures.map(c=>({id:"cls-"+c.id,title:c.titre,instrument:"Mesure EEG · "+c.instrument,status:c.etat})),...signaux.filter(n=>n.brouillon).map(ligneBrouillon),ficheEEG,...samples];
  await detail(estBrouillon(id)||listed.some(x=>x.id===id)?id:listed.some(x=>x.id===selected)?selected:listed[0].id);
}
if(!location.hash&&location.protocol!=="file:")history.replaceState(null,"","#laboratoire/bibliotheque");
window.addEventListener("hashchange",()=>navigate().catch(issue));navigate().catch(issue);
