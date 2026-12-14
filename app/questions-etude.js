const texte=(tag,s)=>{const n=document.createElement(tag);n.textContent=s;return n;};
const choix=[
  ["tiny","Tiny distingue-t-il mieux deux marqueurs que l’EEG simple ?","Comparer les deux méthodes sur les mêmes cinq blocs de test. Chaque condition doit être présente dans chaque bloc. La géométrie des voies et la fréquence seront vérifiées après import."],
  ["evoque","À quel moment deux conditions commencent-elles à différer ?","Aligner les essais sur les marqueurs et comparer les tensions moyennes. Refaire la mesure sur une autre fenêtre pour vérifier l’observation."],
  ["motif","Ce passage EEG ressemble-t-il à d’autres moments de la séance ?","Choisir un passage de référence et chercher des formes similaires sur les mêmes voies. Une ressemblance peut aussi venir des yeux ou des muscles."]
];

export function questionProposee(outil){
  return choix.find(([id])=>id===outil)?.[1]||"";
}

export function questionsEtude(box,bilan,s,selectionner){
  box.replaceChildren(texte("h3","Ce que montrent les annotations"));
  if(bilan.message)box.append(texte("p",bilan.message));
  if(bilan.table){
    const t=document.createElement("table"),tr=t.createTHead().insertRow();
    for(const nom of ["Code ou condition","Occurrences","Sens indiqué par les auteurs"])tr.append(texte("th",nom));
    const body=t.createTBody();
    for(const r of bilan.marqueurs){
      const row=body.insertRow();row.insertCell().textContent=r.condition&&r.condition!==r.code?r.code+" · "+r.condition:r.code;row.insertCell().textContent=r.effectif;
      row.insertCell().textContent=r.libelle||"Sens à vérifier";
    }
    const details=document.createElement("details");details.open=bilan.distincts<=8;
    details.append(texte("summary",bilan.total+" événements dans la séance sélectionnée"),t);
    if(bilan.ignores)details.append(texte("p",bilan.ignores+" lignes sans temps ou identifiant exploitable."));
    if(bilan.distincts>100)details.append(texte("p","Les 100 catégories les plus fréquentes sont affichées."));
    box.append(details);
    const sources=document.createElement("details");sources.append(texte("summary","Vérifier dans les fichiers des auteurs"));
    for(const p of [bilan.table,...bilan.dictionnaires]){
      const a=texte("a",p);a.href="https://data.nemar.org/"+s.etude+"/"+s.version+"/"+p.split("/").map(encodeURIComponent).join("/");
      a.target="_blank";a.rel="noopener noreferrer";sources.append(a,document.createElement("br"));
    }
    box.append(sources);
    if(bilan.marqueurs.some(e=>!e.libelle))box.append(texte("p","Un code sans légende reste utilisable comme étiquette. Son numéro et son ordre ne prouvent pas ce que faisait la personne."));
  }
  const repetes=bilan.marqueurs.filter(r=>r.effectif>=5);
  for(const [id,titre,aide] of choix){
    if(id==="evoque"&&bilan.marqueurs.length<2)continue;
    if(id==="tiny"&&repetes.length<2){
      box.append(texte("p","Tiny · deux conditions répétées au moins cinq fois sont nécessaires. Les marqueurs internes pourront aussi être vérifiés après import."));
      continue;
    }
    const article=document.createElement("section");article.append(texte("h4",titre),texte("p",aide));
    const b=texte("button",bilan.locale?"Ouvrir les réglages":"Choisir cette question");b.type="button";b.onclick=()=>selectionner(id);
    article.append(b);box.append(article);
  }
}
