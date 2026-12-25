// Surfaces. The graphics card draws each one once at load into colour, normal and AO/roughness/metal maps.
import * as THREE from 'three';

export const SUN = new THREE.Vector3(0.52, 0.74, 0.3).normalize();
export const FALLS = [0.62, 1.78, 2.9, 4.05, 5.35]; // where water comes over the dam, in radians

const NOISE = `
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p,float n){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
  #define H(a) hs(mod(i+a,n)+.17)
  return mix(mix(H(vec2(0,0)),H(vec2(1,0)),f.x),mix(H(vec2(0,1)),H(vec2(1,1)),f.x),f.y);}
float fb(vec2 u,float n,int o){float s=0.,a=.5,t=0.;for(int i=0;i<8;i++){if(i>=o)break;s+=a*vn(u*n+float(i)*17.,n);t+=a;n*=2.;a*=.52;}return s/t;}
vec3 vor(vec2 p,float n){vec2 i=floor(p),f=fract(p);float a=9.,b=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),c=mod(i+g,n);float d=length(g+.14+.72*vec2(hs(c+.3),hs(c.yx+9.7))-f);
    if(d<a){b=a;a=d;id=hs(c+4.1);}else if(d<b)b=d;}return vec3(b-a,id,a);}
`;
// Each recipe fills: c colour, h height 0..1, r roughness, m metal, from u in 0..1 (repeats).
const RECIPE = {
  plaster: [4, 0.012, `
    float big=fb(u,3.,5),fine=fb(u,40.,4),trowel=fb(u*vec2(1.,2.)+fb(u,6.,3)*.12,10.,4);
    float gone=smoothstep(.655,.675,fb(u+.31,4.,6));
    vec2 b=u*vec2(8.,16.);b.x+=mod(floor(b.y),2.)*.5;vec2 bf=fract(b);float bid=hs(mod(floor(b),vec2(8.,16.)));
    float mort=smoothstep(0.,.09,min(bf.x,1.-bf.x)*2.)*smoothstep(0.,.13,min(bf.y,1.-bf.y));
    float crack=smoothstep(.012,.0,abs(fb(u+.7,5.,6)-.5))*smoothstep(.5,.62,big);
    h=.62+.16*trowel+.1*fine-crack*.18; r=.86+.1*fine; c=vec3(.93,.915,.885)*(.8+.22*big+.09*fine)*(1.-.35*crack);
    h=mix(h,.12+.26*mort+.12*fine,gone); r=mix(r,.95,gone);
    c=mix(c,mix(vec3(.55,.5,.43),mix(vec3(.62,.34,.23),vec3(.74,.46,.3),bid),mort)*(.7+.45*fine),gone);paintA=1.-gone;`],
  ashlar: [4, 0.02, `
    float row=floor(u.y*8.),x=u.x*4.+mod(row,2.)*.5+hs(vec2(row,3.))*.22;vec2 cell=vec2(mod(floor(x),4.),row);float id=hs(cell+.5),id2=hs(cell+7.7);
    float wob=(fb(u,24.,4)-.5)*.055;vec2 f=vec2(fract(x),fract(u.y*8.));float ex=min(f.x,1.-f.x)*1.,ey=min(f.y,1.-f.y)*.5;
    float e=min(ex,ey)+wob,joint=smoothstep(.012,.05,e),n=fb(u,20.,6),pit=smoothstep(.62,.8,fb(u+.4,48.,3)),strata=fb(u*vec2(1.,5.),6.,5);
    h=joint*(.62+.2*id2+.16*n-.07*pit)+(1.-joint)*.12*n; r=.8+.14*n-.05*id;
    vec3 warm=mix(vec3(.68,.62,.53),vec3(.82,.77,.68),id),cool=vec3(.62,.6,.56);
    c=mix(warm,cool,smoothstep(.55,.9,id2))*(.68+.36*n+.16*strata)*(1.-.13*pit); c=mix(vec3(.54,.49,.41)*(.7+.5*n),c,joint);`],
  tiles: [2.4, 0.05, `
    float K=10.,W=6.;vec2 q=u*vec2(K,W);float col=floor(q.x),jog=(hs(vec2(col,1.))-.5)*.16;q.y+=jog;float row=mod(floor(q.y),W),id=hs(vec2(col,row)+.4);
    float fx=fract(q.x)+(id-.5)*.05,fy=fract(q.y),up=sqrt(max(0.,1.-pow((fx-.5)/.36,2.))),n=fb(u,28.,5),low=fb(u,5.,5);
    float lip=smoothstep(0.,.05,fy);
    h=(.16+.2*(1.-up)*abs(fx-.5))*1.+up*(.5+.22*fy)+.06*n; h*=mix(.72,1.,lip); r=.74+.2*n-.1*id;
    vec3 a=mix(vec3(.62,.36,.24),vec3(.76,.52,.36),id);a=mix(a,vec3(.68,.58,.46),smoothstep(.72,.95,hs(vec2(row,col)+2.)));
    c=a*(.62+.5*n)*(.42+.58*smoothstep(0.,.5,up))*(.62+.38*lip); c=mix(c,vec3(.33,.34,.24)*(.6+.6*n),smoothstep(.56,.75,low)*.5);`],
  cobble: [3, 0.02, `
    vec3 v=vor(u*21.+(fb(u,16.,3)-.5)*.3,21.);float dome=smoothstep(.03,.5,v.x),n=fb(u,30.,5),low=fb(u,4.,4);
    h=dome*(.66+.2*v.y)+.14*n; r=mix(.95,.56+.2*n,dome); c=mix(vec3(.52,.47,.4),vec3(.7,.66,.6),v.y)*(.66+.42*n);
    c=mix(vec3(.42,.38,.32)*(.6+.6*n),c,smoothstep(.03,.2,v.x))*(.84+.26*low);`],
  ripple: [1, 0.05, `h=fb(u,8.,5);r=.1;c=vec3(1.);`],
  planks: [2, 0.012, `
    float k=floor(u.x*8.),f=fract(u.x*8.),id=hs(vec2(k,2.)),gap=smoothstep(0.,.05,min(f,1.-f)),g=fb(vec2(u.x*6.,u.y+id),12.,5),ring=fb(vec2(u.x*3.+id,u.y*.5+id),16.,6);
    h=gap*(.7+.2*ring)+.06*g; r=.68+.24*g; c=vec3(.86,.83,.78)*(.62+.5*ring)*(.86+.22*id)*(.35+.65*gap);`],
  louver: [1.82, 0.03, `
    float f=fract(u.y*26.),g=fb(u*vec2(1.,3.),12.,5),peel=smoothstep(.6,.66,fb(u,9.,5));
    h=smoothstep(0.,.75,f)*(1.-smoothstep(.86,1.,f))*.9+.05*g; r=.55+.3*g+.1*peel; c=mix(vec3(.95)*(.72+.34*g),vec3(.7,.62,.5),peel*.7)*(.3+.7*smoothstep(.0,.35,f));`],
};
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flatCam = new THREE.Camera(), VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';

