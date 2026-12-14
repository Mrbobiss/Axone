import {api} from "./dossiers.js";
import {download} from "./eeg-mesures.js";
import {questionProposee} from "./questions-etude.js";
import {lectureEvoquee} from "./lecture-evoquee.js";

const outils={
  motif:["Passages ressemblants","Ressemblance de la forme des courbes avec un passage de référence, de −1 à +1.","Comparer par corrélation de Pearson sur chaque voie puis moyenner. Le pas de recherche vaut la moitié de la durée du passage. Les huit meilleures fenêtres distinctes sont affichées.","Retrouver un motif sur la même séance et revenir à la courbe pour l’examiner.","Une fenêtre similaire peut refléter un artefact. La mesure ignore les amplitudes absolues. La cause du motif demande une vérification indépendante."],
  evoque:["Potentiels évoqués","Tension en µV au fil du temps autour d’un marqueur.","Aligner les essais par condition et moyenner par voie. La dispersion est l’écart-type entre essais.","Comparer la réponse à plusieurs stimulations.","Une moyenne masque la variabilité. Une latence imprécise étale le pic."],
  prestimulus:["Analyse pré-stimulus","Tension moyenne, en µV, avant le marqueur.","Lire uniquement les échantillons antérieurs, puis moyenner par condition et voie.","Déterminer si les conditions différaient déjà avant zéro.","Un stimulus précédent ou l’ordre des essais peut expliquer un écart. Vérifier aussi les filtres déjà appliqués à la source."],
  spectre:["Spectre de puissance","Densité de puissance en µV²/Hz, et puissance intégrée en µV².","Moyenner les spectres de segments fenêtrés (Welch, fenêtre de Hann).","Comparer la répartition des rythmes dans une bande.","Les segments courts distinguent mal deux fréquences voisines. Un pic peut provenir du secteur ou des muscles."],
  ondelettes:["Carte temps-fréquence","Puissance des coefficients d’ondelettes ou variation en dB par rapport à une référence.","Appliquer des ondelettes de Morlet à une voie. La référence se règle en ms depuis le début de la portion.","Observer quand la puissance d’une bande varie.","Les bords sans support complet sont masqués. Les ondelettes les plus lentes s’étalent davantage dans le temps."],
  coherence:["Connectivité · cohérence","Association fréquentielle entre deux voies, de 0 à 1.","Normaliser le spectre croisé par les spectres des voies sur plusieurs segments de Welch.","Comparer une paire de capteurs dans une bande choisie.","Référence commune, conduction de volume et artefacts peuvent augmenter la cohérence. L’indice ne donne pas une direction causale."],
  artefacts:["Détection des artefacts","Fenêtres et électrodes présentant des valeurs suspectes.","Comparer tension crête à crête, platitude et saut entre deux échantillons aux seuils choisis.","Revenir aux endroits à examiner avant une analyse.","Les seuils peuvent manquer un artefact ou signaler une réponse réelle. Les suggestions laissent les originaux intacts."],
  topographie:["Topographie animée","Répartition de la tension sur le cuir chevelu en µV à chaque instant choisi.","Projeter les électrodes connues, puis interpoler dans les triangles entre capteurs. L’échelle reste fixe.","Comparer la répartition spatiale à plusieurs instants synchronisés avec les courbes.","Les données sont mesurées aux capteurs. Les couleurs intermédiaires sont estimées, et ne localisent pas une source cérébrale."]
};
const el=(tag,texte)=>{const n=document.createElement(tag);if(texte!=null)n.textContent=texte;return n;};
const label=(s,input)=>{const n=el("label",s);n.append(input);return n;};
const bouton=(s,fn)=>{const b=el("button",s);b.type="button";b.onclick=fn;return b;};
let plotPromise;
function plotly(){
  if(!plotPromise)plotPromise=new Promise((ok,fail)=>{const s=el("script");s.src="/plotly.js";s.onload=()=>ok(window.Plotly);s.onerror=()=>{plotPromise=null;fail(Error("Graphiques indisponibles."));};document.head.append(s);});
  return plotPromise;
}

