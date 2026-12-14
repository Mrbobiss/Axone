import {lecteurBlocs,multicanal} from "./eeg-multicanal.js";
import {noterPassage,selectionPointeur} from "./eeg-passage.js";

const $=id=>document.getElementById(id);
const fmt=(n,d=2)=>n.toLocaleString("fr-FR",{maximumFractionDigits:d});
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const colour=(v,limit)=>{
  const t=clamp(Math.abs(v)/limit,0,1),base=v<0?[20,111,160]:[185,72,37];
  return "rgb("+base.map((c,i)=>Math.round([237,239,222][i]*(1-t)+c*t)).join(",")+")";
};
export async function download(name,content,type,button=document.activeElement){
  const notice=document.createElement("p");notice.className="export-info";notice.setAttribute("role","status");
  if(button?.tagName==="BUTTON")button.after(notice);else $("status").after(notice);
  notice.textContent="Enregistrement de l’export…";
  try{
    const res=await fetch("/api/eeg/atelier/export?"+new URLSearchParams({nom:name}),{
      method:"POST",body:content instanceof Blob?content:new Blob([content],{type})});
    if(!res.ok)throw Error("Échec de l’export ("+res.status+").");
    const file=await res.json(),link=document.createElement("a");link.href=file.url;link.download=name;
    link.textContent="Télécharger "+name;
    notice.replaceChildren(link,document.createElement("br"),"Copie locale · stockage-local/eeg/exports/"+file.nom);
  }catch(e){notice.textContent=e.message;}
}
export function png(canvas,name){
  const button=document.activeElement;
  canvas.toBlob(blob=>{if(blob)download(name+".png",blob,"image/png",button);},"image/png");
}
export function csv(rows){return rows.map(row=>row.map(v=>'"'+String(v??"").replaceAll('"','""')+'"').join(",")).join("\r\n");}

