import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {Branch,GeometryData,Style,Surface,buildSkin,readBranches,region,sample,vec} from './anatomie';
import {membrane} from './membrane';
import {interieur,roles} from './organites';
export {GeometryData,region};
export type Focus='entier'|'soma'|'jonction'|'branche'|'membrane';
export type Interior='surface'|'coupe'|'transparent';
const direction=new T.Vector3(.08,-.22,1).normalize();
const voltageColors=[0x788bff,0x7adac0,0xffb36e].map(c=>new T.Color(c));

function release(root:T.Object3D){
  const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
  root.traverse(obj=>{if(obj instanceof T.Mesh){
    geometries.add(obj.geometry);
    for(const mat of Array.isArray(obj.material)?obj.material:[obj.material])materials.add(mat);
  }});
  geometries.forEach(x=>x.dispose());materials.forEach(x=>x.dispose());
}
export class VueNeurone {
  private renderer=new T.WebGLRenderer({antialias:true,alpha:true});
  private world=new T.Scene();
  private camera=new T.OrthographicCamera(-1,1,1,-1,.01,5000);
  private controls:OrbitControls;
  private observer:ResizeObserver;
  private ambient=new T.HemisphereLight(0xfff0de,0x54758b,1.30);
  private key=new T.DirectionalLight(0xffe3c9,2.4);
  private rim=new T.DirectionalLight(0x9bd6f3,1.75);
  private skin?:T.Mesh; private surface?:Surface;
  private rawSurface?:Surface; private styledSurface?:Surface; private styledMode?:Style;
  private colors?:T.BufferAttribute; private originalColors?:T.BufferAttribute;
  private material=membrane();
  private scientific=new T.MeshStandardMaterial({vertexColors:true,roughness:.65,side:T.DoubleSide});
  private metric=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  private contents?:T.Group; private clip=new T.Plane(); private planeOffset=0;
  private data?:GeometryData; private branches=new Map<number,Branch>();
  private center=new T.Vector3(); private radius=1; private soma?:{id:number;p:T.Vector3;r:number};
  private size=100; private fullSize=100; private bounds:T.Vector3[]=[];
  private style:Style='anatomique'; private inside:Interior='surface';private voltage=false;
  private hit=new T.Raycaster();private press=new T.Vector2();private isolated=false;private choice=0;
  private lastHit?:{p:T.Vector3;id:number}; private indexFull?:T.BufferAttribute;private filteredFaces?:number[];
  private legends=true;private badges:{el:HTMLElement,id:number}[]=[];
  private scaleBar=document.createElement('div');private scaleLabel=document.createElement('span');
  private scaleLine=document.createElement('i');private ready=false;
  private labels=document.createElement('canvas');private view:Focus='soma';
  constructor(private host:HTMLElement,private select:(id:number)=>void,
              private report:(text:string)=>void,private onFocus:(f:Focus)=>void){
    this.host.appendChild(this.renderer.domElement);
    this.scaleBar.className='metric-bar';this.scaleBar.append(this.scaleLabel,this.scaleLine);host.append(this.scaleBar);this.labels.className='callouts';this.labels.setAttribute('aria-hidden','true');host.append(this.labels);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,1.8));
    this.renderer.setClearColor(0,0);this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=T.PCFSoftShadowMap;this.renderer.localClippingEnabled=true;
    this.key.castShadow=true;this.key.shadow.mapSize.set(1024,1024);this.key.shadow.bias=-.001;
    this.world.add(this.ambient,this.key,this.key.target,this.rim,this.rim.target);
    this.controls=new OrbitControls(this.camera,this.renderer.domElement);
    this.controls.minZoom=.002;this.controls.maxZoom=10000;this.controls.zoomToCursor=true;
    this.controls.addEventListener('change',()=>this.draw());
    const canvas=this.renderer.domElement;
    canvas.addEventListener('pointerdown',e=>this.press.set(e.clientX,e.clientY));
    canvas.addEventListener('pointerup',e=>{
      if(e.button===0 && this.press.distanceTo(new T.Vector2(e.clientX,e.clientY))<4)this.pick(e,false);
    });
    canvas.addEventListener('dblclick',e=>this.pick(e,true));
    this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(host);
  }
  load(data:GeometryData){
    this.ready=false;this.clearGeometry();this.data=data;this.branches=readBranches(data);
    this.bounds=data.pieces.flatMap(p=>[vec(p.slice(1,4)),vec(p.slice(5,8))]);
    for(const [,x,y,z,r] of data.spheres)this.bounds.push(new T.Vector3(x-r,y-r,z-r),new T.Vector3(x+r,y+r,z+r));
    const box=new T.Box3().setFromPoints(this.bounds);box.getCenter(this.center);
    this.fullSize=Math.max(.1,box.getSize(new T.Vector3()).length());
    const soma=data.spheres.find(([id])=>data.segments[id].type===1);
    this.soma=soma?{id:soma[0],p:vec(soma.slice(1,4)),r:soma[4]}:undefined;
    this.radius=this.soma?.r || Math.max(.01,...[...this.branches.values()].filter(b=>b.type===1).map(b=>Math.max(...b.points.map(q=>q.r)))) ;
    this.choice=0;this.lastHit=undefined;this.isolated=false;this.inside='surface';this.voltage=false;
    this.setSurface();this.ready=true;
    this.focus(this.soma?'soma':'entier',this.soma?.id||0);
  }
  private clearGeometry(){
    if(this.skin)this.world.remove(this.skin);this.skin=undefined;
    this.rawSurface?.geo.dispose();this.styledSurface?.geo.dispose();
    this.rawSurface=this.styledSurface=this.surface=undefined;
    if(this.contents){this.world.remove(this.contents);release(this.contents);this.contents=undefined;}
  }
  private setSurface(){
    if(!this.data)return;
    const style=this.voltage?'scientifique':this.style;
    if(style==='scientifique')this.rawSurface??=buildSkin(this.data,this.branches,style);
    else if(!this.styledSurface || this.styledMode!==style){
      this.styledSurface?.geo.dispose();this.styledSurface=buildSkin(this.data,this.branches,style);this.styledMode=style;
    }
    if(this.surface && this.indexFull){
      this.surface.geo.setIndex(this.indexFull);
      if(this.originalColors)this.surface.geo.setAttribute('color',this.originalColors);
    }
    this.surface=(style==='scientifique'?this.rawSurface:this.styledSurface)!;
    this.indexFull=this.surface.geo.index!;this.originalColors=this.surface.geo.getAttribute('color') as T.BufferAttribute;
    if(!this.skin){this.skin=new T.Mesh();this.skin.castShadow=true;this.skin.receiveShadow=true;this.world.add(this.skin);}
    this.skin.geometry=this.surface.geo;this.skin.material=this.voltage?this.metric:style==='scientifique'?this.scientific:this.material;
    if(this.voltage){
      this.colors=new T.Float32BufferAttribute(new Float32Array(this.surface.owners.length*3),3);
      this.skin.geometry.setAttribute('color',this.colors);
    }
    this.applyIsolation();this.applyInterior();
  }
  setStyle(style:Style){
    this.style=style;if(style!=='pedagogique')this.inside='surface';
    this.setSurface();this.draw();
  }
  get supportsInside(){return !!this.soma;}
  get hasSoma(){return !!this.soma||!!this.data?.segments.some(s=>s.type===1);}
  get hasBranch(){return [...this.branches.values()].some(b=>b.type!==1);}
  private proximal(id:number){
    const from=this.soma&&this.data?.segments[this.soma.id].from;
    const dend=[...this.branches.values()].filter(b=>(b.type===3||b.type===4) && b.from===from);
    const selected=dend.find(b=>b.section===this.data?.segments[id]?.section);
    if(selected || !this.soma)return selected;
    const roots=[...this.branches.values()].filter(b=>b.from===from);
    const axes=new Map(roots.map(b=>[b,sample(b,Math.min(b.length,this.soma!.r*1.2)).p.sub(this.soma!.p).normalize()]));
    const score=(b:Branch)=>{
      const axis=axes.get(b)!;
      const separation=Math.min(1,...roots.filter(c=>c!==b).map(c=>axis.angleTo(axes.get(c)!)));
      return separation-.6*Math.abs(axis.dot(direction));
    };
    return dend.sort((a,b)=>score(b)-score(a))[0];
  }
  targetId(view:Focus,id:number){
    if(view==='soma')return this.soma?.id ?? this.data?.segments.findIndex(s=>s.type===1) ?? id;
    if(view==='jonction'){const b=this.proximal(id);if(b && this.soma)return sample(b,Math.min(b.length*.44,this.soma.r*1.52)).id;}
    if(view==='branche' && this.data?.segments[id]?.type===1){const b=this.proximal(id)||[...this.branches.values()].find(x=>x.type!==1);if(b)return sample(b,b.length*.5).id;}
    return id;
  }
  get hasJunction(){return !!this.proximal(this.choice);}
  setInterior(value:Interior,offset=0){
    this.inside=value;this.planeOffset=offset;this.applyInterior();this.draw();
  }
  private applyInterior(){
    const active=this.style==='pedagogique' && !this.voltage && !!this.soma && this.inside!=='surface' && !this.isolated;
    if(active && !this.contents){this.contents=interieur(this.soma!.p,this.soma!.r);this.world.add(this.contents);}
    if(this.contents)this.contents.visible=active;
    const transparent=active && this.inside==='transparent',clipping=active && this.inside==='coupe';
    this.material.transparent=transparent;this.material.opacity=transparent?.19:1;this.material.depthWrite=!transparent;
    this.material.clippingPlanes=clipping?[this.clip]:[];this.material.clipShadows=clipping;
    if(this.skin){this.skin.castShadow=!transparent;this.skin.renderOrder=transparent?2:0;}
    this.material.needsUpdate=true;
  }
  private applyIsolation(){
    if(!this.data||!this.surface||!this.indexFull)return;
    this.filteredFaces=undefined;
    if(!this.isolated){this.surface.geo.setIndex(this.indexFull);return;}
    const section=this.data.segments[this.choice].section,indices:number[]=[],faces:number[]=[];
    const idx=this.indexFull.array;
    this.surface.faces.forEach((id,f)=>{if(this.data!.segments[id].section===section){
      indices.push(idx[3*f],idx[3*f+1],idx[3*f+2]);faces.push(f);
    }});
    this.surface.geo.setIndex(indices);this.filteredFaces=faces;
  }
  isolate(value:boolean,id:number){this.isolated=value;this.choice=id;this.applyIsolation();this.applyInterior();this.draw();}
  selected(id:number){
    this.choice=id;if(this.isolated){this.applyIsolation();this.draw();}
  }
  info(id:number){
    const s=this.data?.segments[id];if(!s)return '';
    const b=this.branches.get(s.section);
    if(!b && this.soma?.id===id)return 'Diamètre SWC '+this.fmt(2*this.soma.r)+' µm';
    if(!b)return '';
    const a=sample(b,b.length*s.x);
    return 'Diamètre local '+this.fmt(2*a.r)+' µm · branche '+this.fmt(b.length)+' µm';
  }
  private fmt(n:number){return n.toLocaleString('fr-FR',{maximumFractionDigits:2});}
  focus(view:Focus,id:number,hit?:T.Vector3){
    if(!this.data)return;
    let target=this.center.clone(),span=this.fullSize,dir=direction.clone();
    const meta=this.data.segments[id],b=this.branches.get(meta.section),soma=this.soma;
    const proximal=this.proximal(id);
    if(view==='entier'){
      const right=new T.Vector3().crossVectors(this.camera.up,dir).normalize(),up=new T.Vector3().crossVectors(dir,right);
      const ratio=Math.max(.25,this.host.clientWidth/Math.max(1,this.host.clientHeight));
      let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
      for(const p of this.bounds){const x=p.dot(right),y=p.dot(up);xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);}
      target.addScaledVector(right,(xmin+xmax)/2-target.dot(right)).addScaledVector(up,(ymin+ymax)/2-target.dot(up));
      span=1.14*Math.max((xmax-xmin)/ratio,ymax-ymin,.1);
    }else if(view==='soma'){
      const body=meta.type===1?meta:this.data.segments.find(s=>s.type===1);
      target=soma?.p.clone() || (body?vec(body.center):this.center.clone());span=(this.inside==='surface'||this.voltage?3.45:2.72)*this.radius;
    }else if(view==='jonction' && soma && proximal){
      const neck=sample(proximal,Math.min(proximal.length*.42,soma.r*1.16));
      target=neck.p;span=1.8*soma.r;const axis=target.clone().sub(soma.p).normalize();
      dir.addScaledVector(axis,-dir.dot(axis)).normalize().addScaledVector(axis,.20).normalize();
    }else if(view==='branche'){
      const branch=(b && b.type!==1?b:proximal)||[...this.branches.values()].find(x=>x.type!==1);
      if(!branch)return;
      const box=new T.Box3().setFromPoints(branch.points.map(a=>a.p));box.getCenter(target);
      span=Math.max(.4,box.getSize(new T.Vector3()).length()*1.08);
      if(hit){target.copy(hit);span=Math.min(span,Math.max(6,16*sample(branch,branch.length*meta.x).r));}
    }else if(view==='membrane'){
      dir=this.camera.position.clone().sub(this.controls.target).normalize();
      target=hit?.clone() || (this.lastHit?.id===id?this.lastHit.p.clone():vec(meta.center));
      if(!hit && this.lastHit?.id!==id && soma?.id===id){
        const edge=new T.Vector3(.65,.2,.72).normalize();target=soma.p.clone().addScaledVector(edge,.9*soma.r);
      }
      span=Math.max(.7,b?sample(b,b.length*meta.x).r*7:this.radius*1.22);
    }else return;
    if(view!=='branche' && this.isolated && view==='entier')this.isolate(false,id);
    this.size=span;this.camera.zoom=1;
    this.controls.target.copy(target);
    this.camera.position.copy(target).addScaledVector(dir,Math.max(20,this.fullSize*1.6));
    this.camera.near=.01;this.camera.far=this.fullSize*6+100;
    this.controls.update();this.resize();this.view=view;this.onFocus(view);this.draw();
  }
  fit(){this.focus('entier',this.choice);}
  private resize(){
    const w=this.host.clientWidth,h=this.host.clientHeight;if(!w||!h)return;
    this.renderer.setSize(w,h,false);const half=this.size/2,ratio=w/h;
    this.camera.top=half;this.camera.bottom=-half;this.camera.left=-half*ratio;this.camera.right=half*ratio;
    this.camera.updateProjectionMatrix();this.draw();
  }
  private pick(e:MouseEvent,zoom:boolean){
    if(!this.data||!this.skin||!this.surface)return;
    const rect=this.renderer.domElement.getBoundingClientRect();
    this.hit.setFromCamera(new T.Vector2((e.clientX-rect.left)/rect.width*2-1,1-2*(e.clientY-rect.top)/rect.height),this.camera);
    const internal=this.contents?.visible;
    if(internal){
      const h=this.hit.intersectObjects(this.contents!.children,true).find(v=>v.object.userData.organelle && v.object.userData.organelle!=='Cytoplasme');
      if(h){const name=h.object.userData.organelle;this.report(name+' · '+roles[name]);
        if(zoom){this.controls.target.copy(h.point);this.camera.zoom*=1.6;this.camera.updateProjectionMatrix();this.controls.update();this.draw();}
        return;
      }
    }
    const hit=this.hit.intersectObject(this.skin).find(h=>!internal||this.inside!=='coupe'||this.clip.distanceToPoint(h.point)>=0);
    let id:number,p:T.Vector3;
    if(hit && hit.faceIndex!=null){
      const f=this.filteredFaces?.[hit.faceIndex]??hit.faceIndex;id=this.surface.faces[f];p=hit.point.clone();
    }else{
      // Four display pixels of picking tolerance for subpixel neurites in the whole-cell view.
      const mouse=new T.Vector2(e.clientX-rect.left,e.clientY-rect.top);
      let nearest=16,choice:{id:number;p:T.Vector3}|undefined;
      const project=(point:T.Vector3)=>{const a=point.clone().project(this.camera);return new T.Vector2((a.x+1)*rect.width/2,(1-a.y)*rect.height/2);};
      for(const row of this.data.pieces){
        if(this.isolated && this.data.segments[row[0]].section!==this.data.segments[this.choice].section)continue;
        const a=vec(row.slice(1,4)),b=vec(row.slice(5,8)),start=project(a),edge=project(b).sub(start);
        const t=T.MathUtils.clamp(mouse.clone().sub(start).dot(edge)/Math.max(edge.lengthSq(),1e-8),0,1);
        const d=start.addScaledVector(edge,t).distanceToSquared(mouse);
        if(d>nearest)continue;const point=a.lerp(b,t);
        if(internal && this.inside==='coupe' && this.clip.distanceToPoint(point)<0)continue;
        choice={id:row[0],p:point};nearest=d;
      }
      if(!choice)return;({id,p}=choice);
    }
    this.lastHit={p,id};this.select(id);
    if(zoom)this.focus(this.data.segments[id].type===1?'soma':'branche',id,p);
  }
  paint(volts:Float32Array|undefined){
    if(!this.data || !this.surface)return;
    if(this.voltage!==!!volts){this.voltage=!!volts;this.setSurface();}
    if(volts && this.colors){
      const colors=Array.from(volts,v=>{
        const s=T.MathUtils.clamp((v+80)/15,0,2);
        return (s<1?voltageColors[0]:voltageColors[1]).clone().lerp(s<1?voltageColors[1]:voltageColors[2],s<1?s:s-1);
      });
      const array=this.colors.array;
      this.surface.owners.forEach((id,i)=>colors[id].toArray(array,i*3));this.colors.needsUpdate=true;
    }
    this.draw();
  }
  markers(items:{id:number,label:string}[]){
    this.badges.forEach(b=>b.el.remove());
    const grouped=new Map<number,string[]>();
    for(const {id,label} of items)grouped.set(id,[...(grouped.get(id)||[]),label]);
    this.badges=Array.from(grouped,([id,labels])=>{const el=document.createElement('span');el.className='marker';el.textContent=labels.join('·');
      this.host.append(el);return {id,el};});this.draw();
  }
  legend(on:boolean){this.legends=on;this.draw();}
  draw(){
    if(!this.ready||this.host.clientWidth<=0||this.host.clientHeight<=0)return;
    const span=this.size/this.camera.zoom,target=this.controls.target, q=this.camera.quaternion;
    const dist=Math.max(2,span*2);
    this.key.position.copy(new T.Vector3(-.85,1.15,1.35).applyQuaternion(q).multiplyScalar(dist).add(target));
    this.rim.position.copy(new T.Vector3(.85,.45,-.5).applyQuaternion(q).multiplyScalar(dist).add(target));
    this.key.target.position.copy(target);this.rim.target.position.copy(target);
    const cam=this.key.shadow.camera,extent=span*Math.max(1,this.host.clientWidth/this.host.clientHeight)*.85;
    cam.left=cam.bottom=-extent;cam.right=cam.top=extent;cam.near=.01;cam.far=dist*5;
    this.key.shadow.normalBias=Math.min(.1,span*.0013);cam.updateProjectionMatrix();
    if(this.soma && this.inside==='coupe' && this.contents?.visible){
      const normal=new T.Vector3(0,0,-1).applyQuaternion(q);
      this.clip.setFromNormalAndCoplanarPoint(normal,this.soma.p.clone().addScaledVector(normal,this.planeOffset*this.radius));
    }
    this.renderer.render(this.world,this.camera);this.annotations();
    const px=this.host.clientHeight/span,raw=Math.max(1e-8,80/px),pow=10**Math.floor(Math.log10(raw)),rel=raw/pow;
    const length=(rel>=5?5:rel>=2?2:1)*pow;
    this.scaleLabel.textContent=length<.5?this.fmt(length*1000)+' nm':this.fmt(length)+' µm';this.scaleLine.style.width=length*px+'px';this.scaleBar.hidden=!this.legends;
    for(const {id,el} of this.badges){
      const s=this.data?.segments[id];if(!s){el.hidden=true;continue;}
      const p=vec(s.center).project(this.camera);
      el.hidden=!this.legends||Math.abs(p.x)>.98||Math.abs(p.y)>.98||Math.abs(p.z)>1 || !!this.contents?.visible ||
        (this.isolated && s.section!==this.data?.segments[this.choice].section);
      el.style.left=(p.x+1)*50+'%';el.style.top=(1-p.y)*50+'%';
    }
  }
  private annotations(){
    const w=this.host.clientWidth,h=this.host.clientHeight,canvas=this.labels;
    const visible=this.legends && !this.voltage && !this.isolated && !!this.soma && w>320;
    canvas.hidden=!visible;if(!visible)return;
    const dpr=Math.min(window.devicePixelRatio || 1,2);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    const ctx=canvas.getContext('2d');if(!ctx)return;
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const soma=this.soma!;
    function project(point:T.Vector3,camera:T.Camera){const p=point.clone().project(camera);return {x:(1+p.x)*w/2,y:(1-p.y)*h/2};}
    const notes:{p:T.Vector3;name:string;color:string;side:number}[]=[];
    if(this.contents?.visible){
      const sites:[string,number[],string,number][]=[
        ['Noyau',[-.14,.02,.28],'#c6aedc',-1],['Mitochondrie',[.49,.33,.2],'#e3ac92',1],
        ['Réticulum',[-.21,.46,.13],'#a4d5d3',-1],['Golgi',[.35,-.10,.23],'#ecd49c',1],
        ['Cytoplasme',[.31,-.42,.04],'#e7d2ab',-1]
      ];
      for(const [name,local,color,side] of sites)notes.push({p:vec(local).multiplyScalar(soma.r).add(soma.p),name,color,side});
    }else if(this.view==='jonction'){
      const b=this.proximal(this.choice);
      if(b)notes.push({p:sample(b,Math.min(b.length*.44,1.52*soma.r)).p,name:'Dendrite',color:'#bcdbcc',side:-1});
      notes.push({p:soma.p.clone().lerp(this.controls.target,.36),name:'Soma',color:'#e4b59c',side:1});
    }
    const projected=notes.map(n=>({...n,...project(n.p,this.camera)})).filter(n=>n.x>4&&n.x<w-4&&n.y>5&&n.y<h-5);
    ctx.font='12px "Segoe UI", sans-serif';ctx.lineWidth=1;
    for(const side of [-1,1]){
      const group=projected.filter(n=>n.side===side).sort((a,b)=>a.y-b.y);let previous=18;
      group.forEach((n,i)=>{
        const tx=side<0?w*.13:w*.87,ty=Math.max(previous+17,Math.min(h-22-(group.length-i-1)*23,n.y+(i%2===0?-18:18)));
        previous=ty;ctx.strokeStyle=n.color;ctx.globalAlpha=.68;ctx.beginPath();ctx.moveTo(n.x,n.y);
        ctx.lineTo(tx-side*17,ty);ctx.lineTo(tx,ty);ctx.stroke();ctx.globalAlpha=1;
        ctx.fillStyle=n.color;ctx.beginPath();ctx.arc(n.x,n.y,2.4,0,Math.PI*2);ctx.fill();
        ctx.textAlign=side<0?'right':'left';ctx.shadowColor='#182426';ctx.shadowBlur=4;
        ctx.fillText(n.name,tx+side*4,ty+4);ctx.shadowBlur=0;
      });
    }
  }
  dispose(){this.ready=false;this.observer.disconnect();this.controls.dispose();this.clearGeometry();
    this.scientific.dispose();this.material.dispose();this.metric.dispose();this.key.shadow.dispose();this.renderer.dispose();
    this.badges.forEach(b=>b.el.remove());this.scaleBar.remove();this.labels.remove();this.renderer.domElement.remove();}
}
