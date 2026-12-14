// Lecture descriptive d'un résultat sauvegardé, sur la grille temporelle du tracé.
export function ecartMoyen(a,b,debut,fin){
  if(!(debut<fin)||a.x.length!==b.x.length||a.y.length!==a.x.length||b.y.length!==b.x.length)return null;
  let somme=0,points=0;
  for(let i=0;i<a.x.length;i++){
    if(a.x[i]!==b.x[i])return null;
    if(a.x[i]<debut||a.x[i]>=fin)continue;
    if(!Number.isFinite(a.y[i])||!Number.isFinite(b.y[i]))return null;
    somme+=a.y[i]-b.y[i];points++;
  }
  return points?somme/points:null;
}

const nombre=new Intl.NumberFormat("fr-FR",{maximumFractionDigits:2});
function element(tag,texte){
  const n=document.createElement(tag);n.textContent=texte;return n;
}

export function lectureEvoquee(item,periode,graphe,plotly,provenance){
  const r=item.resultat,[a,b]=r.series,[voie]=r.voies;
  const suffixe=" · "+voie;
  const noms=r.series.map(s=>s.nom.endsWith(suffixe)?s.nom.slice(0,-suffixe.length):s.nom);
  // Traductions du dictionnaire task-MMN_events.json de cette version d’ERP CORE.
  const sons={"stimulus/70":"le son rare et plus faible","stimulus/80":"le son fréquent et plus fort"};
  const mmn=provenance?.catalogue==="NEMAR"&&provenance.etude==="nm000132"&&provenance.version==="v1.1.1"
    &&provenance.passage?.endsWith("_task-MMN_eeg.set")&&noms.every(n=>Object.hasOwn(sons,n));
  const groupes=noms.map(nom=>{
    const compte=r.effectifs?.find(e=>e.condition===nom)?.essais;
    const groupe=mmn?sons[nom]:"la condition « "+nom+" »";
    return compte==null?groupe:groupe+" ("+nombre.format(compte)+" essais)";
  });
  const box=element("section","");box.className="lecture-evoquee";
  box.append(element("h4","Lire les deux courbes"),element("p",
    "Chaque ligne est la réponse moyenne à "+voie+" pour une condition. À 0 ms, le marqueur indique le début de l’événement."));
  const mesure=element("p","");mesure.className="ecart-lu";mesure.setAttribute("role","status");box.append(mesure);
  const reglages=element("details",""),ligne=element("div","");ligne.className="ligne-intervalle";
  reglages.append(element("summary","Modifier la période de lecture"),ligne);
  const {avant,apres}=item.config;
  function borne(titre,valeur){
    const champ=document.createElement("input");champ.type="number";champ.step="any";
    champ.min=avant;champ.max=apres;champ.value=valeur;
    const label=element("label",titre);label.append(champ);ligne.append(label);return champ;
  }
  const debut=borne("Début (ms)",periode?.get("debutLecture")??avant);
  const fin=borne("Fin exclue (ms)",periode?.get("finLecture")??apres);
  box.append(reglages);
  graphe.before(box);
  const explication=element("section","");explication.className="interpretation-eeg";
  const texte=element("p","");
  explication.append(element("h4","Ce que montre ton résultat"),texte);
  if(mmn){
    const source=element("a","Légende des sons publiée avec l’étude");
    source.href="https://data.nemar.org/nm000132/v1.1.1/task-MMN_events.json";source.target="_blank";source.rel="noopener noreferrer";
    explication.append(element("p","Le son rare était aussi moins fort. La rareté et le volume peuvent donc tous deux contribuer à une différence."),source);
  }
  explication.append(element("small","Cette comparaison décrit une séance. Pour savoir si l’écart se reproduit au-delà des variations entre essais, il faudrait un test statistique et d’autres enregistrements."));
  graphe.parentElement.append(explication);

  function afficher(){
    const d=debut.valueAsNumber,f=fin.valueAsNumber;
    const formes=[];
    if(avant<=0&&apres>0)formes.push({type:"line",xref:"x",x0:0,x1:0,yref:"paper",y0:0,y1:1,line:{color:"#42594d",width:1.5,dash:"dot"}});
    const ecart=d>=avant&&f<=apres?ecartMoyen(a,b,d,f):null;
    if(ecart===null){
      mesure.textContent="Choisissez une période contenant au moins un point entre "+nombre.format(avant)+" et "+nombre.format(apres)+" ms.";
      explication.hidden=true;
    }else{
      explication.hidden=false;
      formes.push({type:"rect",xref:"x",x0:d,x1:f,yref:"paper",y0:0,y1:1,layer:"below",line:{width:0},fillcolor:"rgba(45,124,95,0.12)"});
      const periodeLue="De "+nombre.format(d)+" à "+nombre.format(f)+" ms, ";
      const amplitude=Math.abs(ecart)<0.005?"moins de 0,01":nombre.format(Math.abs(ecart));
      mesure.textContent=periodeLue+"l’écart moyen entre les deux courbes vaut "+(ecart===0?"0":amplitude)+" µV.";
      texte.textContent=ecart===0?periodeLue+"l’électrode "+voie+" donne la même tension moyenne pour "+groupes[0]+" et pour "+groupes[1]+". Les courbes peuvent quand même avoir des formes différentes.":
        periodeLue+"la courbe de "+voie+" est en moyenne plus "+(ecart<0?"basse":"haute")+" pour "+groupes[0]+" que pour "+groupes[1]+". La différence sur cette période est de "+amplitude+" microvolts (µV).";
    }
    return plotly.relayout(graphe,{shapes:formes});
  }
  debut.onchange=fin.onchange=afficher;
  return afficher();
}
