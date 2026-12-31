// picture: renderer, light, sky, time of day, and the materials everything is made of
import { W, clamp, lerp, sstep, TAU } from './data.js';
import LAY from './layers.js';
const T = window.THREE;
export const L = {}; LAY.names.forEach((n, i) => { L[n] = i; });
export const Q = { level: 2, tex: 512, shadow: 2048, area: 62, far: 720, tree: 1, crowd: 1, pr: 2 };
export function quality(l) { Q.level = l; Object.assign(Q, [{ tex: 256, shadow: 1024, area: 40, far: 380, tree: .5, crowd: .55, pr: 1.25 }, { tex: 256, shadow: 1536, area: 50, far: 540, tree: .8, crowd: .8, pr: 1.6 }, { tex: 512, shadow: 2048, area: 64, far: 760, tree: 1, crowd: 1, pr: 2 }][l]); }
export const ROOM = 'uniform vec4 uRm,uRs; uniform vec3 uRl; float inRoom(vec3 w){ vec2 d=w.xz-uRm.xy; vec2 q=abs(vec2(dot(d,uRm.zw),dot(d,vec2(-uRm.w,uRm.z)))); vec2 s=smoothstep(uRs.xy+.04,uRs.xy-.04,q); return s.x*s.y*step(uRs.z,w.y)*step(w.y,uRs.w); }\n';     // light inside the family house: a box in the world in which everything is lit by its lamps
export const S = { uRm: { value: new T.Vector4(0, -9999, 1, 0) }, uRs: { value: new T.Vector4(0, 0, 0, 0) }, uRl: { value: new T.Vector3() }, uHero: { value: new T.Vector4(0, 0, 0, 0) },                                        // shared by all shaders
  uTime: { value: 0 }, uSun: { value: new T.Vector3(.5, .7, .3) }, uTop: { value: new T.Color() }, uHor: { value: new T.Color() }, uGlow: { value: new T.Color() }, uSunC: { value: new T.Color() }, uNight: { value: 0 }, uWet: { value: 0 }, uWind: { value: 1 }, uCloud: { value: .4 },
  uArr: { value: null }, uGround: { value: null }, uWn: { value: null }, uWv: { value: null }, uLeaf: { value: null }, uRect: { value: new T.Vector4() }, uGround2: { value: null }, uRect2: { value: new T.Vector4() }, uGround3: { value: null }, uRect3: { value: new T.Vector4() }, uGreen: { value: 1 }, uDirty: { value: 1 }, uTuft: { value: 0 }
};
window.RoomU = { u: { uRm: S.uRm, uRs: S.uRs, uRl: S.uRl }, code: ROOM };
export let renderer, scene, camera, sun, hemi, sky;

/* ---------- distance haze and tone, the same for every material ---------- */
const CH = T.ShaderChunk;
CH.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth;\n#endif'; CH.fog_vertex = '#ifdef USE_FOG\n vFogDepth=length(mvPosition.xyz);\n#endif';
CH.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying float vFogDepth; uniform float fogNear; uniform float fogFar;\n#endif';
CH.fog_fragment = '#ifdef USE_FOG\n float fogF=1.-exp(-pow(max(0.,vFogDepth-fogNear)/fogFar*1.75,1.7)); fogF=max(fogF,smoothstep(fogFar*.86,fogFar*1.02,vFogDepth)); gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,fogF);\n#endif';
CH.tonemapping_pars_fragment = CH.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `vec3 CustomToneMapping( vec3 x ) { x*=toneMappingExposure; const float P=1.,a=1.04,m=.22,l=.40,c=1.13,b=.0; float l0=((P-m)*l)/a,S0=m+l0,S1=m+a*l0,C2=(a*P)/(P-S1); vec3 w0=1.-smoothstep(vec3(0.),vec3(m),x),w2=step(vec3(m+l0),x),w1=1.-w0-w2; vec3 Tt=m*pow(max(x,vec3(0.))/m,vec3(c))+b,Sx=P-(P-S1)*exp(-C2*(x-S0)/P),Lx=m+a*(x-m); vec3 y=Tt*w0+Lx*w1+Sx*w2; float g=dot(y,vec3(.3,.59,.11)); return clamp(mix(vec3(g),y,1.10),0.,1.); }`);

