import {csv,download,png} from "./eeg-mesures.js";

export const el=(tag,text="")=>{const n=document.createElement(tag);n.textContent=text;return n;};
export const pct=n=>(100*n).toLocaleString("fr-FR",{minimumFractionDigits:1,maximumFractionDigits:1})+" %";
const methodNames={observe_signal:"EEG simple",observe_tiny:"Tiny",permute_signal:"EEG simple · étiquettes mélangées",permute_tiny:"Tiny · étiquettes mélangées"};
const average=a=>a.reduce((s,n)=>s+n,0)/a.length;
const btn=(name,action)=>{const b=el("button",name);b.type="button";b.onclick=action;return b;};
function table(headers,rows){
  const t=el("table"),tr=el("tr");tr.append(...headers.map(h=>el("th",h)));t.createTHead().append(tr);
  const body=t.createTBody();for(const row of rows){const line=body.insertRow();for(const v of row)line.insertCell().append(v instanceof Node?v:document.createTextNode(String(v)));}return t;
}
function csvFile(name,rows){download(name+".csv","\uFEFF"+csv(rows),"text/csv;charset=utf-8");}
function profile(r){
  const canvas=el("canvas"),x0=104,y0=68,cw=65,rh=17;
  canvas.width=Math.max(570,x0+cw*r.bins.length+20);canvas.height=y0+rh*r.canaux.length+8;
  canvas.setAttribute("aria-label","Réussite équilibrée en fonction de l’électrode et de la fenêtre temporelle");
  const ctx=canvas.getContext("2d");ctx.fillStyle="#fafbf5";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.font="bold 14px sans-serif";ctx.fillStyle="#243e31";ctx.fillText("Décodage par capteur · "+r.source+" · "+r.config.question,8,18);
  ctx.font="12px sans-serif";ctx.fillText("Début de tranche (ms) · hasard "+pct(1/r.codes.length)+" · valeurs en %",8,36);
  for(const [j,t] of r.bins.entries())ctx.fillText(String(t),x0+cw*j+6,y0-7);
  for(const [i,row] of r.carte.entries()){
    ctx.fillStyle="#23382c";ctx.fillText(r.canaux[i],8,y0+i*rh+13);
    for(const [j,v] of row.entries()){
      const x=x0+j*cw,y=y0+i*rh;
      ctx.fillStyle="hsl(146 28% "+(97-65*v)+"%)";ctx.fillRect(x,y,cw-1,rh-1);
      ctx.fillStyle=v>.65?"white":"#20352a";ctx.fillText((100*v).toFixed(1).replace(".",","),x+6,y+13);
    }
  }return canvas;
}
export function resultat(r,container,handlers){
  const cfg=r.config;container.replaceChildren(el("h3",cfg.hypothese));
  const stem=r.source+"-"+r.id;
  const name=c=>r.classes[r.codes.indexOf(c)]??String(c);
  container.append(el("p",r.source+" · "+cfg.question+" · ["+cfg.fenetre.join(", ")+"[ ms · "+r.canaux.length+" électrodes · "+r.predictions.length+" essais retenus · "+r.exclusions.length+" exclus · "+new Date(r.date).toLocaleString("fr-FR")));
  container.append(table(["Méthode","Réussite moyenne par classe","Moyenne des cinq accuracies","Plis 1 à 5"],
    Object.entries(r.scores).map(([k,s])=>[methodNames[k],pct(s.equilibre),pct(average(s.accuracies)),s.accuracies.map(pct).join(" / ")])));
  const controls=el("div");controls.className="line";
  controls.append(btn("Dupliquer · un facteur",()=>handlers.duplicate(r)),
    btn("Résultat complet JSON",()=>download(stem+".json",JSON.stringify(r,null,2),"application/json")),
    btn("Essais et prédictions CSV",()=>{const cols=Object.keys(r.predictions[0]);csvFile(stem+"-essais",[[...cols],...r.predictions.map(p=>cols.map(c=>p[c]))]);}));
  if(cfg.codes){
    const delta=100*(average(r.scores.observe_tiny.accuracies)-average(r.scores.observe_signal.accuracies));
    container.append(el("p","Différence Tiny moins EEG simple sur les cinq blocs : "+delta.toLocaleString("fr-FR",{maximumFractionDigits:2})+" points. Cette comparaison porte sur la séance sélectionnée."),
      el("p",r.positions_estimees?.length?"Positions standard estimées : "+r.positions_estimees.join(", "):"Positions issues de l’acquisition."));
  }
  container.append(controls,el("h3","Confusions entre conditions"),el("p","Chaque ligne représente la condition enregistrée et chaque colonne la réponse prédite. La diagonale compte les réponses justes."));
  const matrices=el("div");matrices.className="matrix-grid";
  for(const k of ["observe_signal","observe_tiny"]){
    const box=el("div"),rows=r.scores[k].confusion.map((row,i)=>[r.classes[i],...row]);
    const t=table(["Présenté ↓ / prédit →",...r.classes],rows);
    [...t.tBodies[0].rows].forEach((row,i)=>row.cells[i+1].className="diag");
    box.append(el("h4",methodNames[k]),t,btn("Matrice CSV",()=>csvFile(stem+"-"+k,[["présenté / prédit",...r.classes],...rows])));matrices.append(box);
  }
  container.append(matrices);
  const errors=el("details"),miss=r.predictions.filter(p=>p.vrai!==p.observe_signal||p.vrai!==p.observe_tiny);
  errors.append(el("summary","Examiner les "+miss.length+" essais où au moins un décodeur se trompe"));
  errors.append(table(["Bloc","Échantillon relatif","Présenté","EEG simple","Tiny"],miss.map(p=>[p.lot+1,btn(String(p.sample),()=>handlers.seek(r,p.sample)),name(p.vrai),name(p.observe_signal),name(p.observe_tiny)])));
  container.append(errors,el("h3","Quand et où le signal distingue-t-il les stimulations ?"),
    el("p","Chaque case est la réussite moyenne par classe d’un décodeur utilisant seulement la tension moyenne d’une électrode sur une tranche de 50 ms au plus. Les cinq blocs sont testés à tour de rôle. Les cases élevées indiquent une piste à vérifier sur de nouvelles données."));
  const map=profile(r),wrap=el("div");wrap.id="map-wrap";wrap.append(map);container.append(wrap,
    btn("Carte PNG",()=>png(map,stem+"-carte")),
    btn("Carte CSV",()=>csvFile(stem+"-carte",[["électrode / début (ms)",...r.bins],...r.carte.map((row,i)=>[r.canaux[i],...row])])));
  const details=el("details");
  details.append(el("summary","Provenance, électrodes et exclusions"),el("p","Participant · "+r.participant+" | SHA-256 du FIF · "+r.sha256),
    el("p","Électrodes · "+r.canaux.join(", ")),el("p","Graine · "+r.graine+" | Tiny · "+r.revision+" | Complément à droite · "+r.remplissage+" points"),
    el("p",r.exclusions.length?r.exclusions.map(e=>e.sample+" · "+e.raison).join(" ; "):"Tous les essais de la question ont été conservés."));
  if(r.parent)details.append(btn("Ouvrir l’expérience d’origine",()=>handlers.open(r.parent)));
  container.append(details);
}

