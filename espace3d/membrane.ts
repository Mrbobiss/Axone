import * as T from 'three';

// A continuous object-space texture keeps the illustrative surface aligned while orbiting.
// Filtering the high frequencies avoids grit on sub-pixel neurites in the whole-cell view.
export function membrane(){
  const mat=new T.MeshPhysicalMaterial({vertexColors:true,roughness:.48,metalness:.035,clearcoat:.22,
    clearcoatRoughness:.44,side:T.DoubleSide});
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      varying vec3 tissuePosition;
      attribute float ambientVisibility;
      varying float localVisibility;`).replace('#include <begin_vertex>',`#include <begin_vertex>
      tissuePosition=position; localVisibility=ambientVisibility;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 tissuePosition; varying float localVisibility;
      float randomCell(vec3 p){
        p=fract(p*vec3(.1031,.11369,.13787)); p+=dot(p,p.yzx+19.19);
        return fract((p.x+p.y)*p.z);
      }
      vec4 tissueNoise(vec3 p){
        vec3 i=floor(p),f=fract(p),u=f*f*(3.-2.*f),du=6.*f*(1.-f);
        float a=randomCell(i),b=randomCell(i+vec3(1,0,0)),c=randomCell(i+vec3(0,1,0)),d=randomCell(i+vec3(1,1,0));
        float e=randomCell(i+vec3(0,0,1)),g=randomCell(i+vec3(1,0,1)),h=randomCell(i+vec3(0,1,1)),j=randomCell(i+1.);
        float ab=mix(a,b,u.x),cd=mix(c,d,u.x),eg=mix(e,g,u.x),hj=mix(h,j,u.x);
        float lo=mix(ab,cd,u.y),hi=mix(eg,hj,u.y);
        return vec4(mix(lo,hi,u.z),du*vec3(mix(mix(b-a,d-c,u.y),mix(g-e,j-h,u.y),u.z),
          mix(cd-ab,hj-eg,u.z),hi-lo));
      }`).replace('#include <color_fragment>',`#include <color_fragment>
      vec3 tissue=tissuePosition;
      float footprint=max(length(dFdx(tissue)),length(dFdy(tissue)));
      vec4 base=tissueNoise(tissue*1.14);
      vec4 fold=tissueNoise(tissue*vec3(1.05,3.8,2.1)+base.x*1.8);
      vec4 grain=tissueNoise(tissue*12.7+fold.x*.55);
      float fine=1.-smoothstep(.018,.09,footprint),mid=1.-smoothstep(.08,.6,footprint);
      vec3 grad=mid*(.040*base.yzw+.042*fold.yzw*vec3(1.05,3.8,2.1)) + fine*.115*grain.yzw;
      diffuseColor.rgb*=1.+mid*((base.x-.5)*.19+(fold.x-.5)*.095)+fine*(grain.x-.5)*.075;
      `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      vec3 viewGradient=mat3(viewMatrix)*grad;
      normal=normalize(normal-viewGradient+normal*dot(normal,viewGradient));
      `).replace('#include <aomap_fragment>',`#include <aomap_fragment>
      reflectedLight.indirectDiffuse*=localVisibility;
      reflectedLight.indirectSpecular*=localVisibility;
      `);
  };
  return mat;
}