export function start(canvas) {
  renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false }); renderer.toneMapping = T.CustomToneMapping; renderer.toneMappingExposure = 1; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
  scene = new T.Scene(); scene.fog = new T.Fog('#bcd3e2', 12, Q.far); camera = new T.PerspectiveCamera(62, 1, .12, 6000);
  sun = new T.DirectionalLight('#fff', 3); sun.castShadow = true; hemi = new T.HemisphereLight('#bcd8ff', '#8a7a5c', 1.4); scene.add(sun, sun.target, hemi); sun.shadow.bias = -.0004; sun.shadow.normalBias = .035;
  setShadow(); return renderer;
}
// a phone may take the 3D picture away while you are in another app: fetch the pictures again when it comes back
let envAgain = () => { };
export function onLost(gone, back) { const c = renderer.domElement; c.addEventListener('webglcontextlost', e => { e.preventDefault(); gone(); }); c.addEventListener('webglcontextrestored', async () => { try { await textures(''); envAgain(); environment(); back(true); } catch (e) { back(false); } }); }
export function setShadow() { const s = sun.shadow, a = Q.area; s.mapSize.set(Q.shadow, Q.shadow); if (s.map) { s.map.dispose(); s.map = null; } const c = s.camera; c.left = c.bottom = -a; c.right = c.top = a; c.near = 10; c.far = 420; c.updateProjectionMatrix(); s.radius = Q.level > 1 ? 2.2 : 1.4; }
export function size(w, h, pr) { renderer.setPixelRatio(pr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }

/* ---------- pictures ---------- */
const load = u => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('picture ' + u)); i.src = u; });
export async function textures(base, tick) {
  const px = Q.tex, n = LAY.names.length, data = new Uint8Array(px * px * 4 * n), cv = document.createElement('canvas'); cv.width = cv.height = px; const cx = cv.getContext('2d', { willReadFrequently: true }); let k = 0;
  for (const s of LAY.sheets) {
    const [im, mk] = await Promise.all([load(base + 'img/' + s.f + '.webp'), load(base + 'img/' + s.f + 'm.webp')]), P = LAY.px, H = P / 2; cx.imageSmoothingQuality = 'high';
    for (let r = 0; r < s.rows; r++) for (let c = 0; c < LAY.per && k < n; c++, k++) {
      const o = k * px * px * 4; cx.drawImage(im, c * P, r * P, P, P, 0, 0, px, px); const a = cx.getImageData(0, 0, px, px).data; cx.drawImage(mk, c * H, r * H, H, H, 0, 0, px, px); const b = cx.getImageData(0, 0, px, px).data;
      for (let y = 0; y < px; y++) { const q = o + (px - 1 - y) * px * 4, w = y * px * 4; for (let x = 0; x < px * 4; x += 4) { data[q + x] = a[w + x]; data[q + x + 1] = a[w + x + 1]; data[q + x + 2] = a[w + x + 2]; data[q + x + 3] = b[w + x]; } }
      for (let i = 0; i < px; i++) for (let j = 0; j < 4; j++) { const w = px * 4, e = o + (px - 1) * w; data[o + i * 4 + j] = data[o + w + i * 4 + j]; data[e + i * 4 + j] = data[e - w + i * 4 + j]; } for (let i = 0; i < px; i++) for (let j = 0; j < 4; j++) { const q = o + i * px * 4; data[q + j] = data[q + 4 + j]; data[q + px * 4 - 4 + j] = data[q + px * 4 - 8 + j]; } // the outermost line carries a trace of the picture beside it in the sheet
    } tick && tick();
  }
  const t = new T.DataArrayTexture(data, px, px, n); t.format = T.RGBAFormat; t.type = T.UnsignedByteType; t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(Q.level > 1 ? 8 : 4, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; S.uArr.value = t; renderer.initTexture(t); t.image.data = null; t.onUpdate = null;
  const tx = async (f, o = {}) => { const im = await load(base + 'img/' + f), t = new T.Texture(im); Object.assign(t, o); t.needsUpdate = true; return t; };
  S.uGround.value = await tx('ground.webp', { flipY: false, minFilter: T.LinearFilter, generateMipmaps: false, colorSpace: T.NoColorSpace });
  S.uWv.value = await tx('wave.webp', { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter, colorSpace: T.NoColorSpace }); S.uWn.value = await tx('wn.png', { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter, colorSpace: T.NoColorSpace });
  S.uLeaf.value = await tx(Q.level > 0 ? 'leaf.webp' : 'leaf1.webp', { colorSpace: T.SRGBColorSpace, anisotropy: 4 }); S.uRect.value.set(W.x0, W.z0, W.x1 - W.x0, W.z1 - W.z0); for (const i of [2, 3]) if (S['uRect' + i].value.z) S['uGround' + i].value = await tx('ground' + i + '.webp', { flipY: false, minFilter: T.LinearFilter, generateMipmaps: false, colorSpace: T.NoColorSpace }); tick && tick();
}

/* ---------- world: walls, roofs, streets. One stack of pictures, chosen per face ---------- */
const SEE = `uniform vec4 uHero; float ign(){ return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); } float seeT(vec3 vp){ if(uHero.w<.5) return 0.; vec3 h=(viewMatrix*vec4(uHero.xyz,1.)).xyz; float t=dot(vp,h)/dot(h,h); if(t<.05||t>.97) return 0.; return .90*(1.-smoothstep(.26,.70,length(vp-h*t)))*smoothstep(.97,.90,t); } float seeS(vec3 vp){ if(uHero.w<-.5) return 0.; vec3 h=(viewMatrix*vec4(uHero.xyz,1.)).xyz; float t=dot(vp,h)/dot(h,h); if(t<.02||t>.985) return 0.; float k=uHero.w<.5?2.1:1.; return .95*(1.-smoothstep(.70*k,1.5*k,length(vp-h*t)/mix(.75,1.,t)))*smoothstep(.985,.93,t); } float seeW(vec3 vp){ vec3 h=(viewMatrix*vec4(uHero.xyz,1.)).xyz; float t=dot(vp,h)/dot(h,h); if(t<.02||t>.985) return 0.; return .94*(1.-smoothstep(.70,1.5,length(vp-h*t)/mix(.75,1.,t)))*smoothstep(.985,.93,t); }
`;
const HEAD = `uniform sampler2DArray uArr; uniform float uTime,uNight,uWet; uniform vec3 uTop,uHor,uSun;`;
export function worldMaterial(o = {}) {
  const m = new T.MeshLambertMaterial({ side: o.two ? T.DoubleSide : T.FrontSide });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, S);
    s.vertexShader = 'attribute vec4 lay; attribute vec4 col; flat varying float vLay; flat varying float vRnd; varying float vGh; varying vec2 vU2; varying vec4 vC4; varying vec3 vWp; varying vec3 vWn;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLay=lay.x; vRnd=lay.y/255.; vU2=uv; vC4=col; vWp=(modelMatrix*vec4(position,1.)).xyz; vGh=vWp.y-lay.z*.01-lay.w*2.56; vWn=normalize(mat3(modelMatrix)*normal);');
    s.fragmentShader = HEAD + ROOM + (o.see ? SEE : '') + 'flat varying float vLay; flat varying float vRnd; varying float vGh; varying vec2 vU2; varying vec4 vC4; varying vec3 vWp; varying vec3 vWn;\n' + s.fragmentShader.replace('#include <color_fragment>', `${o.see ? `\n if(${o.see > 1 ? 'seeS' : 'abs(vWn.y)<.5&&seeW'}(-vViewPosition)>ign()) discard;` : ''}
 vec4 tx=texture(uArr,vec3(vU2,floor(vLay+.5))); float tn=smoothstep(.60,.93,tx.a), gls=1.-smoothstep(.10,.36,tx.a); vec3 alb=tx.rgb; alb=mix(alb,alb*vC4.rgb*1.17,tn);
 float upf=abs(vWn.y), wl=1.-smoothstep(.3,.65,upf); vec3 nz=texture(uArr,vec3(wl>.5?vec2((vWp.x+vWp.z)*.071,vWp.y*.11):vWp.xz*.031,${L.noise}.)).rgb;
 alb*=mix(.80+.44*nz.r, mix(.55,1.,smoothstep(-.1,1.25,vGh+nz.r*1.3-.35))*(.90+.22*nz.g), wl);
 float ao4=vC4.a; alb*=mix(.35,1.,ao4);
 vec3 Vd=normalize(cameraPosition-vWp), Rr=reflect(-Vd,vWn); vec3 skr=mix(uHor*uHor,uTop*uTop,smoothstep(0.,.7,abs(Rr.y))); float fre=.06+.94*pow(1.-max(0.,dot(Vd,vWn)),5.);
 float wetf=uWet*(1.-wl); float pud=wetf*smoothstep(.40,.62,nz.g*.7+nz.r*.35); alb*=1.-.42*uWet*(.35+.65*(1.-wl)); vec3 add4=skr*(gls*(.10+.8*fre)*(1.-.8*uNight)+pud*(.10+.75*fre)+wetf*.35*fre);
 add4+=gls*uNight*step(.42,vRnd)*mix(vec3(1.,.62,.26),vec3(.95,.86,.70),step(.8,vRnd))*(.55+.6*vRnd)*(.7+.5*nz.r);
 ${o.lit ? 'add4+=alb*uNight*' + o.lit.toFixed(2) + ';' : ''} add4+=alb*uRl*inRoom(vWp-vWn*.03)*(.86+.14*vWn.y);
 diffuseColor=vec4(alb,1.);`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=add4;').replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=mix(.45,1.,ao4);'); };
  m.customProgramCacheKey = () => 'world' + (o.lit || 0) + (o.see ? 's' + o.see : ''); return m;
}
/* ---------- the bare ground ---------- */
export function groundMaterial(o = {}) {
  const m = new T.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 3 });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, S); if (o.map) { s.uniforms.uGround = o.map; s.uniforms.uRect = o.rect; }
    s.vertexShader = 'varying vec3 vWp; varying float vUp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=position; vUp=normal.y;');
    s.fragmentShader = HEAD + 'uniform sampler2D uGround; uniform vec4 uRect; uniform float uGreen; varying vec3 vWp; varying float vUp;\n' + s.fragmentShader.replace('#include <color_fragment>', `
 vec2 gu=(vWp.xz-uRect.xy)/uRect.zw; vec3 g=texture2D(uGround,gu).rgb; float inn=step(0.,gu.x)*step(gu.x,1.)*step(0.,gu.y)*step(gu.y,1.); g=mix(vec3(.55,0.,1.),g,inn);
 vec3 nz=texture(uArr,vec3(vWp.xz*.043,${L.noise}.)).rgb, n2=texture(uArr,vec3(vWp.xz*.0093,${L.noise}.)).rgb; float sel=step(g.r,g.g), w=max(g.r*mix(.75,1.,uGreen),g.g);
 ${o.red ? 'float steep=smoothstep(.93,.78,vUp);' : ''} vec3 a=texture(uArr,vec3(${o.red ? 'mix(vWp.xz,vec2(vWp.x+vWp.z,vWp.y*1.6),step(.5,steep))' : 'vWp.xz'}*.27,mix(${L.earth}.,${L.leaves}.,step(.60${o.red ? '+steep' : ''},nz.g+(1.-g.b)*.5)))).rgb, b=texture(uArr,vec3(${o.red ? 'mix(vWp.xz*.36,vec2(vWp.x*.8+vWp.z*.6,vWp.z*.8-vWp.x*.6)*.21,sel)' : 'vWp.xz*mix(.36,.30,sel)'},mix(${L.grass}.,${o.red ? L.earth : L.sand}.,sel))).rgb;
 b*=mix(vec3(1.),vec3(1.22,1.10,.92),sel); ${o.red ? `a=mix(a,vec3(dot(a,vec3(.3,.59,.11)))*vec3(1.72,.92,.58),${o.red.toFixed(2)}*mix(.72,1.,n2.g)); vec3 far4=texture(uArr,vec3(vWp.xz*.061,mix(${L.grass}.,${L.earth}.,sel))).rgb; float dq=length(cameraPosition-vWp); b=mix(b,mix(b,far4*1.08,.72),smoothstep(12.,70.,dq)); b=mix(b*vec3(1.02,1.10,.80),vec3(dot(b,vec3(.3,.59,.11)))*mix(vec3(2.6,1.62,1.07),vec3(2.4,1.79,1.32),nz.g),sel); b*=mix(1.,.74+.55*n2.g,1.-sel); a*=mix(vec3(1.),vec3(1.62,1.12,.84)*(.82+.30*sin(vWp.y*5.3+nz.r*4.+n2.g*6.)*nz.b),steep); w-=smoothstep(.95,.80,vUp)*.55;` : ''} float k=smoothstep(.30,.62,w+(nz.r-.4)*.55*(1.-abs(w*2.-1.))); vec3 alb=mix(a,b,k); alb*=.74+.52*n2.r; alb*=.82+.36*nz.g; float wt=smoothstep(-.86,-1.16,vWp.y); alb*=mix(1.,.50,wt); alb*=1.-.35*uWet; float ao4=g.b; alb*=mix(.42,1.,ao4);
 vec3 Vd=normalize(cameraPosition-vWp); float fre=pow(1.-max(0.,Vd.y),5.); vec3 skr=mix(uHor*uHor,uTop*uTop,.35); vec3 add4=skr*(wt*(.08+.6*fre)+uWet*smoothstep(.45,.62,nz.r*.6+nz.g*.45)*(.10+.7*fre)*(1.-k*.8)); diffuseColor=vec4(alb,1.);`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=add4;').replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=mix(.5,1.,ao4);').replace('#include <fog_fragment>', CH.fog_fragment.replace(/vFogDepth/g, 'length(cameraPosition-vWp)')); };
  m.customProgramCacheKey = () => 'ground' + (o.red || 0); return m;
}
/* ---------- rice: young green in rows, with water that shows between them ---------- */
export function riceMaterial() {
  const m = new T.MeshLambertMaterial();
  m.onBeforeCompile = s => { Object.assign(s.uniforms, S);
    s.vertexShader = 'varying vec3 vWp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=position;');
    s.fragmentShader = HEAD + 'varying vec3 vWp; uniform float uTuft;\n' + s.fragmentShader.replace('#include <color_fragment>', `
 vec2 p=vWp.xz; float dist=length(cameraPosition-vWp); vec3 Vd=(cameraPosition-vWp)/dist; vec3 n1=texture(uArr,vec3(p*.021,${L.noise}.)).rgb, n2=texture(uArr,vec3(p*.13,${L.noise}.)).rgb; vec3 g=texture(uArr,vec3(p*.42,${L.grass}.)).rgb;
 float row=.5+.5*sin(p.x*22.4+n2.r*2.4), col2=.5+.5*sin(p.y*22.4+n2.g*2.4), pl=mix(row*col2*1.7+n2.b*.4-.2,1.,max(uTuft,smoothstep(14.,46.,dist))); float look=1.-pow(abs(Vd.y),.6)*.55; float wtr=clamp(1.-pl-look*.75,0.,1.)*(1.-smoothstep(10.,34.,dist));
 float wave=sin(p.x*.31+p.y*.17-uTime*1.25+n1.r*5.)*.5+.5; vec3 alb=g*vec3(1.05,1.52,.52)*(.66+.55*n1.g)*(.90+.20*wave); alb=mix(alb,alb*vec3(1.28,1.10,.62),smoothstep(.45,.75,n1.b)*.7); alb=mix(alb,vec3(.13,.10,.06),wtr);
 float fre=pow(1.-max(0.,Vd.y),4.); vec3 add4=mix(uHor*uHor,uTop*uTop,.4)*wtr*(.22+.7*fre); diffuseColor=vec4(alb*(1.-.25*uWet),1.); float ao4=1.;`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=add4;').replace('#include <fog_fragment>', CH.fog_fragment.replace(/vFogDepth/g, 'length(cameraPosition-vWp)')); };
  m.customProgramCacheKey = () => 'rice'; return m;
}
/* ---------- vehicles and things: a small list of materials per point ---------- */
export const MATS = ['paint', 'paint2', 'black', 'glass', 'chrome', 'rubber', 'lamp', 'red', 'amber', 'seat', 'plate', 'dark', 'metal', 'wood', 'cloth', 'white', 'trim', 'skin', 'rope', 'rust', 'leaf', 'stone', 'blue', 'gold'];
const PAL = { paint: ['#888', .32, .15], paint2: ['#f2b01e', .38, .05], black: ['#17181a', .55, 0], glass: ['#0d1417', .06, .1], chrome: ['#c9ccd0', .16, 1], rubber: ['#1b1b1c', .92, 0], lamp: ['#f4f3e6', .12, 0], red: ['#a81313', .25, 0], amber: ['#e07a12', .25, 0], seat: ['#33271f', .7, 0], plate: ['#e9e7dc', .6, 0], dark: ['#0b0b0c', .9, 0], metal: ['#8a8d91', .45, .8], wood: ['#7c5a3a', .8, 0], cloth: ['#b9ad95', .95, 0], white: ['#e9e8e2', .6, 0], trim: ['#a3a6a9', .4, .5], skin: ['#a06a45', .7, 0], rope: ['#a8946a', .95, 0], rust: ['#74401f', .9, .1], leaf: ['#3f6b28', .8, 0], stone: ['#69635c', .95, 0], blue: ['#1f5f9e', .6, 0], gold: ['#d1a23a', .3, .8] };
export function thingMaterial(o = {}) {
  const m = new T.MeshStandardMaterial({ roughness: .6, metalness: 0, envMapIntensity: o.env || .8, side: o.two ? T.DoubleSide : T.FrontSide, ...(o.glass ? { transparent: true, opacity: .36, depthWrite: false } : {}) }), pc = MATS.map(n => { const c = new T.Color(PAL[n][0]); return new T.Vector4(c.r, c.g, c.b, PAL[n][1]); }), pm = MATS.map(n => PAL[n][2]), own = { uPal: { value: pc }, uMet: { value: pm }, uP1: { value: new T.Color(o.paint || '#888') }, uP2: { value: new T.Color(o.paint2 || PAL.paint2[0]) }, uLamp: { value: 0 }, uBrake: { value: 0 } };
  m.userData.u = own; m.onBeforeCompile = s => { Object.assign(s.uniforms, own, { uNight: S.uNight, uWet: S.uWet, uHero: S.uHero, uRm: S.uRm, uRs: S.uRs, uRl: S.uRl });
    s.vertexShader = `varying vec3 vWt; flat varying float vInd; attribute vec2 ma; uniform vec4 uPal[${MATS.length}]; uniform float uMet[${MATS.length}]; uniform vec3 uP1,uP2; varying vec4 vPal; varying vec3 vMa; flat varying float vMi;
#ifdef INST2
attribute vec4 iP1; attribute vec4 iP2;
#endif
uniform float uLamp,uBrake; varying vec2 vLB;
` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
 int mi=int(ma.x+.5); vMi=ma.x; vPal=uPal[mi]; vMa=vec3(uMet[mi],ma.y/255.,0.); vec3 p1=uP1,p2=uP2; vLB=vec2(uLamp,uBrake);
#ifdef INST2
 p1=iP1.rgb;p2=iP2.rgb; vLB=vec2(iP1.a,mod(iP2.a,2.)); float ind=floor(iP2.a*.5+.01); vInd=ind>2.5||ind>1.5&&position.x<0.||ind>.5&&ind<1.5&&position.x>0.?1.:0.;
 vWt=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
#else
 vInd=0.; vWt=(modelMatrix*vec4(position,1.)).xyz;
#endif
 if(mi==0) vPal.rgb=p1; if(mi==1) vPal.rgb=p2;`);
    s.fragmentShader = 'varying vec4 vPal; varying vec3 vMa; flat varying float vMi; varying vec2 vLB; varying vec3 vWt; flat varying float vInd; uniform float uNight,uWet;\n' + ROOM + SEE + s.fragmentShader.replace('#include <color_fragment>', 'if(seeT(-vViewPosition)>ign()) discard; diffuseColor.rgb=vPal.rgb*mix(.35,1.,vMa.y); float mi=floor(vMi+.5);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(vPal.a,vPal.a*.6,uWet);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMa.x;').replace('#include <emissivemap_fragment>', 'if(mi==6.) totalEmissiveRadiance+=vec3(1.,.90,.68)*vLB.x*2.4; totalEmissiveRadiance+=diffuseColor.rgb*uRl*inRoom(vWt)*vMa.y; if(mi==7.) totalEmissiveRadiance+=vec3(1.,.05,.03)*(vLB.x*.35+vLB.y*1.6); if(mi==8.) totalEmissiveRadiance+=vec3(1.,.45,.05)*vInd*1.7;').replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=vMa.y; reflectedLight.indirectSpecular*=vMa.y;'); };
  if (o.inst) m.defines = { ...(m.defines || {}), INST2: 1 }; m.customProgramCacheKey = () => 'thing' + (o.inst ? 1 : 0) + (o.glass ? 'g' : ''); return m;
}
/* ---------- leaves: cut-out pictures that sway ---------- */
export function leafMaterial(o = {}) {
  const m = new T.MeshLambertMaterial({ side: T.DoubleSide, alphaTest: .42, map: S.uLeaf.value });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, { uTime: S.uTime, uWind: S.uWind, uSun: S.uSun, uWet: S.uWet, uHero: S.uHero });
    s.vertexShader = 'attribute float sway; uniform float uTime,uWind; varying float vSh; varying vec3 vWn2;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
 vec3 ip=vec3(0.); float isc=1.;
#ifdef USE_INSTANCING
 ip=instanceMatrix[3].xyz; isc=length(instanceMatrix[1].xyz);
#endif
 float ph=ip.x*.13+ip.z*.17; float sw=sway*uWind; transformed.x+=sw*(sin(uTime*1.1+ph+position.y*.12)*.16+sin(uTime*2.7+ph*3.+position.x*1.3)*.055); transformed.z+=sw*(cos(uTime*.9+ph*1.3)*.12+sin(uTime*3.1+ph+position.z*1.7)*.05); transformed.y+=sw*sin(uTime*2.1+ph*2.+position.x+position.z)*.05; vSh=clamp(sway*1.4+.25,0.,1.); vWn2=normal;`);
    s.fragmentShader = 'varying float vSh; varying vec3 vWn2; uniform vec3 uSun; uniform float uWet;\n' + SEE + s.fragmentShader.replace('#include <map_fragment>', `float ed=length(vViewPosition); if(ed<2.6&&ign()>(ed-1.2)/1.4||seeT(-vViewPosition)>ign()) discard; vec4 lt=texture2D(map,vMapUv,-.35); diffuseColor*=lt; float lg=dot(diffuseColor.rgb,vec3(.3,.59,.11)); diffuseColor.rgb=mix(vec3(lg),diffuseColor.rgb,.80)*vec3(.98,.90,.92)*(1.-.2*uWet);`).replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal=normalize(vNormal);').replace('#include <aomap_fragment>', `float bk=max(0.,dot(normalize(vViewPosition),-normalize((viewMatrix*vec4(uSun,0.)).xyz))); reflectedLight.directDiffuse+=diffuseColor.rgb*directLight.color*pow(bk,3.)*.10; reflectedLight.indirectDiffuse*=mix(.55,1.05,vSh);`); };
  m.customProgramCacheKey = () => 'leaf'; return m;
}
/* ---------- water ---------- */
export function waterMaterial(canal) {
  return new T.ShaderMaterial({ fog: true, transparent: !canal, uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), ...S, uCan: { value: canal ? 1 : 0 } }, vertexShader: `varying vec3 vWp;
${CH.fog_pars_vertex}
 void main(){ vec4 w=modelMatrix*vec4(position,1.); vWp=w.xyz; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;
${CH.fog_vertex}
 }`, fragmentShader: `uniform sampler2D uWn,uWv,uGround; uniform vec4 uRect; uniform float uTime,uNight,uCan,uDirty,uWet; uniform vec3 uTop,uHor,uSun,uSunC,uGlow; varying vec3 vWp;
${CH.fog_pars_fragment}
 vec3 wv(vec2 p,float s,vec2 v,float c,float q){ mat2 m=mat2(c,q,-q,c); vec3 t=texture2D(uWv,(m*p)*s+v*uTime).xyz-.5; return vec3(t.xy*m,t.z); }
 void main(){ vec2 p=vWp.xz; float dist=length(cameraPosition-vWp); vec2 gu=(p-uRect.xy)/uRect.zw; float inn=step(0.,gu.x)*step(gu.x,1.)*step(0.,gu.y)*step(gu.y,1.); vec3 gm=texture2D(uGround,gu).rgb; float d=mix(1.,gm.r,inn); float beach=mix(0.,gm.g,inn);
 float t=uTime,far=smoothstep(25.,380.,dist); vec3 a=wv(p,.027,vec2(.010,.016),1.,0.),b=wv(p,.071,vec2(-.021,.028),.82,.57),c=wv(p,.231,vec2(.05,-.06),.53,-.85),e=wv(p,.0061,vec2(.0016,.003),.94,-.34);
 float calm=mix(1.,.38,uCan); vec2 sl=(a.xy*.52+b.xy*.46+c.xy*.36*(1.-far*.8)+e.xy*.22)*calm*(1.+.5*uWet); float hh=a.z*.55+b.z*.35+e.z*.5; vec3 N=normalize(vec3(-sl.x,1.,-sl.y)),V=normalize(cameraPosition-vWp);
 float nv=max(0.,dot(N,V)),fr=.02+.98*pow(1.-nv,5.); fr*=mix(1.,.62,far); vec3 R=reflect(-V,N); R.y=abs(R.y); vec3 sk=mix(uHor,uTop,pow(clamp(R.y*1.25,0.,1.),.62)); sk+=uGlow*pow(max(0.,dot(normalize(vec3(R.x,R.y*.6,R.z)),uSun)),7.)*.5;
 vec3 deep=mix(vec3(.105,.255,.285),vec3(.02,.04,.06),uNight), shal=mix(vec3(.40,.455,.36),vec3(.04,.06,.07),uNight); vec3 col=mix(shal,deep,smoothstep(.02,.62,d)); col+=vec3(.035,.10,.085)*smoothstep(-.05,.32,hh)*(1.-.7*far)*(1.-uNight*.9)*(1.-uCan);
 if(uCan>.5){ vec3 bad=mix(vec3(.13,.115,.065),vec3(.02,.022,.018),uNight), good=mix(vec3(.13,.30,.22),vec3(.02,.05,.05),uNight); col=mix(good,bad,uDirty); col*=.9+.5*(a.x+b.y); float sc=smoothstep(.56,.70,texture2D(uWn,p*.03).x+b.x*.2)*uDirty; col=mix(col,vec3(.20,.21,.10)*(1.-.8*uNight),sc*.7); fr*=mix(1.,.55,uDirty); }
 col*=.55+.45*clamp(uSun.y*2.+.3,0.,1.); col=mix(col,sk,clamp(fr*.94,0.,1.)); float sg=max(0.,dot(R,uSun)),gl=pow(sg,mix(420.,110.,far))+.05*pow(sg,28.); col+=uSunC*gl*(1.35-uCan)*(1.-uNight*.9);
 float sd=d*24.; float w1=sin(sd*1.05-t*.95+a.x*7.+e.x*9.), fo=0.; if(uCan<.5){ float lace=texture2D(uWn,p*.21+sl*.2).y; fo=smoothstep(.55,.98,w1)*smoothstep(7.5,.4,sd)*smoothstep(.40,.62,lace+.16*w1)+smoothstep(.95,.05,sd+.35*sin(t*.8+p.x*.35+p.y*.3))*(.45+.6*smoothstep(.35,.62,lace)); fo*=inn; fo+=smoothstep(.27,.42,hh)*smoothstep(.45,.70,lace)*.5*(1.-.6*far)*smoothstep(.35,1.,d); } col=mix(col,vec3(.93,.95,.94)*mix(1.,.16,uNight),clamp(fo,0.,.92));
 if(uWet>.05){ float rr=texture2D(uWn,p*.9+t*.4).x; col+=uWet*.10*smoothstep(.66,.8,rr)*(1.-far); }
 float al=uCan>.5?1.:mix(smoothstep(-.02,.16,d),1.,max(1.-beach,fo)); gl_FragColor=vec4(col,clamp(max(al,fr*.8),0.,1.));
${CH.fog_fragment.replace(/vFogDepth/g, 'dist')}
 }` });
}
/* ---------- sky ---------- */
function skyMesh() {
  const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, depthTest: false, toneMapped: false, uniforms: S, vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*100.,1.); gl_Position=p.xyww; }', fragmentShader: `varying vec3 vD; uniform vec3 uTop,uHor,uSun,uSunC,uGlow; uniform float uTime,uNight,uCloud,uWet; uniform sampler2DArray uArr;
 float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*45758.5); }
 void main(){ vec3 d=normalize(vD); float y=max(0.,d.y); vec3 c=mix(uHor,uTop,pow(smoothstep(0.,.75,y),.72)); float s=max(0.,dot(d,uSun)); c+=uGlow*(pow(s,6.)*.42+pow(s,42.)*.35)*(1.-.6*uWet); 
 if(uNight>.03&&d.y>.02){ vec2 q=d.xz/(d.y+.25)*92.; vec2 i=floor(q); float r=h(i); float st=smoothstep(.985,1.,r)*smoothstep(.42,.05,length(fract(q)-.5)); c+=st*uNight*(.5+.5*sin(uTime*2.+r*90.))*smoothstep(.02,.25,d.y); vec3 mo=normalize(vec3(.45,.62,.55)); float md=dot(d,mo); c+=uNight*(smoothstep(.99955,.9997,md)*vec3(.95,.95,.88)+pow(max(0.,md),90.)*.10); }
 float sd=smoothstep(.99965,.99985,dot(d,uSun)); c+=uSunC*sd*3.*(1.-uCloud*uWet);
 if(d.y>.005){ vec2 q=d.xz/(d.y+.12); vec4 n=texture(uArr,vec3(q*.085+uTime*.0009,${L.noise}.)); vec4 n2=texture(uArr,vec3(q*.27-uTime*.0006,${L.noise}.)); float k=sqrt(n.r)*.72+sqrt(n2.g)*.34; float cv=smoothstep(.66-uCloud*.40,.90-uCloud*.34,k)*smoothstep(.0,.16,d.y); float lit=.80+.24*(1.-smoothstep(.55,1.,k)); vec3 cc=mix(uHor*.96+.04,vec3(1.),.62*(1.-uNight))*mix(1.,.62,uWet)*lit; cc+=uGlow*pow(s,4.)*.30; cc=mix(cc,uTop*1.5+.02,uNight*.8); c=mix(c,cc,cv*mix(.86,.97,uWet)); }
 gl_FragColor=vec4(c,1.); }` }); const g = new T.Mesh(new T.IcosahedronGeometry(10, 3), m); g.frustumCulled = false; g.renderOrder = -10; return g;
}
/* ---------- the hours of the day ---------- */
// hour, top, horizon, glow round the sun, sunlight, strength, light from the sky, from the ground, strength, exposure
const DAY = [[0, '#0a1430', '#1a2a48', '#000000', '#8fb0ea', 1.05, '#4d6aa8', '#2c3140', 1.25, 1.14], [4.8, '#0e1a38', '#28385a', '#1a0d08', '#8fb0ea', .95, '#506aa6', '#2e323f', 1.25, 1.12], [6.0, '#4a6a9e', '#e8b48c', '#ff8a3c', '#ffb070', 1.2, '#9fb0d0', '#7a6550', 1.1, 1.02], [7.2, '#5b93cf', '#f0dcc0', '#ffb566', '#ffd9a8', 2.9, '#b7cbe6', '#927a58', 1.25, 1.], [10, '#3f8ad2', '#cfe3ee', '#fff0d0', '#fff1d8', 3.9, '#bcd6f2', '#9a8763', 1.35, .97], [14, '#3b86d0', '#cfe2ec', '#fff0d0', '#fff0d6', 4.0, '#bcd6f2', '#a08c66', 1.35, .97], [16.4, '#4a8ccb', '#ecdcc2', '#ffc070', '#ffdca6', 3.7, '#b9cfe8', '#a08660', 1.3, .98], [17.8, '#4f74b0', '#f6b377', '#ff7a2c', '#ffa85c', 2.6, '#a9b2d0', '#8d6d50', 1.2, 1.0], [18.6, '#3c4c80', '#e2805a', '#ff5a24', '#ff7a44', 1.0, '#8088b4', '#5f4a48', 1.05, 1.04], [19.3, '#1a2650', '#4a4466', '#401c18', '#8fb0ea', .8, '#5a69a4', '#38343f', 1.25, 1.12], [21, '#0a1430', '#1a2a48', '#000000', '#8fb0ea', 1.05, '#4d6aa8', '#2c3140', 1.25, 1.14], [24, '#0a1430', '#1a2a48', '#000000', '#8fb0ea', 1.05, '#4d6aa8', '#2c3140', 1.25, 1.14]];
const ca = new T.Color(), cb = new T.Color(), mixc = (o, a, b, t, lin) => { ca.set(a); cb.set(b); if (!lin) { ca.convertLinearToSRGB(); cb.convertLinearToSRGB(); } o.r = lerp(ca.r, cb.r, t); o.g = lerp(ca.g, cb.g, t); o.b = lerp(ca.b, cb.b, t); return o; };
const greyC = new T.Color();
export const light = { hour: 9, rain: 0, sunDir: new T.Vector3() };
export function setTime(h, rain = 0) {
  h = ((h % 24) + 24) % 24; light.hour = h; light.rain = rain; let i = 0; while (i < DAY.length - 2 && DAY[i + 1][0] <= h) i++; const a = DAY[i], b = DAY[i + 1], t = clamp((h - a[0]) / (b[0] - a[0]));
  mixc(S.uTop.value, a[1], b[1], t); mixc(S.uHor.value, a[2], b[2], t); mixc(S.uGlow.value, a[3], b[3], t); mixc(sun.color, a[4], b[4], t, 1); sun.intensity = lerp(a[5], b[5], t) * lerp(1, .22, rain); mixc(hemi.color, a[6], b[6], t, 1); mixc(hemi.groundColor, a[7], b[7], t, 1); hemi.intensity = lerp(a[8], b[8], t) * 2.05 * lerp(1, .95, rain); renderer.toneMappingExposure = lerp(a[9], b[9], t) * 1.16;
  const day = (h - 6.1) / 12.5, up = day > 0 && day < 1, an = up ? day * Math.PI : ((h < 6.1 ? h + 24 : h) - 18.6) / 11.5 * Math.PI; const d = light.sunDir.set(Math.cos(an), Math.max(.055, Math.sin(an) * .93), .36 + .12 * Math.sin(an)).normalize(); if (!up) d.set(.45, .62, .55).normalize(); S.uSun.value.copy(up ? d : d.clone().set(0, -1, 0));
  const n = h < 12 ? 1 - sstep(5.3, 6.5, h) : sstep(18.3, 19.3, h); S.uNight.value = n; const gy = (.30 * S.uHor.value.r + .59 * S.uHor.value.g + .11 * S.uHor.value.b); greyC.setRGB(gy * .80, gy * .84, gy * .88); S.uTop.value.lerp(greyC, rain * .85); S.uHor.value.lerp(greyC, rain * .75); S.uGlow.value.multiplyScalar(1 - rain * .85); S.uSunC.value.copy(S.uGlow.value).lerp(new T.Color(1, 1, .95), .4).multiplyScalar(up ? 1 - rain : 0); S.uCloud.value = lerp(.36, 1, rain); S.uWet.value = rain;
  const f = scene.fog; f.color.copy(S.uHor.value).lerp(S.uTop.value, .10); f.color.convertSRGBToLinear(); f.far = Q.far * lerp(1, .58, rain); f.near = lerp(18, 5, rain);
}
const tmp = new T.Vector3(), rgt = new T.Vector3(), upv = new T.Vector3(); let envAt = -99, envRT = null, pm = null, envScene = null;
export function follow(x, z, y = 0) {                     // the shadow map moves with you in whole steps, so edges do not crawl
  const d = light.sunDir, a = Q.area, st = 2 * a / Q.shadow; rgt.set(d.z, 0, -d.x).normalize(); upv.crossVectors(d, rgt).normalize(); tmp.set(x, y, z); const u = Math.round(tmp.dot(rgt) / st) * st, v = Math.round(tmp.dot(upv) / st) * st, w = tmp.dot(d); tmp.set(0, 0, 0).addScaledVector(rgt, u).addScaledVector(upv, v).addScaledVector(d, w); sun.target.position.copy(tmp); sun.position.copy(tmp).addScaledVector(d, 200); sun.target.updateMatrixWorld();
}
envAgain = () => { envAt = -99; };
export function environment() {                           // what paint and glass mirror; made again when the light has changed
  const k = light.hour + light.rain * 5; if (Math.abs(k - envAt) < .5) return; envAt = k; if (!pm) { pm = new T.PMREMGenerator(renderer); envScene = new T.Scene(); const s2 = skyMesh(); s2.material = s2.material.clone(); s2.material.uniforms = S; s2.material.fragmentShader = s2.material.fragmentShader.replace('gl_FragColor=vec4(c,1.);', 'c=d.y<0.?mix(uHor*.5,vec3(.20,.18,.15),.6):c; gl_FragColor=vec4(pow(c,vec3(2.2))*1.25,1.);'); envScene.add(s2); }
  const o = pm.fromScene(envScene, 0, .1, 100); scene.environment = o.texture; if (envRT) envRT.dispose(); envRT = o;
}
export function addSky() { sky = skyMesh(); scene.add(sky); }