function pass(renderer, size, type, frag, uniforms, o = {}) {
  const t = new THREE.WebGLRenderTarget(size, size, {
    type, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, colorSpace: o.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace,
    generateMipmaps: !o.raw, minFilter: o.raw ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter, magFilter: o.raw ? THREE.NearestFilter : THREE.LinearFilter,
    anisotropy: o.raw ? 1 : Math.min(16, renderer.capabilities.getMaxAnisotropy()),
  });
  quad.material = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'precision highp float;varying vec2 v;' + frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  const was = renderer.getRenderTarget(); renderer.setRenderTarget(t); renderer.render(quad, flatCam); renderer.setRenderTarget(was); quad.material.dispose();
  return t;
}
function finish(renderer, size, height, depth) { // height map to normals, and to AO from how deep each spot sits
  const u = { H: { value: height.texture }, s: { value: size }, d: { value: depth } };
  const read = 'uniform sampler2D H;uniform float s,d;float g(vec2 o){return texture2D(H,v+o/s).r;}';
  const normalMap = pass(renderer, size, THREE.UnsignedByteType, read + 'void main(){float k=d*s*.5;vec3 n=normalize(vec3((g(vec2(-1,0))-g(vec2(1,0)))*k,(g(vec2(0,-1))-g(vec2(0,1)))*k,1.));gl_FragColor=vec4(n*.5+.5,1.);}', u).texture;
  const orm = pass(renderer, size, THREE.UnsignedByteType, read + `void main(){float h=g(vec2(0)),a=0.;for(int i=0;i<16;i++){float t=float(i)*2.4,r=s*.0035*sqrt(float(i)+1.);a+=clamp((g(vec2(cos(t),sin(t))*r)-h)*2.2,0.,1.);}
    vec4 q=texture2D(H,v);gl_FragColor=vec4(clamp(1.-a/16.*1.25,.38,1.),q.g,q.b,clamp(h,0.,1.));}`, u).texture;
  height.dispose();
  return { normalMap, aoMap: orm, roughnessMap: orm, metalnessMap: orm };
}
export function bake(renderer, name, size) {
  const [tile, depth, code] = RECIPE[name], head = `${NOISE}float paintA=1.;void make(vec2 u,out vec3 c,out float h,out float r,out float m){m=0.;${code}}void main(){vec3 c;float h,r,m;make(v,c,h,r,m);`;
  const height = pass(renderer, size, THREE.HalfFloatType, head + 'gl_FragColor=vec4(h,r,m,1.);}', {}, { raw: true });
  const map = pass(renderer, size, THREE.UnsignedByteType, head + 'gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(2.2)),paintA);}', {}, { srgb: true }).texture;
  return { map, ...finish(renderer, size, height, depth), tile };
}
// Relief for a drawing: dark lines become joints.
export function relief(renderer, map, size) {
  const height = pass(renderer, size, THREE.HalfFloatType, `${NOISE}uniform sampler2D M;void main(){vec3 c=texture2D(M,v).rgb;float l=dot(c,vec3(.33)),n=fb(v,90.,5);gl_FragColor=vec4(smoothstep(.02,.2,l)*.7+n*.3,.5+.34*n,0.,1.);}`, { M: { value: map } }, { raw: true });
  return finish(renderer, size, height, 0.0016);
}