export function mesures(m,skin,onSelection,isLocked,onError){
  const head=$("head"),wave=$("wave"),clock=$("timeline"),bg=document.createElement("canvas");
  bg.width=head.width;bg.height=head.height;
  const h=head.getContext("2d"),w=wave.getContext("2d"),timeline=clock.getContext("2d");
  let sample=m.evenements[0]?.sample||0,probe=0,selected=new Set(),angle=.45,pitch=.32,drag,projected=[],sequence=0;
  let playing=false,raf=0,anchor=0,startTime=0,disposed=false,block=-1,values,loading=-1;
  const span=Math.round(m.fs*2), channels=m.canaux.length;
  const lecteur=lecteurBlocs(m,span), affiches=new Set();
  let passage;
  const multi=multicanal(m,lecteur,{bornes:()=>passage?.bornes(),intervalle:(a,b)=>passage.definir(a,b),aller(n,i){pause();if(i!==undefined)changeProbe(i);seek(n);},
    lecture:()=>basculerLecture(),pause,csv:exporterCSV,png});
  passage=noterPassage(m,{pause,instant:()=>sample,dessiner(){if(!wave.hidden)paintWave();multi.montrerPassage();},
    vue:()=>({mode:wave.hidden?"multi":"individuel", voies:wave.hidden?multi.voies():[probe], sonde:probe,
      debut_vue:wave.hidden?multi.fenetre():Math.max(block,0),echelle:+$("scale").value,
      duree:+$("multi-duration").value,gain:+$("multi-gain").value,centrer:$("multi-center").checked})},onError);
  const labels={...m.autres,...m.classes};
  const center=skin?skin.mm.reduce((acc,p)=>acc.map((v,i)=>v+p[i]/skin.mm.length),[0,0,0]):[0,0,45];
  const extent=Math.max(100,...(skin?.mm||m.mm).filter(Boolean).map(p=>Math.hypot(...p.map((v,i)=>v-center[i]))));
  const factor=175/extent;
  function proj(p){
    const [x,y,z]=p.map((v,i)=>v-center[i]), a=Math.cos(angle),b=Math.sin(angle),c=Math.cos(pitch),s=Math.sin(pitch);
    const depth=b*x+a*y;
    return [320+factor*(-a*x+b*y),207-factor*(z*c-depth*s),depth*c+z*s];
  }
  function geometry(){
    const ctx=bg.getContext("2d");ctx.clearRect(0,0,bg.width,bg.height);
    if(skin){
      const ps=skin.mm.map(proj);
      const faces=skin.triangles.map(([i,j,k])=>[ps[i],ps[j],ps[k]]);
      faces.sort((a,b)=>(a[0][2]+a[1][2]+a[2][2])-(b[0][2]+b[1][2]+b[2][2]));
      for(const [a,b,c] of faces){
        const u=b.map((v,i)=>v-a[i]),v=c.map((n,i)=>n-a[i]);
        const nx=u[1]*v[2]-u[2]*v[1],ny=u[2]*v[0]-u[0]*v[2],nz=u[0]*v[1]-u[1]*v[0];
        const shade=clamp((-.35*nx-.5*ny+.72*nz)*Math.sign(nz)/(Math.hypot(nx,ny,nz)||1),0,1);
        ctx.fillStyle=ctx.strokeStyle="rgb("+[160,174,157].map(n=>Math.round(n+65*shade)).join(",")+")";
        ctx.lineWidth=.65;ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineTo(c[0],c[1]);ctx.closePath();ctx.fill();ctx.stroke();
      }
    }
    projected=m.mm.flatMap((p,i)=>p?[{p:proj(p),i}]:[]).filter(o=>o.p[2]>-2).sort((a,b)=>a.p[2]-b.p[2]);
    // Les repères anatomiques restent dans le même système de coordonnées que les capteurs.
    ctx.font="15px sans-serif";ctx.fillStyle="#426854";
    for(const [text,xyz] of [["D",[120,0,30]],["G",[-120,0,30]],["Nez",[0,122,15]]]){
      const [x,y]=proj(xyz);ctx.fillText(text,x,y);
    }
    paintHead();
  }
  function value(i){return block>=0 && values && sample>=block && sample<block+values.length/channels?values[(sample-block)*channels+i]:null;}
  function paintHead(){
    const limit=Number($("scale").value);
    h.clearRect(0,0,head.width,head.height);h.drawImage(bg,0,0);
    for(const {p:[x,y],i} of projected){
      const v=value(i);
      h.beginPath();h.arc(x,y,i===probe?6.4:5,0,Math.PI*2);
      h.fillStyle=v!==null?colour(v,limit):"#a6afa7";h.fill();
      h.strokeStyle=i===probe?"#0e3525":"#58675b";h.lineWidth=i===probe?2:1;h.stroke();
      if(affiches.has(i)){h.beginPath();h.arc(x,y,9,0,Math.PI*2);h.strokeStyle="#114c39";h.lineWidth=2;h.stroke();}
    }
    $("legend").textContent="−"+limit+" µV   ·   0   ·   +"+limit+" µV";
  }
  function paintWave(){
    w.clearRect(0,0,wave.width,wave.height);
    if(value(probe)===null)return;
    const length=values.length/channels,limit=Number($("scale").value), x=i=>52+(i-block)/Math.max(1,length-1)*610;
    const b=passage?.bornes();
    if(b&&b[0]<block+length&&b[1]>block){
      const left=x(Math.max(b[0],block)),right=x(Math.min(b[1],block+length-1));
      w.fillStyle="rgb(24 125 96 / .16)";w.fillRect(left,24,Math.max(1,right-left),153);
    }
    const y=v=>100-clamp(v/limit,-1,1)*74;
    w.font="13px sans-serif";w.fillStyle="#426854";w.strokeStyle="#d4ded2";w.lineWidth=1;
    for(const tick of [-limit,0,limit]){w.fillText(tick+" µV",1,y(tick)+4);w.beginPath();w.moveTo(52,y(tick));w.lineTo(662,y(tick));w.stroke();}
    for(const e of m.evenements.filter(e=>e.sample>=block && e.sample<block+length)){
      const xx=x(e.sample);w.strokeStyle="#b88545";w.beginPath();w.moveTo(xx,24);w.lineTo(xx,177);w.stroke();
      w.fillText(labels[e.code]||e.code,Math.min(xx+2,565),15);
    }
    w.strokeStyle="#226b53";w.lineWidth=1.5;w.beginPath();
    for(let i=0;i<length;i++){const xx=x(block+i),yy=y(values[i*channels+probe]);if(i===0)w.moveTo(xx,yy);else w.lineTo(xx,yy);}
    w.stroke();w.strokeStyle="#403937";w.beginPath();w.moveTo(x(sample),25);w.lineTo(x(sample),177);w.stroke();
    w.fillText(fmt(block/m.fs,3)+" s",52,204);w.fillText(fmt((block+length-1)/m.fs,3)+" s",600,204);
  }
  function paintClock(){
    timeline.clearRect(0,0,680,36);timeline.fillStyle="#ebeee4";timeline.fillRect(0,6,680,20);
    for(const e of m.evenements){
      timeline.fillStyle=m.stimuli.includes(e.code)?"#628876":"#b58a54";timeline.fillRect(e.sample/m.n*680,7,1,18);
    }
    timeline.fillStyle="#a44c2d";timeline.fillRect(sample/m.n*680,2,3,29);
  }
  function paint(){
    if(disposed)return;
    paintHead();if(!wave.hidden)paintWave();paintClock();$("time").value=String(sample);multi.position(sample);
    const v=value(probe);$("instant").textContent=fmt(sample/m.fs,4)+" s  ·  éch. "+(m.premier+sample)+"  ·  "+m.canaux[probe]+"  ·  "+(v===null?"…":fmt(v)+" µV");
    if($("instruments-classiques").open)document.dispatchEvent(new CustomEvent("axone-instant",{detail:sample}));
    const e=m.evenements.findLast(e=>e.sample<=sample);
    $("event").value=e?String(e.sample):"";
    $("marker").textContent=e?(labels[e.code]||"Code "+e.code)+" · marqueur à "+fmt(e.sample/m.fs,6)+" s · "+fmt((sample-e.sample)/m.fs*1000,1)+" ms depuis le marqueur.":"Avant le premier marqueur.";
  }
  async function seek(n){
    sample=clamp(Math.round(n),0,m.n-1);
    const wanted=Math.floor(sample/span)*span;
    if(wanted===block&&loading>=0){sequence++;loading=-1;}
    if(wanted!==block && loading!==wanted){
      const token=++sequence;loading=wanted;
      try{
        paint();
        const buf=await lecteur.lire(wanted);if(disposed||token!==sequence)return;
        values=buf;block=wanted;loading=-1;
      }catch(e){if(token===sequence&&!disposed){loading=-1;pause();onError(e.message);}return;}
    }
    paint();
  }
  function pause(){playing=false;cancelAnimationFrame(raf);$("play").textContent=$("multi-play").textContent="Lecture";}
  function tick(now){
    if(!playing||disposed)return;
    const n=anchor+((now-startTime)/1000)*m.fs*Number($("speed").value);
    seek(n);if(n>=m.n-1)pause();else raf=requestAnimationFrame(tick);
  }
  function setSelection(ids){
    selected=new Set(ids);
    for(const cb of $("channels").querySelectorAll("input"))cb.checked=selected.has(Number(cb.value));
    $("count").textContent=selected.size+" / "+channels+" électrodes";
    onSelection([...selected].sort((a,b)=>a-b));
  }
  function selectionAffichage(i){
    if(affiches.has(i))affiches.delete(i);else affiches.add(i);
    $("display-channels").querySelectorAll("input")[i].checked=affiches.has(i);
    $("display-summary").textContent="Électrodes à comparer · "+affiches.size;
    multi.choisir(affiches);changeProbe(i);
  }
  function vueMulticanal(oui){
    $("mode-multi").setAttribute("aria-pressed",String(oui));$("mode-individuel").setAttribute("aria-pressed",String(!oui));
    wave.hidden=$("wave-exports").hidden=oui;
    $("signal-title").textContent=oui?"Sonde et lecture":"Signal enregistré";
    passage.placer(oui);multi.activer(oui);paint();
  }
  $("mode-individuel").onclick=()=>vueMulticanal(false);
  $("mode-multi").onclick=$("voir-courbes").onclick=()=>{vueMulticanal(true);$("multi-panel").scrollIntoView({block:"start"});};
  $("retour-tete").onclick=()=>$("mode-multi").scrollIntoView({block:"start"});
  $("display-summary").textContent="Électrodes à comparer · 0";
  $("display-channels").replaceChildren(...m.canaux.map((nom,i)=>{
    const label=document.createElement("label"),cb=document.createElement("input");cb.type="checkbox";
    cb.onchange=()=>selectionAffichage(i);label.append(cb,nom);return label;
  }));
  $("multi-scope").value="all";
  $("frequence").textContent="À "+fmt(m.fs)+" hertz (Hz), on enregistre environ "+fmt(m.fs,0)+
    " mesures par seconde et par électrode, soit une mesure toutes les "+fmt(1000/m.fs,3)+" ms.";
  function changeProbe(i){probe=i;$("probe").value=String(i);paint();}
  function xy(ev,canvas){const r=canvas.getBoundingClientRect();return [(ev.clientX-r.left)*canvas.width/r.width,(ev.clientY-r.top)*canvas.height/r.height];}
  head.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY,a:angle,p:pitch,moved:false};head.setPointerCapture(e.pointerId);};
  head.onpointermove=e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>4){drag.moved=true;angle=drag.a+dx/110;pitch=clamp(drag.p+dy/120,-1.5,1.56);geometry();}};
  head.onpointercancel=()=>{drag=null;};
  head.onpointerup=e=>{
    if(drag&&!drag.moved){
      const [x,y]=xy(e,head);const p=projected.map(o=>({...o,d:Math.hypot(o.p[0]-x,o.p[1]-y)})).sort((a,b)=>a.d-b.d)[0];
      if(p&&p.d<11)selectionAffichage(p.i);
    }drag=null;
  };
  $("vue").onchange=()=>{[angle,pitch]=({oblique:[.45,.32],face:[0,.05],haut:[0,1.55],arriere:[Math.PI,.15],gauche:[-Math.PI/2,.12]})[$("vue").value];geometry();};
  $("scale").onchange=paint;
  $("probe").replaceChildren(...m.canaux.map((s,i)=>new Option(s,i)));$("probe").onchange=()=>changeProbe(+$("probe").value);
  $("channels").replaceChildren(...m.canaux.map((s,i)=>{const label=document.createElement("label"),cb=document.createElement("input");cb.type="checkbox";cb.value=i;
    if(m.mauvais.includes(s)){label.className="bad";label.title="Signalé mauvais à l’acquisition";}
    cb.onchange=()=>{if(isLocked()){cb.checked=selected.has(i);return;}if(cb.checked)selected.add(i);else selected.delete(i);setSelection(selected);};
    label.append(cb,s+(m.mauvais.includes(s)?" ⚑":""));return label;}));
  $("groups").onclick=e=>{
    const action=e.target.dataset.group;if(!action||isLocked())return;
    const ord=m.mm.filter(Boolean).map(p=>p[1]).sort((a,b)=>a-b),mid=ord[Math.floor(ord.length/2)];
    const ids=m.canaux.map((_,i)=>i).filter(i=>({tous:true,aucun:false,bons:!m.mauvais.includes(m.canaux[i]),
      gauche:m.mm[i]?.[0]<0,droite:m.mm[i]?.[0]>=0,avant:m.mm[i]?.[1]>=mid,arriere:m.mm[i]?.[1]<mid})[action]);
    setSelection(ids);
  };
  $("event").replaceChildren(...m.evenements.map(e=>new Option(fmt(e.sample/m.fs,4)+" s · "+(labels[e.code]||e.code),e.sample)));
  $("event").onchange=()=>{pause();seek(Number($("event").value));};
  $("time").max=m.n-1;$("time").oninput=()=>{pause();seek(+$("time").value);};
  clock.onclick=e=>{pause();seek(xy(e,clock)[0]/clock.width*(m.n-1));};
  function point(e){return value(probe)===null?null:block+Math.round(clamp((xy(e,wave)[0]-52)/610,0,1)*(values.length/channels-1));}
  selectionPointeur(wave,point,e=>{const n=point(e);if(n!==null)seek(n);},pause,passage.definir);
  $("moins").onclick=()=>{pause();seek(sample-1);};$("plus").onclick=()=>{pause();seek(sample+1);};
  function basculerLecture(){if(playing){pause();return;}playing=true;anchor=sample===m.n-1?0:sample;startTime=performance.now();$("play").textContent=$("multi-play").textContent="Pause";raf=requestAnimationFrame(tick);}
  $("play").onclick=basculerLecture;
  $("speed").onchange=()=>{anchor=sample;startTime=performance.now();};
  function snapshot(canvas,name,caption){
    if(value(probe)===null)return;
    const sheet=document.createElement("canvas");sheet.width=canvas.width;sheet.height=canvas.height+42;
    const ctx=sheet.getContext("2d");ctx.fillStyle="#fbfcf6";ctx.fillRect(0,0,sheet.width,sheet.height);ctx.drawImage(canvas,0,0);
    ctx.fillStyle="#294637";ctx.font="14px sans-serif";ctx.fillText(m.id+" · "+caption,10,canvas.height+18);
    ctx.fillText("Échantillon source "+(m.premier+sample)+" · "+fmt(sample/m.fs,4)+" s · échelle ±"+$("scale").value+" µV",10,canvas.height+36);
    png(sheet,name);
  }
  $("head-png").onclick=()=>snapshot(head,m.id+"-tete-ech-"+(m.premier+sample),"bleu négatif · rouge positif · anneau : sélection d’affichage");
  $("wave-png").onclick=()=>snapshot(wave,m.id+"-"+m.canaux[probe]+"-"+block,m.canaux[probe]);
  function exporterCSV(debut,donnees,inds,nom){
    const events=new Map(m.evenements.map(e=>[e.sample,e.code]));
    const rows=[["échantillon source","temps (s)","code marqueur",...inds.map(i=>m.canaux[i]+" (µV)")]];
    for(let j=0;j<donnees.length/channels;j++)rows.push([m.premier+debut+j,(debut+j)/m.fs,events.get(debut+j)??"",...inds.map(i=>donnees[j*channels+i])]);
    download(m.id+"-"+nom+"-"+debut+".csv",csv(rows),"text/csv;charset=utf-8");
  }
  $("wave-csv").onclick=()=>{if(value(probe)!==null)exporterCSV(block,values,[...new Set([...affiches,probe])].sort((a,b)=>a-b),"extrait");};
  geometry();setSelection(m.canaux.map((_,i)=>i).filter(i=>!m.mauvais.includes(m.canaux[i])));
  vueMulticanal($("mode-multi").getAttribute("aria-pressed")==="true");seek(sample);
  async function revoir(note){
    const v=note.vue;
    pause();changeProbe(v.sonde);$("scale").value=v.echelle;
    $("multi-gain").value=v.gain;$("multi-duration").value=v.duree;$("multi-center").checked=v.centrer;
    affiches.clear();
    if(v.mode==="multi"){
      for(const i of v.voies)affiches.add(i);
      multi.choisir(affiches);
      $("display-channels").querySelectorAll("input").forEach((cb,i)=>cb.checked=affiches.has(i));
      $("display-summary").textContent="Électrodes à comparer · "+affiches.size;
    }
    vueMulticanal(v.mode==="multi");passage.definir(note.debut,note.fin);await seek(note.debut);
    if(v.mode==="multi" && note.debut>=v.debut_vue && note.debut<v.debut_vue+Math.round(v.duree*m.fs))await multi.recaler(v.debut_vue);
    $("passage").scrollIntoView({block:"nearest"});
  }
  return {setSelection,seek,pause,revoir,passage:passage.bornes,dispose(){disposed=true;pause();passage.fermer();sequence++;multi.fermer();lecteur.fermer();}};
}
