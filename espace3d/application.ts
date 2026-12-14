import 'zone.js';
import '@angular/compiler';
import {AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, enableProdMode} from '@angular/core';
import {CommonModule} from '@angular/common';
import {bootstrapApplication} from '@angular/platform-browser';
import template from './etabli.html';
import {Focus, GeometryData, Interior, region, VueNeurone} from './scene';
import {Style} from './anatomie';
import {roles} from './organites';

declare const Plotly: any;
const DEFAULT_NAME='Allen · 464212183';
const number=(n:number,d=2)=>n.toLocaleString('fr-FR',{maximumFractionDigits:d});

@Component({selector:'axone-app',standalone:true,imports:[CommonModule],template})
class Etabli implements AfterViewInit, OnDestroy {
  @ViewChild('viewport') viewport!:ElementRef<HTMLElement>;
  @ViewChild('chart') chart!:ElementRef<HTMLElement>;
  @ViewChild('atlas') atlas!:ElementRef<HTMLElement>;
  geo?:GeometryData;
  style:Style='anatomique'; view:Focus='soma'; inside:Interior='surface';
  legends=true; panels=true; isolated=false; planeOffset=0; organelle=''; expanded=false;
  readonly roles=roles; readonly structures=Object.keys(roles);
  readonly views:{key:Focus;name:string}[]=[{key:'entier',name:'Neurone entier'},{key:'soma',name:'Soma'},
    {key:'jonction',name:'Jonction'},{key:'branche',name:'Branche'},{key:'membrane',name:'Membrane'}];
  readonly titles:Record<Focus,string>={entier:'Neurone entier',soma:'Corps cellulaire',jonction:'Jonction soma–dendrite',
    branche:'Branche sélectionnée',membrane:'Surface membranaire'};
  get internalAvailable(){return !this.teaching && !!this.scene?.supportsInside;}
  get dimensions(){return this.scene?.info(this.selected);}
  available(view:Focus){return !!this.geo && (view==='soma'?this.scene?.hasSoma:view==='jonction'?this.scene?.hasJunction:
    view==='branche'?this.scene?.hasBranch:true);}
  setStyle(style:Style){
    this.style=style;this.inside='surface';this.organelle='';
    this.scene?.setStyle(style);this.scene?.setInterior('surface');
  }
  setView(f:Focus){if(!this.geo)return;
    if(this.isolated && f!=='membrane'){this.isolated=false;this.scene?.isolate(false,this.selected);}
    if(f==='entier' && this.inside!=='surface')this.setInside('surface');
    const id=this.scene?.targetId(f,this.selected)??this.selected;
    if(id>=0 && id!==this.selected)this.choose(id);
    this.scene?.focus(f,this.selected);
  }
  setInside(v:Interior){
    this.inside=v;this.organelle='';this.planeOffset=0;
    if(v!=='surface'){this.isolated=false;this.scene?.isolate(false,this.selected);}
    this.scene?.setInterior(v,this.planeOffset);
    if(v!=='surface')this.setView('soma');
  }
  cut(value:number){this.planeOffset=value;this.scene?.setInterior(this.inside,value);}
  toggleIsolation(){
    this.isolated=!this.isolated;
    if(this.isolated && this.inside!=='surface')this.setInside('surface');
    this.scene?.isolate(this.isolated,this.selected);
    if(this.isolated)this.scene?.focus(this.selectedMeta?.type===1?'soma':'branche',this.selected);
  }
  toggleLegend(){this.legends=!this.legends;this.scene?.legend(this.legends);}
  private fullscreenChange=()=>{this.expanded=!!document.fullscreenElement;};
  async full(){
    try{if(document.fullscreenElement)await document.exitFullscreen();else await this.atlas.nativeElement.requestFullscreen();}
    catch{this.panels=false;this.status='Vue agrandie dans l’établi.';}
  }
  mode='anatomie'; selected=0; typeFilter=''; probeA=0; probeB=0;
  site=0; pa=20; duration=35; appliedSite=0; appliedPa=20; appliedDuration=35;
  step=.25; end=320; index=0; frames:Float32Array[]=[];
  busy=true; playing=false; connected=false; speed=20; engine=''; error=''; graphicsError='';
  name=DEFAULT_NAME; status='Connexion au moteur…'; types:number[]=[];
  options:{id:number,label:string,type:number}[]=[];
  filteredOptions:{id:number,label:string,type:number}[]=[];
  readonly region=region; readonly fmt=number;
  private scene?:VueNeurone;
  private ws?:WebSocket;
  private timer=0; private lastTick=0; private resumeAfterReset=false;
  private pendingName=DEFAULT_NAME;
  intent:'step'|'play'|'end'='step';
  private drawRequest=0;

