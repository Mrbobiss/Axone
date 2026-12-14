import {models, samples} from "./catalogue.js";

export async function api(url, data) {
  const response = await fetch(url,data===undefined?{}:{method:"POST",
    headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  if (!response.ok) {
    const error=await response.json().catch(()=>({}));
    throw Error(typeof error.detail==="string"?error.detail:"Le laboratoire local ne peut pas accéder au dossier.");
  }
  return response.json();
}
let gel;
export async function getRecord(id){
  const d=samples.find(x=>x.id===id);
  if(!d)return api("/api/experiences/"+encodeURIComponent(id));
  let params;
  if(d.model==="hh")params={area:1600,sodium:120,potassium:36,leak:.3,capacitance:1,eNa:50,eK:-77};
  else if(d.model==="atelier-hh")params={sodium:120};
  else if(d.model==="passif-calibre"){
    gel ||= api("validation-passive/resultats/gel.json");const f=(await gel).fits[0];
    params={cm:f.params[1],leak:f.params[0],ra:f.ra};
  }else params={cm:1,leak:.1,ra:150};
  return {...d,schema:1,params:{...params,...d.params},instruments:d.model==="hh"?{window:"all"}:{
    a:0,b:d.model.startsWith("atelier-")?0:282,selected:0,mode:"anatomie"},
    solver:{engine:d.model==="hh"?"HH-1.1":"NEURON 9.0.2",reference:"passif-464212183-v1.0",initialMv:-65}};
}
let sources;
function script(src) {
  return new Promise((ok,fail)=>{const s=document.createElement("script");s.src=src;s.onload=ok;s.onerror=()=>fail(Error("Fichier scientifique indisponible."));document.head.append(s)});
}
async function hhReference() {
  sources ||= Promise.all([script("donnees/cellule.js"),script("modele.js")]);
  await sources;
  const sweep=Cellule.sweeps.find(s=>s.id===30),run=Laboratoire.run(sweep);
  return {dt:1000/sweep.rate,t0:-1000*sweep.on/sweep.rate,complete:true,engine:Laboratoire.version+" · recalcul de référence",
    series:[{label:"Cellule Allen · soma",kind:"mesure",site:0,mv:sweep.voltage},
    {label:"Modèle HH · membrane",kind:"simulation",site:0,mv:Array.from(run.trace)}]};
}
export async function results(d) {
  if(Object.hasOwn(d,"result")) return d.result;
  if(d.reference==="dendrites") return api("app/temoin-dendrites.json");
  if(d.reference!==undefined) return api("/api/reference/"+d.reference);
  if(d.id==="allen") return hhReference();
  return null;
}
export function stimulus(d) {
  if(d.model==="hh"){
    const amps={22:-50,27:50,28:70,30:110,35:210};
    return {pa:amps[d.protocol.sweep],duration:1000,site:0,delay:100,after:100,allen:d.protocol.sweep};
  }
  return d.protocol;
}
export function description(d) {
  const p=stimulus(d);
  return models[d.model]+" · "+(p.pa>0?"+":"")+p.pa+" pA · "+p.duration+" ms · "+(p.site===0?"soma":"site "+(p.site+1));
}
export function compatible(a,b){
  const x=stimulus(a),y=stimulus(b);
  return x.pa===y.pa && x.duration===y.duration && x.site===y.site && x.delay===y.delay && x.after===y.after &&
    (a.swc||null)===(b.swc||null) && (!(x.allen && y.allen)||x.allen===y.allen);
}
let plotting;
export async function plot(el,sets) {
  plotting ||= script("/plotly.js");
  await plotting;
  if(!el.isConnected)return;
  const colors=["#227753","#c16939","#665aa0","#33769a","#95682a","#905972"];
  const traces=[];
  for(const [name,r] of sets){
    for(const sig of r.series){
      traces.push({name:(name?name+" · ":"")+sig.label,x:sig.mv.map((_,i)=>r.t0+i*r.dt),y:sig.mv,
        type:"scatter",mode:"lines",line:{width:1.55,color:colors[traces.length%colors.length],
          dash:sig.kind==="mesure"?"dot":"solid"}});
    }
  }
  return Plotly.newPlot(el,traces,{margin:{l:55,r:12,t:12,b:78},paper_bgcolor:"rgba(0,0,0,0)",plot_bgcolor:"#f3f6ed",
    xaxis:{title:{text:"Temps depuis le début du palier (ms)"}},yaxis:{title:{text:"Tension (mV)"}},
    legend:{orientation:"h",y:-.3},hovermode:"x unified",font:{size:11,color:"#274b38"}},{displayModeBar:false,responsive:true});
}
