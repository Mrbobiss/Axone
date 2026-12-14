import * as T from 'three';
export const roles:Record<string,string>={
  'Noyau':'Il contient l’ADN de la cellule.',
  'Mitochondries':'Leurs membranes internes repliées participent à la production d’ATP.',
  'Réticulum endoplasmique':'Ce réseau membranaire participe à la synthèse des protéines et au stockage du calcium.',
  'Appareil de Golgi':'Ses sacs aplatis modifient et trient les molécules à transporter.',
  'Cytoplasme':'Il comprend le cytosol et les organites situés hors du noyau.'
};
function material(color:number){
  return new T.MeshStandardMaterial({color,roughness:.47,metalness:.03,side:T.DoubleSide});
}
export function interieur(center:T.Vector3,r:number){
  const root=new T.Group();root.position.copy(center);root.scale.setScalar(r);
  const sphere=new T.SphereGeometry(1,36,24);
  function part(name:string,geometry:T.BufferGeometry,mat:T.Material,parent:T.Object3D=root){
    const m=new T.Mesh(geometry,mat);m.userData.organelle=name;m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
  }
  function ellipsoid(name:string,x:number,y:number,z:number,a:number,b:number,c:number,mat:T.Material,parent:T.Object3D=root){
    const m=part(name,sphere,mat,parent);m.position.set(x,y,z);m.scale.set(a,b,c);return m;
  }
  const nucleus=material(0x9e94be);
  ellipsoid('Noyau',-.14,.02,.025,.423,.385,.345,nucleus);
  ellipsoid('Noyau',-.22,.07,.29,.135,.12,.099,material(0x77638e));
  const pores=material(0xbcb2ce);
  const rim=new T.TorusGeometry(.016,.004,6,12);
  for(let i=0;i<60;i++){
    const y=1-2*(i+.5)/60,a=i*2.39996,rr=Math.sqrt(1-y*y),n=new T.Vector3(rr*Math.cos(a),y,rr*Math.sin(a));
    const m=part('Noyau',rim,pores);m.position.copy(n).multiply(new T.Vector3(.424,.386,.346)).add(new T.Vector3(-.14,.02,.025));
    m.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),n);
  }
  function sheet(name:string,radius:number,arc:number,width:number,level:number,group:T.Group,mat:T.Material){
    const points:number[]=[],idx:number[]=[];const rows=32,rings=12;
    for(let i=0;i<=rows;i++){
      const u=i/rows,a=arc*(u-.5),taper=.12+.88*Math.sin(Math.PI*u)**.52;
      for(let j=0;j<rings;j++){
        const v=2*Math.PI*j/rings,rad=radius+width*taper*Math.cos(v);
        points.push(rad*Math.sin(a),level+.025*Math.cos(2.4*a)+.014*taper*Math.sin(v),rad*Math.cos(a)-radius);
      }
      if(i)for(let j=0;j<rings;j++){
        const b=i*rings+j,c=i*rings+(j+1)%rings;idx.push(b-rings,b,c-rings,b,c,c-rings);
      }
    }
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(points,3));geo.setIndex(idx);geo.computeVertexNormals();
    part(name,geo,mat,group);
  }
  const golgi=new T.Group();golgi.position.set(.35,-.18,.23);golgi.rotation.set(.24,.5,.5);root.add(golgi);
  for(let i=0;i<5;i++)sheet('Appareil de Golgi',.25+i*.009,2.4,.071,i*.04,golgi,material(0xdcb96d-i*0x040400));
  const reticulum=new T.Group();reticulum.position.set(-.21,.46,.13);reticulum.rotation.set(.63,-.25,-.16);root.add(reticulum);
  const er=material(0x6da6ab);
  for(let i=0;i<4;i++)sheet('Réticulum endoplasmique',.45,2.03,.095,i*.043,reticulum,er);
  const tube=(name:string,points:T.Vector3[],r:number,mat:T.Material,group:T.Group)=>
    part(name,new T.TubeGeometry(new T.CatmullRomCurve3(points),Math.max(14,points.length*2),r,8,false),mat,group);
  for(let i=0;i<6;i++){
    const x=(i-2.5)*.11;
    tube('Réticulum endoplasmique',[new T.Vector3(x,0,-.04),new T.Vector3(x+.035,.045,-.07),
      new T.Vector3(x-.025,.1,-.05),new T.Vector3(x,.145,-.025)],.011,er,reticulum);
  }
  const ribosomes=new T.InstancedMesh(new T.IcosahedronGeometry(.006,1),material(0xacc5be),100);
  ribosomes.userData.organelle='Réticulum endoplasmique';reticulum.add(ribosomes);
  for(let i=0;i<100;i++){
    const a=2*((i*.618034)%1-.5),rr=.45+.075*Math.sin(i*1.7);
    ribosomes.setMatrixAt(i,new T.Matrix4().makeTranslation(rr*Math.sin(a),.015+.043*(i%4)+.025*Math.cos(2.4*a),rr*Math.cos(a)-.45));
  }
  const buds=material(0xd0a463);
  for(let i=0;i<8;i++){
    const a=i*2.39;ellipsoid('Appareil de Golgi',.26+.047*Math.cos(a),.02+i*.026,-.10+.06*Math.sin(a),.021,.018,.021,buds,golgi);
  }
  const mito=material(0xc97358),matrix=material(0xda9874),crista=material(0xf2c696);
  const envelope=new T.SphereGeometry(1,40,26,Math.PI-.42,Math.PI+.84);
  for(const [x,y,z,angle] of [[.49,.33,.15,-.52],[-.49,-.33,.18,.43],[.06,-.57,.12,-.17],[.17,.21,-.51,1.4]]){
    const g=new T.Group();g.position.set(x,y,z);g.rotation.set(.12,.2,angle);root.add(g);
    const shell=part('Mitochondries',envelope,mito,g);shell.scale.set(.205,.092,.084);
    ellipsoid('Mitochondries',0,0,-.016,.194,.084,.043,matrix,g);
    for(let i=0;i<6;i++){
      const x=(i-2.5)*.052,limit=.066*Math.sqrt(1-(x/.193)**2),sign=i%2?1:-1;
      tube('Mitochondries',[new T.Vector3(x,sign*limit,.024),new T.Vector3(x+.006,sign*.018,.028),
        new T.Vector3(x+.019,-sign*limit*.48,.029),new T.Vector3(x+.024,-sign*limit*.28,.032)],.006,crista,g);
    }
  }
  const fluid=new T.MeshPhysicalMaterial({color:0xc9bb8d,transparent:true,opacity:.105,depthWrite:false,roughness:.68,side:T.BackSide});
  const cyt=ellipsoid('Cytoplasme',0,0,0,.99,.82,.78,fluid);cyt.castShadow=false;cyt.renderOrder=1;
  return root;
}