  embedded = new URLSearchParams(location.search).has('atelier') && window.parent !== window;
  config:any = this.embedded ? (window.parent as any).configurationAxone?.() || {} : {};
  model:string = this.config.model || 'passif-initial';
  surface=this.config.surface ?? 1000;
  params:Record<string,number>={}; appliedParams:Record<string,number>={};
  readonly fields:Record<string,[string,number,number]> = {
    cm:['Capacité (µF/cm²)',.1,10],leak:['Fuite (mS/cm²)',.005,2],
    ra:['Résistivité axiale (Ω·cm)',10,500],sodium:['Sodium (mS/cm²)',0,200]
  };
  delay=10; after=35; customSwc:string|null=null; pendingSwc:string|null=null;
  private firstLoad=true;
  get keys(){return Object.keys(this.params);}
  get teaching(){return this.model.startsWith('atelier-');}
  ngAfterViewInit() {
    (window as any).axoneAtelier={snapshot:()=>this.snapshot()};
    document.addEventListener('fullscreenchange',this.fullscreenChange);
    try { this.scene=new VueNeurone(this.viewport.nativeElement,id=>this.choose(id),text=>this.organelle=text,f=>this.view=f); }
    catch { this.graphicsError='WebGL 2 indisponible. Activez l’accélération graphique du navigateur pour afficher le neurone.'; }
    this.connect();
  }
  connect() {
    this.stop(); this.busy=true; this.error=''; this.connected=false; this.status='Connexion au moteur…';
    const ws=new WebSocket('ws://'+location.host+'/api/session');
    this.ws=ws; ws.binaryType='arraybuffer';
    ws.onopen=()=>{this.connected=true;this.load(this.config.swc || null,this.config.name || (this.teaching?'Membrane de '+number(this.surface,0)+' µm²':DEFAULT_NAME),true);};
    ws.onclose=e=>{
      this.busy=false;this.connected=false;this.stop();this.resumeAfterReset=false;
      this.status=e.reason || this.error || 'La connexion à NEURON est fermée.';
      this.error=this.status;
    };
    ws.onerror=()=>{this.error='Serveur local inaccessible. Ouvrez Demarrer-Axone.cmd puis cliquez sur Reconnecter.';};
    ws.onmessage=e=>{
      this.busy=false;
      if(e.data instanceof ArrayBuffer) {this.receiveFrames(e.data);return;}
      const m=JSON.parse(e.data);
      if(m.kind==='error') {this.stop();this.resumeAfterReset=false;this.error=m.message;this.status='Commande refusée.';return;}
      if(m.kind==='ready') {
        if(!m.params && !this.embedded){location.replace('/3d/classique/');return;}
        this.geo=m.geometry; this.name=this.pendingName; this.customSwc=this.pendingSwc; this.selected=0;this.typeFilter='';
        this.options=this.geo!.segments.map((s,id)=>({id,type:s.type,label:region(s.type)+' · '+(id+1)}));
        this.types=[...new Set(this.options.map(s=>s.type))];this.filter('');
        this.defaultProbes();
        if(this.firstLoad) {
          const instruments=this.config.instruments || {};
          const available=(id:number)=>Number.isInteger(id) && id>=0 && id<this.geo!.segments.length;
          if(available(instruments.a)) this.probeA=instruments.a;
          if(available(instruments.b)) this.probeB=instruments.b;
          if(available(instruments.selected)) this.selected=instruments.selected;
          this.mode=instruments.mode==='tension'?'tension':'anatomie';
        }
        this.isolated=false;this.inside='surface';this.organelle='';
        this.scene?.load(this.geo!);this.scene?.selected(this.selected);
        if(this.firstLoad){
          const a=this.config.instruments?.anatomie;
          if(a){
            if(['scientifique','anatomique','pedagogique'].includes(a.style))this.setStyle(a.style);
            if(a.isolated===true)this.toggleIsolation();
            if(this.style==='pedagogique' && this.internalAvailable && ['coupe','transparent'].includes(a.inside)){
              this.setInside(a.inside);if(Number.isFinite(a.offset))this.cut(Math.max(-.7,Math.min(.7,a.offset)));
            }
            if(this.views.some(v=>v.key===a.view) && this.available(a.view))this.scene?.focus(a.view,this.selected);
            if(a.legends===false && this.legends)this.toggleLegend();
          }
        }
      }
      this.index=0;this.frames=[Float32Array.from(m.volts)];this.step=m.step;this.end=m.end;
      this.site=this.appliedSite=m.site;this.pa=this.appliedPa=m.pa;
      this.duration=this.appliedDuration=m.duration;this.delay=m.delay;this.after=m.after??35;this.engine=m.engine;
      this.params={...m.params};this.appliedParams={...m.params};
      this.status='État initial à −65 mV.';this.updateMarkers();this.redraw();
      if(this.firstLoad && m.kind==='ready'){
        this.firstLoad=false;
        if(this.config.replay) this.finish();
      }
      if(this.resumeAfterReset) {this.resumeAfterReset=false;this.play();}
    };
  }
  private send(message:object) {
    if(!this.connected || this.ws?.readyState!==WebSocket.OPEN) return;
    this.busy=true;this.error='';this.ws.send(JSON.stringify(message));
  }
  get frontier() {return this.frames.length-1;}
  get valid() {return Number.isFinite(this.pa) && Math.abs(this.pa)<=200 &&
    Number.isFinite(this.duration) && this.duration>=1 && this.duration<=1200 && this.keys.every(k=>Number.isFinite(this.params[k]) && this.params[k]>=this.fields[k][1] && this.params[k]<=this.fields[k][2]);}
  get dirty() {return this.pa!==this.appliedPa || this.duration!==this.appliedDuration || this.site!==this.appliedSite || this.keys.some(k=>this.params[k]!==this.appliedParams[k]);}
  get selectedMeta() {return this.geo?.segments[this.selected];}
  get sample() {return this.frames[this.index];}
  get time() {return this.index*this.step;}
  voltage(id:number) {const v=this.sample?.[id];return v===undefined?'—':number(v,3)+' mV';}
  label(id:number) {return this.options[id]?.label || '—';}
  filter(value:string) {
    this.typeFilter=value;
    this.filteredOptions=value==='' ? this.options : this.options.filter(s=>s.type===Number(value));
  }
  filterAndChoose(value:string) {
    this.filter(value);
    if(this.filteredOptions.length && !this.filteredOptions.some(s=>s.id===this.selected))
      this.choose(this.filteredOptions[0].id);
  }
  choose(id:number) {
    this.selected=id;this.scene?.selected(id);
    if(!this.filteredOptions.some(s=>s.id===id)) this.filter('');
    this.updateMarkers();
  }
  private defaultProbes() {
    this.probeA=0;this.probeB=0;
    const segs=this.geo!.segments, root=segs[0].center;
    let far=-1;
    const dendrites=segs.some(s=>s.type===3 || s.type===4);
    segs.forEach((s,id)=>{
      if(dendrites && s.type!==3 && s.type!==4) return;
      const distance=s.center.reduce((a,x,i)=>a+(x-root[i])**2,0);
      if(distance>far) {this.probeB=id;far=distance;}
    });
  }
  private updateMarkers() {
    if(!this.geo) return;
    const markers=[{id:this.appliedSite,label:'I'},{id:this.probeA,label:'A'},
      {id:this.probeB,label:'B'},{id:this.selected,label:'◎'}];
    if(this.site!==this.appliedSite) markers.push({id:this.site,label:'I prévu'});
    this.scene?.markers(markers);
  }
  probe(which:string) {
    if(which==='A') this.probeA=this.selected;else this.probeB=this.selected;
    this.updateMarkers();this.redraw();
  }
  placeStim() {
    this.stop();
    this.site=this.selected;
    this.updateMarkers();
    this.status='Site choisi. Lancez le protocole pour y injecter le courant.';
  }
  fit() {this.scene?.fit();}
  showMode(value:string) {this.mode=value;this.redraw();}
  private redraw() {
    if(this.drawRequest) return;
    this.drawRequest=requestAnimationFrame(()=>{
      this.drawRequest=0;
      if(!this.sample || !this.geo) return;
      this.scene?.paint(this.mode==='tension'?this.sample:undefined);
      const times=this.frames.map((_,k)=>k*this.step);
      const data=[{id:this.probeA,key:'A',color:'#107859'},{id:this.probeB,key:'B',color:'#b8582d'}].map(p=>({
        x:times,y:this.frames.map(v=>v[p.id]),type:'scatter',mode:times.length>1?'lines':'markers',
        name:p.key+' · '+this.label(p.id),line:{color:p.color,width:2},
        hovertemplate:'%{x:.2f} ms · %{y:.3f} mV<extra>'+p.key+'</extra>'
      }));
      const pulseEnd=this.delay+this.appliedDuration;
      Plotly.react(this.chart.nativeElement,data,{
        margin:{l:60,b:40,t:16,r:18},paper_bgcolor:'#fafbf6',plot_bgcolor:'#fafbf6',
        font:{family:'Segoe UI, sans-serif',color:'#314a40',size:11},showlegend:false,
        xaxis:{title:{text:'Temps simulé (ms)'},range:[0,this.end*this.step],gridcolor:'#dce3d8',fixedrange:true},
        yaxis:{title:{text:'Tension (mV)'},gridcolor:'#dce3d8',fixedrange:true},
        shapes:[{type:'rect',xref:'x',yref:'paper',x0:this.delay,x1:pulseEnd,y0:0,y1:1,layer:'below',
          fillcolor:'#e4ecd9',line:{width:0}},{type:'line',xref:'x',yref:'paper',x0:this.time,x1:this.time,
          y0:0,y1:1,line:{color:'#6b7b68',dash:'dot',width:1}}]
      },{responsive:true,displayModeBar:false});
    });
  }
  snapshot() {
    if(!this.geo || this.busy || this.playing || this.dirty || !this.valid || !this.connected)
      throw Error('Mettez en pause et appliquez les réglages avant d’enregistrer.');
    const signal=(id:number,nom:string)=>({label:nom+' · '+this.label(id),kind:'simulation',site:id,
      mv:this.frames.map(frame=>frame[id])});
    return {schema:1,model:this.model,surface:this.teaching?this.surface:undefined,params:{...this.appliedParams},name:this.name,swc:this.customSwc,
      protocol:{pa:this.appliedPa,duration:this.appliedDuration,site:this.appliedSite,delay:this.delay,after:this.after},
      instruments:{a:this.probeA,b:this.probeB,selected:this.selected,mode:this.mode,
        anatomie:{style:this.style,view:this.view,inside:this.inside,isolated:this.isolated,legends:this.legends,offset:this.planeOffset}},
      solver:{engine:'NEURON '+this.engine,dt:.025,celsius:this.teaching?6.3:34,initialMv:-65},
      result:this.frontier===0?null:{dt:this.step,t0:-this.delay,series:[signal(this.probeA,'A'),signal(this.probeB,'B')],
        complete:this.frontier===this.end,engine:'NEURON '+this.engine}};
  }
  private load(swc:string|null,name:string,restore=false) {
    this.stop();this.resumeAfterReset=false;this.pendingName=name;this.status='Construction des compartiments…';
    this.pendingSwc=swc;
    this.send({op:'load',swc,model:this.model,surface:this.surface,params:restore?this.config.params||{}:{},
      protocol:restore?this.config.protocol||{}:{}});
  }
  loadDefault() {this.load(null,DEFAULT_NAME);}
  async importFile(event:Event) {
    const input=event.target as HTMLInputElement, file=input.files?.[0];input.value='';
    if(!file) return;
    if(file.size>2_000_000) {this.error='Le fichier dépasse 2 Mo.';return;}
    this.stop();
    this.busy=true;
    try {const swc=await file.text();this.load(swc,file.name);}
    catch {this.busy=false;this.error='Lecture du fichier SWC impossible.';}
  }
  reset(start=false) {
    if(!this.valid || this.busy) return;
    this.stop();this.resumeAfterReset=start;this.status='Initialisation du moteur…';
    this.send({op:'reset',site:this.site,pa:this.pa,duration:this.duration,delay:this.delay,after:this.after,params:this.params});
  }
  defaults() {
    this.pa=20;this.duration=35;this.site=0;this.selected=0;this.filter('');
    this.defaultProbes();this.speed=20;this.delay=10;this.after=35;
    this.params={};this.reset();
  }
  play() {
    if(this.playing || this.dirty || !this.connected || !this.geo) return;
    if(this.index>=this.end) this.index=0;
    this.playing=true;this.mode='tension';this.status='Lecture des tensions NEURON.';
    this.lastTick=performance.now();this.intent='play';
    this.timer=window.setInterval(()=>{
      const now=performance.now();
      const demand=Math.floor((now-this.lastTick)*this.speed/(1000*this.step));
      if(demand<1) return;
      const count=Math.min(demand,16);
      if(this.index<this.frontier) {
        const n=Math.min(count,this.frontier-this.index);this.index+=n;this.lastTick=now;this.redraw();
      } else if(this.frontier<this.end && !this.busy) {
        this.send({op:'advance',frames:Math.min(count,this.end-this.frontier)});
      }
      if(this.index>=this.end) {this.stop();this.status='Protocole terminé.';}
    },35);
  }
  stop() {clearInterval(this.timer);this.playing=false;}
  toggle() {
    if(this.playing || this.busy && this.intent==='end') {this.stop();this.intent='play';this.status='En pause.';}
    else this.play();
  }
  next() {
    this.stop();this.mode='tension';
    if(this.index<this.frontier) {this.index++;this.redraw();}
    else if(!this.busy && this.frontier<this.end) {this.intent='step';this.send({op:'advance',frames:1});}
  }
  seek(value:number) {this.stop();this.index=Math.min(value,this.frontier);this.redraw();}
  finish() {
    this.stop();this.intent='end';this.mode='tension';this.status='Calcul NEURON en cours…';
    this.send({op:'advance',frames:Math.min(32,this.end-this.frontier)});
  }
  private receiveFrames(payload:ArrayBuffer) {
    const n=this.geo!.segments.length, all=new Float32Array(payload);
    for(let k=0;k<all.length;k+=n) this.frames.push(all.subarray(k,k+n));
    if(this.playing || this.intent!=='play') this.index=this.frontier;
    this.lastTick=performance.now();
    if(this.frontier>=this.end) {this.stop();this.status='Protocole calculé.';}
    else if(this.intent==='end') this.finish();
    this.redraw();
  }
  ngOnDestroy() {this.stop();this.ws?.close();document.removeEventListener('fullscreenchange',this.fullscreenChange);
    if(this.drawRequest)cancelAnimationFrame(this.drawRequest);this.scene?.dispose();}
}
enableProdMode();
bootstrapApplication(Etabli).catch(e=>{document.body.textContent='Échec du démarrage : '+e.message;});