/* ---------- light in the air: distance haze that warms towards the sun ---------- */
const C = THREE.ShaderChunk;
C.fog_pars_vertex = '#ifdef USE_FOG\nvarying float vFogDepth;varying vec3 vFogW;\n#endif';
C.fog_vertex = `#ifdef USE_FOG
  vFogDepth=-mvPosition.z;vec4 fogW=vec4(transformed,1.);
  #ifdef USE_INSTANCING
    fogW=instanceMatrix*fogW;
  #endif
  vFogW=(modelMatrix*fogW).xyz;
#endif`;
C.fog_pars_fragment = '#ifdef USE_FOG\nuniform vec3 fogColor;uniform float fogDensity;varying float vFogDepth;varying vec3 vFogW;\n#endif';
C.fog_fragment = `#ifdef USE_FOG
  float fogD=vFogDepth*fogDensity,fogF=1.-exp(-fogD*fogD-fogD*.35*exp(-max(vFogW.y,0.)*.05));
  float fogS=max(dot(normalize(vFogW-cameraPosition),vec3(${SUN.toArray().map(x => x.toFixed(4))})),0.);
  gl_FragColor.rgb=mix(gl_FragColor.rgb,mix(fogColor,vec3(1.5,1.18,.78),pow(fogS,3.)*.7),fogF);
#endif`;

