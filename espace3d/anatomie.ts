import * as T from 'three';
import {ConvexHull} from 'three/addons/math/ConvexHull.js';

export interface Segment {type:number; section:number; x:number; from:number; to:number; center:number[]}
export interface GeometryData {segments:Segment[]; pieces:number[][]; spheres:number[][]; sections:number; points:number}
export type Style = 'scientifique'|'anatomique'|'pedagogique';
export const region=(t:number)=>({1:'Soma',2:'Axone',3:'Dendrite',4:'Dendrite apicale'}[t]||'Type SWC '+t);
export const teinte=(t:number)=>new T.Color(({1:0xd9a082,2:0xb0a2ce,3:0x9ac4b8,4:0xadd0b9})[t]||0xbfc4ae);
export const vec=(a:number[])=>new T.Vector3(a[0],a[1],a[2]);
const lerp=T.MathUtils.lerp, bound=T.MathUtils.clamp;
const tau=Math.PI*2;
interface Station {p:T.Vector3;r:number;s:number;id:number}
export interface Branch {type:number;section:number;from:number;to:number;points:Station[];length:number;startCut:number;endCut:number;}
interface Socket {branch:Branch;start:boolean;ring:number[];axis:T.Vector3;angle:number;reach:number;}
interface Joint {p:T.Vector3;r:number;id:number;soma:boolean;sockets:Socket[];}
export function readBranches(data:GeometryData){
  const branches=new Map<number,Branch>();
  for(const [id,x,y,z,r,xx,yy,zz,rr] of data.pieces){
    const info=data.segments[id];
    let b=branches.get(info.section);
    if(!b){b={section:info.section,type:info.type,from:info.from,to:info.to,length:0,startCut:0,endCut:0,
      points:[{p:new T.Vector3(x,y,z),r,s:0,id}]};branches.set(info.section,b);}
    const p=new T.Vector3(xx,yy,zz);b.length+=p.distanceTo(b.points[b.points.length-1].p);
    b.points.push({p,r:rr,s:b.length,id});
  }
  return branches;
}
function interval(b:Branch,s:number){
  let l=1,r=b.points.length-1;
  while(l<r){const m=(l+r)>>1;if(b.points[m].s<s)l=m+1;else r=m;}return l;
}
export function sample(b:Branch,s:number):Station{
  s=bound(s,0,b.length);const j=interval(b,s),a=b.points[j-1],z=b.points[j];
  const u=(s-a.s)/Math.max(1e-12,z.s-a.s);
  return {p:a.p.clone().lerp(z.p,u),r:lerp(a.r,z.r,u),s,id:z.id};
}
export function displayedRadius(r:number,type:number,style:Style){return style==='pedagogique' && type!==1?r*4:r;}
function perpendicular(t:T.Vector3){
  return new T.Vector3(Math.abs(t.x)<.75?1:0,Math.abs(t.x)<.75?0:1,0).addScaledVector(t,-(Math.abs(t.x)<.75?t.x:t.y)).normalize();
}
function jointsFor(data:GeometryData,branches:Map<number,Branch>,style:Style){
  const joints=new Map<number,Joint>();
  for(const [id,x,y,z,r] of data.spheres){
    joints.set(data.segments[id].from,{p:new T.Vector3(x,y,z),r,id,soma:true,sockets:[]});
  }
  for(const b of branches.values()){
    b.startCut=b.endCut=0;
    for(const start of [true,false]){
      const key=start?b.from:b.to, a=b.points[start?0:b.points.length-1];
      let j=joints.get(key);
      if(!j){j={p:a.p.clone(),r:0,id:a.id,soma:false,sockets:[]};joints.set(key,j);}
      if(!j.soma)j.r=Math.max(j.r,displayedRadius(a.r,b.type,style)*1.13);
      j.sockets.push({branch:b,start,angle:0,axis:new T.Vector3(),reach:0,ring:[]});
    }
  }
  for(const [k,j] of joints){
    if(style==='scientifique'||(!j.soma && j.sockets.length<2)){
      if(!j.soma)joints.delete(k);else j.sockets=[];continue;
    }
    const sockets=j.sockets.filter(q=>{
      const opposite=joints.get(q.start?q.branch.to:q.branch.from);
      const fraction=j.soma ? .78 : (opposite?.soma ? .2 : .44);
      q.reach=Math.min(q.branch.length*fraction,j.r*(j.soma?2.16:2.55));
      const cut=sample(q.branch,q.start?q.reach:q.branch.length-q.reach);
      q.axis.subVectors(cut.p,j.p);
      if(q.axis.length()<j.r*1.03)return false;
      if(j.soma){const station=sample(q.branch,q.start?j.r:q.branch.length-j.r);q.axis.subVectors(station.p,j.p);}
      q.axis.normalize();return true;
    });
    for(const q of sockets){
      const angle=Math.min(1.0,...sockets.filter(a=>a!==q).map(a=>a.axis.angleTo(q.axis)*.43));
      q.angle=Math.min(j.soma?.72:.90,angle);
      if(q.angle<.045)continue;
      if(q.start)q.branch.startCut=q.reach;else q.branch.endCut=q.reach;
    }
    j.sockets=sockets.filter(q=>q.angle>=.045);
  }
  return joints;
}
export interface Surface {geo:T.BufferGeometry;faces:Int32Array;owners:Int32Array}
class Builder {
  pos:number[]=[]; rgb:number[]=[]; ids:number[]=[]; triangles:number[]=[]; faces:number[]=[];
  point(p:T.Vector3,c:T.Color,id:number){
    this.pos.push(p.x,p.y,p.z);this.rgb.push(c.r,c.g,c.b);this.ids.push(id);return this.ids.length-1;
  }
  vertex(i:number){return new T.Vector3().fromArray(this.pos,3*i);}
  tri(a:number,b:number,c:number,id:number){this.triangles.push(a,b,c);this.faces.push(id);}
  bridge(a:number[],b:number[],id:number){
    for(let i=0;i<a.length;i++){const k=(i+1)%a.length;this.tri(a[i],a[k],b[i],id);this.tri(a[k],b[k],b[i],id);}
  }
  disk(ring:number[],center:T.Vector3,id:number,c:T.Color,reverse:boolean){
    const k=this.point(center,c,id);
    ring.forEach((v,i)=>{const w=ring[(i+1)%ring.length];this.tri(k,reverse?w:v,reverse?v:w,id);});
  }
}
function tube(builder:Builder,b:Branch,joints:Map<number,Joint>,style:Style){
  const begin=b.startCut,end=b.length-b.endCut, sides=style==='scientifique'?14:24;
  let samples=[sample(b,begin),...b.points.filter(q=>q.s>begin+1e-7 && q.s<end-1e-7),sample(b,end)];
  if(style!=='scientifique'){
    const mix=(a:Station,b:Station,t:number)=>({p:a.p.clone().lerp(b.p,t),r:lerp(a.r,b.r,t),s:lerp(a.s,b.s,t),id:t<.5?a.id:b.id});
    // Two corner-cutting passes round the reconstructed polyline. Ends still meet the cuff rings.
    for(let k=0;k<(b.points.length>1200?1:2);k++){
      const smooth=[samples[0]];
      for(let i=1;i<samples.length;i++){
        smooth.push(mix(samples[i-1],samples[i],.25),mix(samples[i-1],samples[i],.75));
      }
      smooth.push(samples[samples.length-1]);samples=smooth;
    }
  }
  const color=teinte(b.type);
  let frame:T.Vector3|undefined,previous:number[]|undefined;
  const ends:number[][]=[];
  for(let i=0;i<samples.length;i++){
    const q=samples[i],left=samples[Math.max(0,i-1)],right=samples[Math.min(samples.length-1,i+1)];
    const along=q.p.clone().sub(left.p).normalize().add(right.p.clone().sub(q.p).normalize()).normalize();
    if(along.lengthSq()<.5)along.subVectors(right.p,left.p).normalize();
    frame=frame?frame.addScaledVector(along,-frame.dot(along)):perpendicular(along);
    if(frame.lengthSq()<1e-7)frame=perpendicular(along);frame.normalize();
    const up=new T.Vector3().crossVectors(along,frame),rad=displayedRadius(q.r,b.type,style);
    const ring:number[]=[];
    for(let a=0;a<sides;a++){
      const v=tau*a/sides;
      ring.push(builder.point(q.p.clone().addScaledVector(frame,rad*Math.cos(v)).addScaledVector(up,rad*Math.sin(v)),color,q.id));
    }
    if(i===0||i===samples.length-1)ends.push(ring);
    if(previous){
      const id=sample(b,(left.s+q.s)*.5).id;
      // The voltage mesh has a single electrical owner on every face, including boundaries.
      if(style==='scientifique'){
        const first=previous.map(v=>builder.point(builder.vertex(v),color,id));
        const last=ring.map(v=>builder.point(builder.vertex(v),color,id));
        builder.bridge(first,last,id);
      }else builder.bridge(previous,ring,id);
    }
    previous=ring;
  }
  ends.forEach((ring,i)=>{
    const start=i===0,j=joints.get(start?b.from:b.to);
    const socket=j?.sockets.find(q=>q.branch===b && q.start===start);
    if(socket)socket.ring=ring;
    else {const q=samples[start?0:samples.length-1];builder.disk(ring,q.p,q.id,color,start);}
  });
}
function deform(u:T.Vector3,j:Joint,style:Style){
  if(!j.soma||style==='scientifique')return u.clone().multiplyScalar(j.r).add(j.p);
  const lobes=j.sockets.reduce((v,q)=>v+.16*Math.exp(-8*(1-u.dot(q.axis))),0);
  const relief=.94+lobes+.047*Math.sin(3*u.x+2*u.y)*Math.cos(3*u.z-u.x)+.023*Math.sin(5*u.y-3*u.z);
  return u.clone().multiply(new T.Vector3(1.16,.85,.86)).multiplyScalar(j.r*relief).add(j.p);
}
function surfaceJoint(m:Builder,j:Joint,style:Style,data:GeometryData){
  const count=j.soma?1450:64, c=teinte(data.segments[j.id].type);
  const vertices:T.Vector3[]=[],index=new Map<T.Vector3,number>(),cap=new Map<T.Vector3,Socket>();
  const add=(u:T.Vector3)=>{vertices.push(u);const id=m.point(deform(u,j,style),c,j.id);index.set(u,id);return id;};
  for(let i=0;i<count;i++){
    const y=1-2*(i+.5)/count, rr=Math.sqrt(1-y*y), a=i*2.399963229728653;
    const u=new T.Vector3(rr*Math.cos(a),y,rr*Math.sin(a));
    if(j.sockets.every(q=>q.axis.dot(u)<Math.cos(q.angle+.5/Math.sqrt(count))))add(u);
  }
  for(const q of j.sockets){
    const b=q.branch,station=sample(b,q.start?q.reach:b.length-q.reach);
    const ring=q.ring.slice();
    if(!q.start)ring.reverse();
    const u0=m.vertex(ring[0]).sub(station.p);
    u0.addScaledVector(q.axis,-u0.dot(q.axis)).normalize();
    const v0=new T.Vector3().crossVectors(q.axis,u0), radial:T.Vector3[]=[], rim:number[]=[];
    for(let k=0;k<ring.length;k++){
      const a=tau*k/ring.length, v=u0.clone().multiplyScalar(Math.cos(a)).addScaledVector(v0,Math.sin(a));
      const dir=q.axis.clone().multiplyScalar(Math.cos(q.angle)).addScaledVector(v,Math.sin(q.angle));
      radial.push(v);cap.set(dir,q);rim.push(add(dir));
    }
    const middle=(ids:number[])=>ids.reduce((p,i)=>p.add(m.vertex(i)),new T.Vector3()).divideScalar(ids.length);
    const origin=middle(rim),end=middle(ring),dist=origin.distanceTo(end);
    const tangent=new T.Vector3().crossVectors(m.vertex(ring[0]).sub(end),m.vertex(ring[1]).sub(end)).normalize();
    const ringNormal=new T.Vector3().crossVectors(m.vertex(rim[0]).sub(origin),m.vertex(rim[1]).sub(origin)).normalize();
    const rotation=new T.Quaternion().setFromUnitVectors(ringNormal,tangent);
    const outer=teinte(b.type);
    let prev=rim;
    for(let step=1;step<=16;step++){
      const t=step/16,v=1-t,blend=t*t*(3-2*t);
      const arc=q.reach*(step-.5)/16;
      const owner=t<=.12?j.id:sample(b,q.start?arc:b.length-arc).id;
      const center=origin.clone().multiplyScalar(v*v*(1+2*t)).addScaledVector(end,blend)
        .addScaledVector(q.axis,2.4*v*v*t*dist*.38).addScaledVector(tangent,-2.4*v*t*t*dist*.34);
      const orient=new T.Quaternion().identity().slerp(rotation,blend);
      const next=step===16?ring:rim.map((id,k)=>{
        const a=m.vertex(id).sub(origin),b=m.vertex(ring[k]).sub(end),ra=a.length(),rb=b.length();
        // Positive, monotonically tapered cross-sections prevent pinched or inverted necks.
        const radius=rb+(ra-rb)*v*v*v;
        a.normalize().applyQuaternion(orient);
        const corrected=b.normalize().applyQuaternion(rotation.clone().invert()).applyQuaternion(orient);
        a.lerp(corrected,blend).normalize();
        return m.point(center.clone().addScaledVector(a,radius),c.clone().lerp(outer,blend),owner);
      });
      m.bridge(prev,next,owner);prev=next;
    }
  }
  const hull=new ConvexHull().setFromPoints(vertices);
  for(const face of hull.faces){
    const e=face.edge, a=e.tail().point,b=e.head().point,d=e.next.head().point;
    if(cap.has(a)&&cap.get(a)===cap.get(b)&&cap.get(a)===cap.get(d))continue;
    m.tri(index.get(a)!,index.get(b)!,index.get(d)!,j.id);
  }
}
export function buildSkin(data:GeometryData,branches:Map<number,Branch>,style:Style):Surface{
  const m=new Builder(),joints=jointsFor(data,branches,style);
  for(const b of branches.values())tube(m,b,joints,style);
  for(const j of joints.values())surfaceJoint(m,j,style,data);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(m.pos,3));geo.setAttribute('color',new T.Float32BufferAttribute(m.rgb,3));
  geo.setIndex(m.triangles);geo.computeVertexNormals();geo.computeBoundingSphere();
  // Analytical ambient obscurance: solid angle of nearby junctions and the adjacent neurites.
  const ao=new Float32Array(m.ids.length).fill(1),pos=geo.getAttribute('position'),norm=geo.getAttribute('normal');
  const occluders=[...joints.values()].flatMap(j=>[{p:j.p,r:j.r},...j.sockets.map(q=>{
    const station=sample(q.branch,q.start?q.reach:q.branch.length-q.reach);
    return {p:station.p,r:displayedRadius(station.r,q.branch.type,style)};
  })]);
  const v=new T.Vector3(),n=new T.Vector3(),to=new T.Vector3();
  if(style!=='scientifique'){
    const near=new Map<number,typeof occluders>();
    for(const b of branches.values()){
      const box=new T.Box3().setFromPoints(b.points.map(q=>q.p));
      near.set(b.section,occluders.filter(o=>box.distanceToPoint(o.p)<o.r*5));
    }
    for(let i=0;i<ao.length;i++){
      v.fromBufferAttribute(pos,i);n.fromBufferAttribute(norm,i);let occ=0;
      for(const o of near.get(data.segments[m.ids[i]].section) || occluders){
        to.subVectors(o.p,v);const d2=to.lengthSq(),r2=o.r*o.r;
        if(d2<.00001 || d2>25*r2)continue;
        const d=Math.sqrt(d2);occ+=Math.min(.95,r2/d2)*Math.max(0,n.dot(to)/d+.25*o.r/d);
      }
      ao[i]=Math.max(.38,1-occ*.76);
    }
  }
  geo.setAttribute('ambientVisibility',new T.BufferAttribute(ao,1));
  return {geo,faces:Int32Array.from(m.faces),owners:Int32Array.from(m.ids)};
}