export function classiques(m,viewer){
  const root=document.getElementById("classique"),panel=document.getElementById("instruments-classiques");
  const form=el("form"),grid=el("div"),status=el("p"),out=el("div"),bar=el("div"),help=el("details"),choices=el("details");
  const title=el("input"),hyp=el("textarea"),type=el("select"),channels=el("select"),codes=el("select"),base=el("input");
  title.maxLength=150;hyp.maxLength=1500;title.placeholder="Nom du protocole";base.type="checkbox";
  channels.multiple=codes.multiple=true;
  const inputs={},labels={};
  const decisions=el("details"),signalements=el("select");
  signalements.multiple=true;
  decisions.append(el("summary","Exclusions à partir d’une détection"),label("Fenêtres à exclure sur les voies analysées",signalements),
    el("p","Seuls les essais qui chevauchent une fenêtre retenue sur une voie analysée seront exclus. Désélectionnez toutes les lignes pour comparer sans ce critère."));
  let detection="";
  function chargerSignalements(item,retenus=[]){
    detection=item.id;const indexes=new Set(retenus);
    signalements.replaceChildren(...item.resultat.signalements.map((f,i)=>new Option(
      f.voie+" · "+(f.debut/m.fs).toFixed(3)+"–"+(f.fin/m.fs).toFixed(3)+" s · "+f.motif,i,false,indexes.has(i))));
  }
  let parent="",observation="",verifie="",revision=0,alive=true,topo=null,timer;
  const handle=fn=>async(...args)=>{try{await fn(...args);}catch(e){if(alive)status.textContent=e.message;}};
  for(const [k,v] of Object.entries(outils))type.add(new Option(v[0],k));
  type.value="spectre";
  m.canaux.forEach((nom,i)=>channels.add(new Option(nom,i,false,i===0)));
  for(const [k,v] of Object.entries(m.classes))codes.add(new Option(v,k));
  const defs=[
    ["recherche_debut","Début de la zone à explorer (s)",0],["recherche_fin","Fin de la zone à explorer (s)",Math.min(m.n/m.fs,60)],
    ["debut","Début dans la séance (s)",0],["fin","Fin exclue dans la séance (s)",Math.min(m.n/m.fs,5)],
    ["avant","Début relatif au marqueur (ms)",-100],["apres","Fin relative exclue (ms)",400],
    ["base_debut","Début de référence (ms)",-100],["base_fin","Fin de référence (ms)",0],
    ["segment","Durée des segments (s)",1],["recouvrement","Recouvrement (%)",50],
    ["fmin","Fréquence minimale (Hz)",1],["fmax","Fréquence maximale (Hz)",Math.min(40,m.fs/2)],
    ["cycles","Cycles par ondelette",4],["frequences","Nombre de fréquences",16],["pas_ms","Pas entre cartes (ms)",100],
    ["echelle","Échelle fixe ± µV",100],["amplitude","Amplitude crête à crête (µV)",150],["plat","Seuil de platitude (µV)",.1],["saut","Saut entre échantillons (µV)",75]];
  for(const [k,s,v] of defs){const n=el("input");n.type="number";n.step="any";n.value=v;inputs[k]=n;labels[k]=label(s,n);grid.append(labels[k]);}
  const codeLabel=label("Conditions à comparer",codes),baseLabel=label("Corriger par une référence",base);baseLabel.className="inline";
  function actualiser(){
    const k=type.value, event=["evoque","prestimulus"].includes(k),welch=["spectre","coherence"].includes(k);
    title.placeholder=outils[k][0];
    const visible=new Set(["debut","fin",...(event?["avant","apres"]:[]),...(welch||k==="artefacts"?["segment"]:[]),
      ...(k==="motif"?["recherche_debut","recherche_fin"]:[]),
      ...(welch?["recouvrement"]:[]),...(welch||k==="ondelettes"?["fmin","fmax"]:[]),
      ...(k==="ondelettes"?["frequences","cycles"]:[]),...(k==="topographie"?["pas_ms","echelle"]:[]),
      ...(k==="artefacts"?["amplitude","plat","saut"]:[]),...((k==="ondelettes"||k==="evoque")&&base.checked?["base_debut","base_fin"]:[])]);
    for(const [n,l] of Object.entries(labels))l.hidden=!visible.has(n);
    codeLabel.hidden=!event;baseLabel.hidden=!["evoque","ondelettes"].includes(k);
    decisions.hidden=!event||!detection;
    help.replaceChildren(el("summary","Comprendre cet instrument"));
    ["Mesure","Calcul","Usage","Limites"].forEach((nom,i)=>{const p=el("p");p.append(el("strong",nom+" · "),outils[k][i+1]);help.append(p);});
  }
  function invalider(){verifie="";revision++;launch.disabled=true;}
  function config(){
    const object={source:m.id,sha256:m.sha256,description_sha256:m.description_sha256,titre:title.value.trim()||outils[type.value][0],
      hypothese:hyp.value,observation,parent,instrument:type.value,canaux:[...channels.selectedOptions].map(o=>+o.value),
      codes:[...codes.selectedOptions].map(o=>+o.value),baseline:base.checked};
    if(!decisions.hidden){object.detection=detection;object.signalements=[...signalements.selectedOptions].map(o=>+o.value);}
    for(const [k,n] of Object.entries(inputs)){if(!labels[k].hidden&&n.value==="")throw Error("Complétez le réglage « "+labels[k].firstChild.textContent+" ».");object[k]=Number(n.value);}
    return object;
  }
  function changerMode(){
    const event=["evoque","prestimulus"].includes(type.value);
    if(event){inputs.debut.value=0;inputs.fin.value=m.n/m.fs;inputs.apres.value=type.value==="prestimulus"?0:400;}
    else{inputs.fin.value=Math.min(m.n/m.fs,Number(inputs.debut.value)+5);}
    if(type.value==="ondelettes"){inputs.fmin.value=Math.min(4,m.fs/8);inputs.fmax.value=Math.min(40,m.fs*.45);}
    base.checked=false;actualiser();invalider();
  }
  type.onchange=changerMode;base.onchange=actualiser;
  function lier(n){
    for(const o of channels.options)o.selected=n.includes(+o.value);
    invalider();
  }
  const tous=bouton("Toutes les voies",()=>lier(m.canaux.map((_,i)=>i)));
  const utilisables=bouton("Voies utilisables",()=>lier(m.canaux.flatMap((s,i)=>m.mauvais.includes(s)?[]:[i])));
  const plage=bouton("Utiliser le passage sélectionné",handle(()=>{
    const b=viewer.passage();if(!b)throw Error("Sélectionnez d’abord un passage sur une courbe.");
    inputs.debut.value=b[0]/m.fs;inputs.fin.value=b[1]/m.fs;invalider();
  }));
  function stopper(){clearInterval(timer);timer=null;topo=null;}
  const launch=bouton("Lancer le protocole vérifié",handle(async()=>{
    if(!verifie)return;const id=verifie,rev=revision;launch.disabled=true;status.textContent="Calcul classique en cours…";
    try{const item=await api("/api/classique/"+id+"/lancer",{});if(!alive||rev!==revision)return;
      verifie="";parent=id;await afficher(item);status.textContent="Résultat conservé dans le cahier et l’historique des protocoles.";}
    finally{if(alive)launch.disabled=!verifie;}
  }));launch.className="primary";launch.disabled=true;
  async function preparation(action){
    if(action==="verifier"&&!hyp.value.trim())throw Error("Écrivez votre hypothèse ou votre objectif exploratoire avant la vérification.");
    invalider();const rev=revision;status.textContent=action==="verifier"?"Vérification des entrées…":"Sauvegarde…";
    const item=await api("/api/classique/preparer/"+action,config());if(!alive||rev!==revision)return;
    parent=item.id;
    if(action==="verifier"){verifie=item.id;launch.disabled=false;const b=item.bilan;
      status.textContent="Protocole vérifié · "+b.voies.length+" voie(s) · "+b.echantillons.join(" à ")+" échantillons (fin exclue). "+
        (b.effectifs?b.effectifs.map(e=>e.condition+" : "+e.essais+" essais").join(" · ")+" · "+b.exclusions.length+" exclus.":"")+
        (b.segments?" · "+b.segments+" segments.":"")+" Le calcul attend votre lancement.";}
    else status.textContent="Brouillon enregistré dans Expériences. Chaque sauvegarde crée une version.";
  }
  bar.className="actions";bar.append(bouton("Enregistrer le brouillon",handle(()=>preparation("brouillon"))),bouton("Vérifier le protocole",handle(()=>preparation("verifier"))),launch);
  grid.className="classique-grille";status.setAttribute("role","status");out.className="sortie";
  choices.append(el("summary","Voies de l’analyse et conditions"),label("Voies à analyser (sélection multiple)",channels),tous,utilisables,codeLabel);
  hyp.placeholder="Quelle question souhaitez-vous explorer sur cet enregistrement ?";
  const question=label("Ma question ou mon hypothèse",hyp);
  const aideQuestion=el("small","Axone conservera cette question avec le résultat. Vous pouvez la garder ou la modifier.");
  question.append(aideQuestion);aideQuestion.hidden=true;
  form.append(question,label("Instrument",type),help,label("Titre du protocole (facultatif)",title),choices,decisions,plage,grid,baseLabel,bar);
  form.oninput=invalider;form.onsubmit=e=>e.preventDefault();
  root.replaceChildren(form,status,out);actualiser();
  const options={responsive:true,displaylogo:false,toImageButtonOptions:{format:"png",filename:"axone-eeg"}};
  async function afficher(item,periode){
    stopper();out.replaceChildren();if(!item.resultat)return;
    const r=item.resultat;out.append(el("h3",item.titre));
    out.append(bouton("Exporter paramètres et données JSON",()=>download("mesure-"+item.id+".json",JSON.stringify(item,null,2),"application/json")));
    if(r.effectifs)out.append(el("p",r.effectifs.map(e=>e.condition+" · "+e.essais+" essais").join(" / ")+" · "+r.exclusions.length+" exclus"));
    if(r.type==="motifs"){
      const voir=n=>{viewer.pause();viewer.seek(n);};
      out.append(bouton("Revoir le passage de référence",()=>voir(r.echantillons[0])),
        el("p",r.comparaisons+" fenêtres comparées · pas "+(r.pas/m.fs).toFixed(3)+" s."));
      if(!r.passages.length)out.append(el("p","Aucun autre passage exploitable dans cette zone."));
      for(const row of r.passages)out.append(bouton((row.debut/m.fs).toFixed(3)+" s · corrélation "+row.coefficient.toFixed(3),()=>voir(row.debut)));
      return;
    }
    if(r.type==="table"){
      out.append(el("p",r.signalements.length+" fenêtres-voies signalées sur "+r.fenetres_voies+"."));
      if(r.signalements.length)out.append(bouton("Préparer une analyse avec ces signalements",()=>{
        chargerSignalements(item);parent=item.id;type.value="evoque";changerMode();decisions.open=true;
        choices.open=true;title.value="Réponse évoquée après inspection";hyp.value="";out.replaceChildren();decisions.scrollIntoView();
      }));
      const t=el("table");for(const a of r.signalements.slice(0,250)){const tr=t.insertRow();tr.insertCell().append(bouton((a.debut/m.fs).toFixed(3)+" s",()=>{viewer.pause();viewer.seek(a.debut);}));tr.insertCell().textContent=a.voie;tr.insertCell().textContent=a.motif;}
      out.append(t);if(r.signalements.length>250)out.append(el("small","250 lignes affichées. L’export contient la liste complète."));return;
    }
    const graph=el("div");graph.className="graphe";out.append(graph);
    const P=await plotly();if(!alive||!graph.isConnected)return;
    const layout={margin:{l:70,r:20,t:24,b:64},paper_bgcolor:"#fafbf6",plot_bgcolor:"#fafbf6",legend:{orientation:"h"}};
    if(r.type==="courbes"){
      const traces=r.series.map(s=>({type:"scatter",mode:"lines",name:s.nom,x:s.x,y:s.y}));
      const deuxConditions=item.instrument==="evoque"&&r.voies?.length===1&&r.series.length===2;
      if(deuxConditions){
        const [a,b]=traces;
        a.customdata=a.x.map((t,i)=>t===b.x[i]&&Number.isFinite(a.y[i])&&Number.isFinite(b.y[i])?a.y[i]-b.y[i]:null);
        a.hovertemplate="%{y:.2f} µV · écart avec la deuxième courbe à cet instant %{customdata:+.2f} µV";
        b.hovertemplate="%{y:.2f} µV";
      }
      if(r.series.length===1 && r.series[0].ecart_type){
        const s=r.series[0],upper=s.y.map((y,i)=>y+s.ecart_type[i]),lower=s.y.map((y,i)=>y-s.ecart_type[i]);
        traces.unshift({x:[...s.x,...[...s.x].reverse()],y:[...upper,...lower.reverse()],fill:"toself",line:{width:0},fillcolor:"rgba(26,104,75,.15)",name:"± 1 écart-type",hoverinfo:"skip"});}
      if(item.instrument==="evoque")layout.hovermode="x unified";
      await P.newPlot(graph,traces,{...layout,xaxis:{title:{text:r.x}},yaxis:{title:{text:r.y}}},options);
      if(!alive||!graph.isConnected)return;
      const valeurs=el("details");valeurs.append(el("summary","Valeurs moyennes sur toute la fenêtre"));
      for(const s of r.series){
        if(s.puissance_uv2!=null||s.moyenne_uv!=null)(deuxConditions?valeurs:out).append(el("small",s.nom+" · "+(s.puissance_uv2!=null?s.puissance_uv2.toPrecision(4)+" µV²":s.moyenne_uv.toPrecision(4)+" µV")+"   "));
      }
      if(deuxConditions){
        if(valeurs.childElementCount>1)out.append(valeurs);
        await lectureEvoquee(item,periode,graph,P,m.provenance);
      }else if(item.instrument==="evoque"&&r.series.length){
        const texte=el("section");texte.className="interpretation-eeg";
        texte.append(el("h4","Ce que montre ton résultat"),el("p","Chaque courbe suit la tension moyenne d’une électrode pour une condition. Les essais sont alignés à 0 ms sur leur marqueur. Un pic indique à quel moment cette moyenne monte ou descend."));
        if(r.series.length===1&&r.series[0].ecart_type)texte.append(el("p","La bande autour de la ligne montre la dispersion entre les essais. Plus elle est large, plus les réponses individuelles varient à cet instant."));
        out.append(texte);
      }
    }else if(r.type==="carte"){
      await P.newPlot(graph,[{type:"heatmap",x:r.x,y:r.y,z:r.z,colorscale:"Viridis",colorbar:{title:{text:r.unite}},hoverongaps:false}],
        {...layout,xaxis:{title:{text:"Temps dans la séance (s)"}},yaxis:{title:{text:"Fréquence (Hz)"}}},options);
    }else{
      const range=el("input"),instant=el("output");range.type="range";range.min=0;range.max=r.cartes.length-1;range.value=0;
      const go=i=>{viewer.pause();viewer.seek(r.samples[i]);};
      const jouer=bouton("Lire les cartes",()=>{if(timer){clearInterval(timer);timer=null;jouer.textContent="Lire les cartes";return;}
        let i=Number(range.value);if(i===r.samples.length-1)i=0;go(i);jouer.textContent="Pause";timer=setInterval(()=>{
          if(!panel.open||++i>=r.samples.length){clearInterval(timer);timer=null;jouer.textContent="Lire les cartes";return;}go(i);
        },Math.max(40,item.config.pas_ms));});
      range.oninput=()=>go(+range.value);out.append(label("Instant sur la carte",range),instant,jouer);
      await P.newPlot(graph,[{type:"heatmap",x:r.grille,y:r.grille,z:r.cartes[0],zmin:-r.limite,zmax:r.limite,colorscale:"RdBu",reversescale:true,colorbar:{title:{text:"µV"}},hoverongaps:false},
        {type:"scatter",mode:"markers",x:r.xy.map(p=>p[0]),y:r.xy.map(p=>p[1]),text:r.voies,marker:{color:"#253630",size:5},name:"Capteurs"}],
        {...layout,xaxis:{title:{text:"Gauche → droite"},showticklabels:false},yaxis:{title:{text:"Arrière → avant"},scaleanchor:"x",showticklabels:false}},options);
      let precedent=-1;topo=n=>{const i=Math.max(0,Math.min(r.samples.length-1,Math.floor((n-r.samples[0])/(r.samples[1]-r.samples[0]||1))));
        if(precedent!==i){precedent=i;range.value=i;instant.textContent=(r.samples[i]/m.fs).toFixed(4)+" s";P.restyle(graph,{z:[r.cartes[i]]},[0]);}};
      go(0);
    }
  }
  const sync=e=>{if(topo)topo(e.detail);};document.addEventListener("axone-instant",sync);
  return {ouvrir(){panel.open=true;panel.scrollIntoView({block:"start"});},
    proposer(k,params){
      type.value=k;changerMode();choices.open=true;
      hyp.value=(params.get("question")?.trim()||questionProposee(k)).slice(0,hyp.maxLength);
      aideQuestion.hidden=false;
      const absents=[];
      if(k==="evoque"){
        for(const [cle,select] of [["voie",channels],["condition",codes]]){
          const demandes=params.getAll(cle);
          if(!demandes.length)continue;
          const options=[...select.options];
          const manquants=demandes.filter(nom=>!options.some(o=>o.text===nom));
          absents.push(...manquants);
          for(const o of options)o.selected=!manquants.length&&demandes.includes(o.text);
        }
      }
      this.ouvrir();
      if(absents.length)status.textContent="Libellés introuvables dans cette séance : "+absents.join(", ")+". Vérifiez les voies et les conditions.";
      else if(k==="motif")status.textContent="La question est reprise. Choisissez le passage de référence et la zone à explorer.";
      else if(params.has("voie")&&params.has("condition"))status.textContent="La question, la voie et les conditions du lien sont en place. Cliquez sur « Vérifier le protocole » pour voir le nombre d’essais retenus.";
      else status.textContent="La question est reprise et reste modifiable. Vérifiez les voies, les conditions et la fenêtre autour du marqueur.";
    },
    depuisNote(n){observation=n.id;inputs.debut.value=n.debut/m.fs;inputs.fin.value=n.fin/m.fs;title.value=n.brouillon?.titre||"Mesure du passage";
      hyp.value=n.brouillon?.hypothese||"";lier(n.brouillon?.canaux||[]);if(n.brouillon?.portee==="evenement"&&n.evenement){
        type.value="evoque";changerMode();inputs.avant.value=(n.debut-n.evenement.sample)*1000/m.fs;inputs.apres.value=(n.fin-n.evenement.sample)*1000/m.fs;
        for(const o of codes.options)o.selected=+o.value===n.evenement.code;}this.ouvrir();},
    async restaurer(item,periode){const c=item.config;title.value=c.titre;hyp.value=c.hypothese;type.value=c.instrument;base.checked=c.baseline;
      for(const k of Object.keys(inputs))if(c[k]!=null)inputs[k].value=c[k];lier(c.canaux);
      for(const o of codes.options)o.selected=c.codes.includes(+o.value);
      if(c.detection)chargerSignalements(await api("/api/classique/"+c.detection),c.signalements);
      observation=c.observation;parent=item.id;actualiser();this.ouvrir();await afficher(item,periode);
      if(alive&&item.etat==="Terminé"&&item.instrument==="evoque")out.scrollIntoView({block:"start"});
      if(item.etat==="Vérifié"){verifie=item.id;launch.disabled=false;}
      status.textContent=item.etat+" · "+item.date;},
    fermer(){alive=false;stopper();document.removeEventListener("axone-instant",sync);}};
}
