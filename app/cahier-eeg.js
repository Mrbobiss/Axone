import {api} from "./dossiers.js";

const route="/api/eeg/observations";
const element=(tag,texte)=>{const n=document.createElement(tag);if(texte!==undefined)n.textContent=texte;return n;};
const lien=(texte,href)=>{const a=element("a",texte);a.href=href;return a;};
const champ=(texte,input)=>{const l=element("label",texte);l.append(input);return l;};
const nombres=n=>n.toLocaleString("fr-FR",{maximumFractionDigits:4});
const identValide=id=>/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);
export const estObservation=id=>identValide(id||"");
export const estBrouillon=id=>id?.startsWith("obs-")&&identValide(id.slice(4));
export async function observations(){
  const res=await fetch(route);
  if(res.status===404||res.status===405)return []; // Carnet ancien, encore accessible.
  if(!res.ok)throw Error("Lecture des observations EEG impossible.");
  return res.json();
}
export const lireObservation=id=>api(route+"/"+id);
export function ligneBrouillon(n){
  return {id:"obs-"+n.id,title:n.brouillon.titre,instrument:"Protocole EEG",status:"Brouillon"};
}
function intervalle(n,relatif=false){
  const zero=relatif?n.evenement.sample:0, facteur=relatif?1000:1, unite=relatif?" ms":" s";
  return nombres((n.debut-zero)*facteur/n.fs)+" à "+nombres((n.fin-zero)*facteur/n.fs)+unite;
}
export function carteObservation(n){
  const card=element("article");card.className="note";card.id="observation-"+n.id;
  const tag=element("span","Observation EEG · "+new Date(n.date).toLocaleDateString("fr-FR"));tag.className="overline";
  const liens=element("div");liens.className="actions";
  liens.append(lien("Revoir le passage","#laboratoire/eeg/observation/"+n.id),
    lien(n.brouillon?"Reprendre le brouillon":"Créer un protocole","#experiences/obs-"+n.id));
  const meta=element("details");meta.append(element("summary","Source, voies et bornes"),
    element("p",n.participant+" · "+n.vue.voies.map(i=>n.montage[i]).join(", ")),
    element("p","Échantillons source de "+(n.premier+n.debut)+" inclus à "+(n.premier+n.fin)+" exclu."),
    element("p","Empreinte de l’acquisition · "+n.sha256),
    element("p",n.vue.mode==="individuel"?"Tension d’acquisition en µV · positif vers le haut.":
      "Tracés multicanaux en µV · négatif vers le haut · "+(n.vue.centrer?"centrés sur la moyenne de la fenêtre.":"origine à 0 µV.")));
  if(n.evenement)meta.append(element("p","Par rapport au marqueur de code "+n.evenement.code+" · "+intervalle(n,true)));
  card.append(tag,element("h2",n.acquisition+" · "+intervalle(n)),element("p",n.texte));
  if(n.interpretation)card.append(element("p","Mon interprétation · "+n.interpretation));
  card.append(liens,meta);
  return card;
}
export function editerBrouillon(panel,n,apresSauvegarde){
  const draft=n.brouillon||{titre:"Étudier le passage à "+nombres(n.debut/n.fs)+" s",hypothese:"",portee:"passage",canaux:[]};
  const form=element("form");form.className="brouillon-eeg";
  const titre=element("input"),hyp=element("textarea"),portee=element("select"),fenetre=element("p");
  titre.value=draft.titre;titre.required=true;titre.maxLength=140;hyp.value=draft.hypothese;hyp.maxLength=1500;
  portee.add(new Option("Ce passage précis","passage"));
  if(n.evenement)portee.add(new Option("Répéter la fenêtre autour de chaque marqueur de code "+n.evenement.code,"evenement"));
  portee.value=draft.portee;
  const decrire=()=>{fenetre.textContent=intervalle(n,portee.value==="evenement")+
    (portee.value==="evenement"?" par rapport au marqueur.":" depuis le début de l’enregistrement.")+
    " La borne de fin est exclue.";};
  portee.onchange=decrire;decrire();
  const voies=element("details"),resume=element("summary"),grille=element("div");grille.className="voies-brouillon";
  const choix=n.montage.map((nom,i)=>{
    const cb=element("input");cb.type="checkbox";cb.checked=draft.canaux.includes(i);
    const l=element("label");l.append(cb,nom);grille.append(l);return cb;
  });
  const compter=()=>{resume.textContent="Électrodes d’analyse · "+choix.filter(x=>x.checked).length+" choisies";};
  grille.onchange=compter;compter();voies.append(resume,grille);
  const sauver=element("button","Enregistrer le brouillon");sauver.className="primary";
  const message=element("p");message.setAttribute("role","status");
  form.append(champ("Titre du protocole",titre),champ("Hypothèse à vérifier",hyp),
    champ("Où appliquer la mesure ?",portee),fenetre,voies,
    element("small","Le passage d’origine a déjà été exploré. Prévoyez des données indépendantes pour confirmer l’hypothèse."),
    sauver,message);
  let revision=n.revision;
  form.onsubmit=async e=>{
    e.preventDefault();if(sauver.disabled)return;sauver.disabled=true;
    try{
      const retour=await api(route+"/"+n.id+"/brouillon",{revision,titre:titre.value,hypothese:hyp.value,
        portee:portee.value,canaux:choix.flatMap((x,i)=>x.checked?[i]:[])});
      revision=retour.revision;
      message.textContent="Brouillon enregistré. Vous pouvez le retrouver dans Expériences.";
      apresSauvegarde({id:"obs-"+n.id,title:titre.value.trim(),instrument:"Protocole EEG",status:"Brouillon"});
    }catch(err){message.textContent=err.message;}finally{sauver.disabled=false;}
  };
  panel.replaceChildren(element("h2","Protocole issu d’une observation"),element("p",n.texte),
    lien("Relire l’observation dans le cahier","#cahier/"+n.id),form,
    lien("Utiliser les réglages enregistrés dans un instrument classique","#laboratoire/eeg/observation/"+n.id+"/protocole"));
}