// Weather on town surfaces, in world space so that the repeat of a map never shows:
// large stains, rain streaks, damp and moss low down and beside the falls.
let grime;
// `deep` (metres) turns on parallax: the eye ray is walked through the height map near the camera, so joints have real depth.
export function weather(renderer, mat, { moss = 1, streak = 1, deep = 0 } = {}) {
  grime ??= pass(renderer, 512, THREE.UnsignedByteType, `${NOISE}void main(){gl_FragColor=vec4(fb(v,4.,6),fb(v+.37,7.,6),fb(v*vec2(1.,1.)+.7,24.,4),1.);}`, {}).texture;
  mat.onBeforeCompile = s => {
    s.uniforms.grime = { value: grime };
    if (deep) s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      vec2 pUv=vMapUv;{vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition),N=normalize(cross(q0,q1)),V=normalize(vViewPosition);vec2 s0=dFdx(vMapUv),s1=dFdy(vMapUv);
        float near=smoothstep(16.,7.,length(vViewPosition)),nv=dot(N,V);
        if(near>0.&&nv>.05){vec3 a=cross(q1,N),b=cross(N,q0),w=-(V-N*nv)/max(nv,.22);float det=dot(q0,a);vec2 go=vec2(dot(w,a*s0.x+b*s1.x),dot(w,a*s0.y+b*s1.y))/det*${deep.toFixed(3)}*near;
          float lay=0.,h=1.-textureGrad(aoMap,pUv,s0,s1).a,was=h;for(int i=0;i<12;i++){if(lay>=h)break;was=h-lay;lay+=1./12.;pUv+=go/12.;h=1.-textureGrad(aoMap,pUv,s0,s1).a;}
          float over=lay-h;pUv-=go/12.*clamp(over/max(over+was,1e-4),0.,1.);}}
      #define vMapUv pUv
      #define vNormalMapUv pUv
      #define vAoMapUv pUv
      #define vRoughnessMapUv pUv
      #define vMetalnessMapUv pUv`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D grime;float wet,mossy;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 W=vFogW;vec2 side=vec2(W.x*.74+W.z*.67+W.x*W.z*.004,W.y);
        vec3 g1=texture2D(grime,side*vec2(.031,.043)).rgb,g2=texture2D(grime,W.xz*.047+W.y*.03).rgb,g3=texture2D(grime,side*vec2(.33,.021)).rgb;
        float up=smoothstep(.5,.9,abs(normalize(cross(dFdx(W),dFdy(W))).y)),big=mix(g1.r,g2.r,up);
        wet=0.;float R=length(W.xz);if(R>66.){vec2 d=W.xz/R;${FALLS.map(a => `wet=max(wet,smoothstep(.985,.9985,dot(d,vec2(${Math.cos(a).toFixed(4)},${Math.sin(a).toFixed(4)}))));`).join('')}wet*=smoothstep(66.,78.,R);}
        diffuseColor.rgb*=.74+.52*big;
        float run=smoothstep(.5,.72,g3.g)*(1.-up)*${streak.toFixed(2)};diffuseColor.rgb*=1.-.3*run;
        mossy=clamp(smoothstep(2.6,0.,W.y+(big-.5)*5.)*mix(.75,.3,up)+wet*.9,0.,1.)*smoothstep(.42,.62,mix(g1.g,g2.g,up)+wet*.16)*${moss.toFixed(2)};
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.085,.11,.035)*(.6+1.2*g1.b),mossy*.72);
        diffuseColor.rgb*=1.-.42*wet*smoothstep(.36,.6,g3.r+.12);`)
      .replace('#include <color_fragment>', '#ifdef USE_MAP\nvec3 unpainted=diffuseColor.rgb;\n#endif\n#include <color_fragment>\n#ifdef USE_MAP\ndiffuseColor.rgb=mix(unpainted,diffuseColor.rgb,texture2D(map,vMapUv).a); // bare brick keeps its own colour\n#endif')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor*(.86+.3*g1.b)-wet*.42+mossy*.2,.12,1.);');
  };
  mat.customProgramCacheKey = () => [moss, streak, deep].join();
  return mat;
}

// People and guns share one material. Each part carries [roughness, metal, weave] and the shader adds
// cloth threads or scratches, so no texture is needed however close the camera gets.
export const KIND = { armour: [0.42, 0.1, 0], poly: [0.6, 0, 0.35], metal: [0.32, 0.92, 0], cloth: [0.92, 0, 1], glove: [0.7, 0, 0.7], lens: [0.05, 0.6, 0], glow: [-1, 0, 0] };
// `rim` is the crew colour that catches the outline, `weave` the carbon-fibre normal map drawn in Figma.
const HALF = `float lum=dot(reflectedLight.directDiffuse,vec3(.3,.59,.11))/max(dot(diffuseColor.rgb,vec3(.3,.59,.11)),.02);
        reflectedLight.directDiffuse*=mix(1.,(.45*smoothstep(.12,.2,lum)+.85*smoothstep(.78,.88,lum))/max(lum,.06),.5);`;
export function gear(rim, weave) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.onBeforeCompile = s => {
    s.uniforms.rim = { value: rim }; s.uniforms.weaveT = { value: weave };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 mr;varying vec3 vMr,vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMr=mr;vO=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vMr,vO;uniform vec3 rim;uniform sampler2D weaveT;
      float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
      float bumpH;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float px=length(fwidth(vO)),grain=n3(vO*420.),worn=n3(vO*34.)*.6+n3(vO*90.)*.4,scr=smoothstep(.8,.95,n3(vO*vec3(60.,900.,40.)));
        float weave=sin(vO.x*1500.+vO.z*700.)*sin(vO.y*1500.-vO.z*700.),keep=clamp(1.-px*700.,0.,1.);
        bumpH=mix(grain*.00022+(1.-vMr.z)*scr*-.0001,weave*.0002+n3(vO*vec3(26.,16.,26.))*.004*step(.95,vMr.z),smoothstep(.3,.6,vMr.z))*mix(keep,1.,step(.95,vMr.z)*.5);
        diffuseColor.rgb*=(.8+.34*worn)*(1.+.25*weave*keep*smoothstep(.6,1.,vMr.z));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vMr.x+(worn-.5)*.3+scr*.2*(1.-vMr.z)*keep,.04,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMr.y;')
      .replace('#include <normal_fragment_maps>', `vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);
        vec3 gr=sign(dt)*(dFdx(bumpH)*r1+dFdy(bumpH)*r2);normal=normalize(abs(dt)*normal-gr);
        if(vMr.z>.3&&vMr.z<.5){vec3 an=abs(cross(dFdx(vO),dFdy(vO)));vec2 cu=an.x>an.y&&an.x>an.z?vO.zy:an.y>an.z?vO.xz:vO.xy;normal=normalize(normal+vec3((texture2D(weaveT,cu*20.).xy*2.-1.)*.3,0.));}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=step(vMr.x,-.5)*diffuseColor.rgb*3.2;')
      // Half-stepped sunlight and a crew-coloured rim: the drawn part of the look, on top of the measured part.
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        ${HALF}`)
      .replace('#include <opaque_fragment>', `float edgeF=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        outgoingLight+=rim*pow(edgeF,4.)*(.15+.4*smoothstep(-.3,.6,normal.y))+diffuseColor.rgb*edgeF*edgeF*.45*smoothstep(.6,1.,vMr.z);
        #include <opaque_fragment>`);
  };
  return m;
}

