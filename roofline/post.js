// The picture after the scene: contact shadows, focus, speed blur, bloom, ACES tone mapping, edge smoothing.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';

const VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const DEPTH = `uniform sampler2D D;uniform vec2 nf,tn;
  float lin(vec2 u){float z=texture2D(D,u).r*2.-1.;return 2.*nf.x*nf.y/(nf.y+nf.x-z*(nf.y-nf.x));}
  vec3 at(vec2 u){float z=lin(u);return vec3((u*2.-1.)*tn*z,z);}`;
const shader = (fragmentShader, uniforms) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false }));

class ScenePass extends Pass { // draws the scene once and does all depth work from that one drawing
  constructor(scene, camera, lite) {
    super(); this.scene = scene; this.camera = camera; this.ao = true;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: lite ? 2 : 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    this.a = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }); this.b = this.a.clone();
    const D = { value: this.rt.depthTexture }, nf = this.nf = { value: new THREE.Vector2() }, tn = this.tn = { value: new THREE.Vector2() }, px = this.px = { value: new THREE.Vector2() };
    this.look = { aim: { value: 0 }, rush: { value: 0 }, useAO: { value: 1 }, t: { value: 0 }, heat: { value: [0, 1, 2].map(() => new THREE.Vector3()) } };
    this.qAO = shader(`varying vec2 v;${DEPTH}
      void main(){vec3 p=at(v);if(p.z>150.){gl_FragColor=vec4(1.);return;}
        vec3 n=normalize(cross(dFdy(p),dFdx(p)));if(n.z>0.)n=-n;
        float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))),R=clamp(p.z*.09,.16,1.1),o=0.;
        for(int i=0;i<${lite ? 8 : 14};i++){float t=(float(i)+j)*2.39996,r=R*sqrt((float(i)+.5)/${lite ? 8 : 14}.);vec2 q=v+vec2(cos(t),sin(t))*r/(p.z*tn*2.);
          vec3 d=at(q)-p;float l=length(d);o+=max(0.,dot(d,n)/(l+1e-4)-.12)*smoothstep(R*2.,R*.4,l);}
        gl_FragColor=vec4(clamp(1.-o*${(2.5 / (lite ? 8 : 14)).toFixed(3)},0.,1.));}`, { D, nf, tn });
    this.qBlur = shader(`varying vec2 v;uniform sampler2D A;uniform vec2 px;${DEPTH}
      void main(){float z=lin(v),s=0.,w=0.;for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){vec2 u=v+(vec2(x,y)+.5)*px;float k=max(1e-3,1.-abs(lin(u)-z)/(z*.03));s+=texture2D(A,u).r*k;w+=k;}gl_FragColor=vec4(s/w);}`, { D, nf, tn, px, A: { value: this.a.texture } });
    this.qMix = shader(`varying vec2 v;uniform sampler2D S,A;uniform float aim,rush,useAO,t;uniform vec2 px;uniform vec3 heat[3];${DEPTH}
      vec3 tap(vec2 u){return min(texture2D(S,u).rgb,vec3(40.))*mix(vec3(1.),.12+.88*pow(vec3(texture2D(A,u).r),vec3(1.2,1.38,1.55)),useAO);} // light that finds its way into a corner has bounced off warm stone
      // Pen line where one thing ends in front of another. 1/depth is flat across any flat surface, so walls stay clean.
      float pen(vec2 u){float d=1./lin(u),e=0.;vec2 o=px*.5;e=max(abs(1./lin(u+vec2(o.x,0.))+1./lin(u-vec2(o.x,0.))-2.*d),abs(1./lin(u+vec2(0.,o.y))+1./lin(u-vec2(0.,o.y))-2.*d))/d;return smoothstep(.02,.12,e)*smoothstep(70.,18.,1./d)*step(1.2,1./d);}
      void main(){vec2 v0=v;for(int i=0;i<3;i++){vec2 h=(v-heat[i].xy)*vec2(tn.x/tn.y,1.);float k=heat[i].z*smoothstep(1.,.2,length(h*vec2(1.6,1.))/max(heat[i].z*.09,1e-4));if(heat[i].z>0.)v0+=vec2(sin(v.y*190.-t*31.),cos(v.x*150.+t*23.))*.0016*min(k,1.5);}
        vec3 c=tap(v0);c=mix(c,c*vec3(.1,.11,.16),pen(v0)*.62);vec2 q=v-.5;float e=dot(q,q),n=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));
        if(rush>.01){float k=rush*smoothstep(.05,.45,e)*.07;vec3 s=c;for(int i=1;i<8;i++)s+=tap(v-q*k*(float(i)+n)/7.);c=s/8.;}
        if(aim>.02){float z=lin(v),f=lin(vec2(.5,.5));f=max(f,6.);float co=clamp(abs(1./z-1./f)*2.2,0.,1.)*aim*.0075;
          if(co>.0006){vec3 s=c;float w=1.;for(int i=1;i<20;i++){float t=(float(i)+n)*2.39996,r=sqrt(float(i)/20.);vec2 u=v+vec2(cos(t),sin(t)*tn.x/tn.y)*r*co;float ok=lin(u)>z*.8||z>f?1.:.15;s+=tap(u)*ok;w+=ok;}c=s/w;}}
        float g=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(g),c,.94);c*=mix(vec3(.93,.98,1.07),vec3(1.05,1.,.94),smoothstep(.02,.7,g));
        gl_FragColor=vec4(max(c*(1.-e*.62),0.),1.);}`, { S: { value: this.rt.texture }, A: { value: this.b.texture }, D, nf, tn, px, ...this.look });
  }
  setSize(w, h) { this.rt.setSize(w, h); const a = Math.ceil(w / 2), b = Math.ceil(h / 2); this.a.setSize(a, b); this.b.setSize(a, b); this.px.value.set(1 / a, 1 / b); }
  render(renderer, write) {
    const c = this.camera, t = Math.tan(c.fov * Math.PI / 360); this.nf.value.set(c.near, c.far); this.tn.value.set(t * c.aspect, t);
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(this.scene, c);
    this.look.useAO.value = +this.ao;
    if (this.ao) { renderer.setRenderTarget(this.a); this.qAO.render(renderer); renderer.setRenderTarget(this.b); this.qBlur.render(renderer); }
    renderer.setRenderTarget(this.renderToScreen ? null : write); this.qMix.render(renderer);
  }
}
export function makePost(renderer, scene, camera, lite) {
  const comp = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })), main = new ScenePass(scene, camera, lite);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.55, 1.15);
  const quick = new FXAAPass(), fine = lite ? null : new SMAAPass();
  comp.addPass(main); comp.addPass(bloom); comp.addPass(new OutputPass()); comp.addPass(quick); if (fine) comp.addPass(fine);
  return { comp, main, look: main.look, edges(best) { if (fine) fine.enabled = best; quick.enabled = !fine || !best; }, size(w, h, ratio) { comp.setPixelRatio(ratio); comp.setSize(w, h); if (lite) bloom.setSize(w * ratio / 2, h * ratio / 2); } };
}
