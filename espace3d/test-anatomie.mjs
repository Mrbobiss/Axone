import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
import {fileURLToPath} from 'node:url';

// The renderer's pure geometry module can be exercised without WebGL or NEURON.
const compiled=buildSync({entryPoints:[fileURLToPath(new URL('./anatomie.ts',import.meta.url))],
  bundle:true,platform:'node',format:'esm',write:false}).outputFiles[0].contents;
const {buildSkin,readBranches}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const segments=[
  {type:1,section:0,x:.5,from:1,to:1,center:[0,0,0]},
  {type:3,section:1,x:.25,from:1,to:3,center:[2,0,0]},
  {type:3,section:1,x:.75,from:1,to:3,center:[6,0,0]},
  {type:3,section:2,x:.5,from:3,to:4,center:[11,2,0]},
  {type:3,section:3,x:.5,from:3,to:5,center:[10,-2,0]},
  {type:2,section:4,x:.5,from:1,to:6,center:[-5,0,0]}
];
const data={segments,spheres:[[0,0,0,0,2]],pieces:[
  [1,0,0,0,.4,4,0,0,.3],[2,4,0,0,.3,8,0,0,.2],
  [3,8,0,0,.2,14,4,0,.12],[4,8,0,0,.2,12,-4,0,.1],
  [5,0,0,0,.18,-10,0,0,.14]],points:6,sections:5};
const before=JSON.stringify(data),branches=readBranches(data);
for(const mode of ['scientifique','anatomique','pedagogique']){
  const {geo,faces,owners}=buildSkin(data,branches,mode),idx=geo.index.array,pos=geo.attributes.position;
  assert.equal(idx.length,3*faces.length);
  assert(pos.array.every(Number.isFinite));
  assert.deepEqual(new Set(faces),new Set(segments.map((_,i)=>i)));
  if(mode==='scientifique'){
    for(let i=0;i<idx.length;i++)assert.equal(owners[idx[i]],faces[Math.floor(i/3)]);
    for(let i=0;i<owners.length;i++){
      if(owners[i]===0)assert(Math.abs(Math.hypot(pos.getX(i),pos.getY(i),pos.getZ(i))-2)<1e-5);
      if(owners[i]===1 && pos.getX(i)===4)assert(Math.abs(Math.hypot(pos.getY(i),pos.getZ(i))-.3)<1e-5);
    }
  }else{
    // In this fixture all socket rings can be stitched. Every edge must have two incident faces.
    const edges=new Map();
    for(let i=0;i<idx.length;i+=3)for(let k=0;k<3;k++){
      const a=idx[i+k],b=idx[i+(k+1)%3],edge=[Math.min(a,b),Math.max(a,b)].join('/');
      edges.set(edge,(edges.get(edge)||0)+1);
    }
    assert([...edges.values()].every(count=>count===2),'Ouverture dans une jonction '+mode);
  }
  assert.equal(JSON.stringify(data),before,'La géométrie électrique a été modifiée.');
  geo.dispose();
}
console.log('Rayons scientifiques, identifiants électriques et fermeture des jonctions vérifiés.');