// Operator bodies: the painted sheet as colour, its light and dark as relief, plus real weave up close.
export function hide(rim, map, glow) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0 });
  m.onBeforeCompile = s => {
    s.uniforms.rim = { value: rim }; s.uniforms.sheetT = { value: map }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 sheet;attribute float front;varying vec3 vO;varying vec4 vS;varying float vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;vS=sheet;vF=front;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vO;varying vec4 vS;varying float vF;uniform vec3 rim;uniform sampler2D sheetT;
        vec3 worn(vec2 o,float k){return mix(texture2D(sheetT,vS.xy+o),texture2D(sheetT,vS.zw+o*vec2(-1.,1.)),k).rgb;}
        float lumi(vec3 c){return dot(c,vec3(.3,.59,.11));}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float side=smoothstep(.36,.64,vF);vec3 raw=worn(vec2(0.),side);float keep=clamp(1.-length(fwidth(vO))*700.,0.,1.);
        diffuseColor.rgb=pow(raw,vec3(1.08))*1.3*(1.+.16*keep*sin(vO.x*1500.+vO.z*700.)*sin(vO.y*1500.-vO.z*700.));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness-.3*smoothstep(.16,.5,lumi(raw));')
      .replace('#include <normal_fragment_maps>', `float L0=sqrt(lumi(raw)),near=clamp(1.6-length(vViewPosition)*.05,0.,1.);
        vec2 hd=vec2(sqrt(lumi(worn(dFdx(vS.xy),side)))-L0,sqrt(lumi(worn(dFdy(vS.xy),side)))-L0)*.012*near;
        vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);normal=normalize(abs(dt)*normal-sign(dt)*(hd.x*r1+hd.y*r2));`)
      .replace('#include <emissivemap_fragment>', glow ? '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=raw*7.*smoothstep(.16,.42,raw.b-raw.g);' : '#include <emissivemap_fragment>')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        ${HALF}`)
      .replace('#include <opaque_fragment>', `float edgeF=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        outgoingLight+=rim*pow(edgeF,4.)*(.12+.38*smoothstep(-.3,.6,normal.y));
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'hide' + glow; return m;
}