export function comparer(base,others,container){
  container.replaceChildren();if(!others.length)return;
  const rows=[base,...others].map(r=>[r.config.hypothese,r.config.question,r.config.fenetre.join(" à ")+" ms",r.canaux.length,r.predictions.length,pct(r.scores.observe_signal.equilibre),pct(r.scores.observe_tiny.equilibre)]);
  container.append(table(["Hypothèse","Question","Fenêtre","Capteurs","Essais","EEG simple","Tiny"],rows));
  for(const other of others){
    if(other.sha256!==base.sha256||String(other.codes)!==String(base.codes)){
      container.append(el("p","« "+other.config.hypothese+" » utilise une autre acquisition ou d’autres classes. Les taux décrivent des tâches distinctes."));continue;
    }
    const bySample=new Map(other.predictions.map(p=>[p.sample,p]));
    const shared=base.predictions.filter(p=>{const q=bySample.get(p.sample);return q&&q.lot===p.lot&&q.vrai===p.vrai;});
    if(!base.codes.every(c=>shared.some(p=>p.vrai===c)))continue;
    const diffs=["observe_signal","observe_tiny"].map(method=>average(base.codes.map(c=>{
      const group=shared.filter(p=>p.vrai===c);
      return average(group.map(p=>Number(bySample.get(p.sample)[method]===c)-Number(p[method]===c)));
    })));
    container.append(el("p","« "+other.config.hypothese+" » moins l’expérience ouverte, sur "+shared.length+" essais communs testés dans les mêmes blocs · EEG simple "+(100*diffs[0]).toFixed(1)+" points · Tiny "+(100*diffs[1]).toFixed(1)+" points."));
  }
}
