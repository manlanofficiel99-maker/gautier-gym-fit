import {
  ACESFilmicToneMapping, AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry,
  CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide,
  FogExp2, Group, HalfFloatType, HemisphereLight, IcosahedronGeometry, InstancedMesh, LatheGeometry,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, PointLight, Points, PointsMaterial, Quaternion, RepeatWrapping, Scene, ShaderMaterial,
  SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector2, Vector3,
  WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { creerAthletes } from './athletes.js';
import { BPM } from './son.js';

const ROUGE = 0xff2338, BLEU = 0x4a3bff;
const SOL = 4.2, PLAFOND = 7.6;          // la salle est à l'étage, comme en vrai

/* hasard reproductible : la scène est identique à chaque visite */
let graine = 7;
const alea = () => ((graine = (graine * 16807) % 2147483647) - 1) / 2147483646;
const entre = (a, b) => a + alea() * (b - a);
const borne = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

function toile(w, h, dessin, repete) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  dessin(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  if (repete) { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(...repete); }
  return t;
}
const halo = () => toile(128, 128, (g) => {
  const d = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  d.addColorStop(0, 'rgba(255,255,255,1)'); d.addColorStop(.18, 'rgba(255,255,255,.5)');
  d.addColorStop(.5, 'rgba(255,255,255,.1)'); d.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = d; g.fillRect(0, 0, 128, 128);
});

/* Assemble beaucoup de pièces en un seul maillage par matière : peu d'appels de dessin */
class Atelier {
  constructor() { this.lots = new Map(); }
  piece(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const o = new Object3D(); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.updateMatrix();
    g.applyMatrix4(o.matrix);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!this.lots.has(mat)) this.lots.set(mat, []);
    this.lots.get(mat).push(g); return this;
  }
  boite(mat, w, h, d, x, y, z, ry = 0, rx = 0, rz = 0) { return this.piece(new BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz); }
  coussin(mat, w, h, d, x, y, z, rx = 0, ry = 0) { return this.piece(new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * .35), mat, x, y, z, rx, ry); }
  tube(mat, a, b, r = .035, s = 12) {
    const A = new Vector3(...a), B = new Vector3(...b), dir = B.clone().sub(A), l = dir.length();
    const g = new CylinderGeometry(r, r, l, s).toNonIndexed();
    const m = new Matrix4().compose(A.add(B).multiplyScalar(.5), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize()), new Vector3(1, 1, 1));
    g.applyMatrix4(m);
    if (!this.lots.has(mat)) this.lots.set(mat, []);
    this.lots.get(mat).push(g); return this;
  }
  groupe() {
    const g = new Group();
    for (const [mat, geos] of this.lots) g.add(new Mesh(mergeGeometries(geos), mat));
    return g;
  }
}

/* interpolation monotone (PCHIP) : la caméra ne dépasse jamais un point de passage */
function courbe(xs, ys) {
  const n = xs.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = 0; m[n - 1] = 0;
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) { m[i] = 0; continue; }
    const h0 = xs[i] - xs[i - 1], h1 = xs[i + 1] - xs[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
  }
  return (x) => {
    if (x <= xs[0]) return ys[0]; if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

export function creerScene(canvas, { reduit = false, court = false } = {}) {
  const mobile = Math.min(innerWidth, innerHeight) < 600 || matchMedia('(pointer:coarse)').matches;
  const renderer = new WebGLRenderer({ canvas, antialias: mobile, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  const scene = new Scene();
  const nuit = new Color(0x1c0509), aube = new Color(0xc9744a);
  scene.fog = new FogExp2(nuit.clone(), .0085);
  const camera = new PerspectiveCamera(40, 1, .08, 700);
  const texHalo = halo();
  const anim = [];                        // fonctions appelées à chaque image

  /* ---------- reflets : tubes blancs, néon rouge, néon bleu ---------- */
  const studio = new Scene(); studio.background = new Color(0x08070c);
  const panneau = (c, i, w, h, x, y, z) => {
    const p = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(c).multiplyScalar(i), side: DoubleSide }));
    p.position.set(x, y, z); p.lookAt(0, 0, 0); studio.add(p);
  };
  for (let i = -2; i <= 2; i++) panneau(0xeaf2ff, 9, 1.1, 9, i * 3.2, 6, 0);
  panneau(ROUGE, 7, 3, 7, -9, 1, 3); panneau(BLEU, 9, 3, 7, 9, 1, 2); panneau(0xffb060, 2.5, 9, 1.6, 0, .5, 9); panneau(0x5a6070, 1, 20, 20, 0, -8, 0);
  const pm = new PMREMGenerator(renderer); const env = pm.fromScene(studio, .03).texture; pm.dispose();
  const M = (color, roughness, metalness, envMapIntensity = .8, plus = {}) => new MeshStandardMaterial({ color, roughness, metalness, envMap: env, envMapIntensity, ...plus });

  const acier = M(0xd5dae2, .2, 1, 1.15), chassis = M(0x9aa1ab, .34, .85, .9), noir = M(0x14151a, .42, .7, .9);
  const caout = M(0x101114, .82, 0, .5), vinyle = M(0x6d121d, .42, .05, .7), ardoise = M(0x2f3b4c, .85, 0, .42);
  const boisM = M(0x9a6a3c, .55, 0, .5), blancM = M(0xb9b7bd, .9, 0, .34), vertM = M(0x12a066, .4, .1, 1.3, { emissive: 0x0a5a38, emissiveIntensity: .55 });
  const rougeM = M(0xa80f1e, .6, 0, .55), crepi = M(0x8d6a5a, .95, 0, .05, { emissive: 0x8d4a38, emissiveIntensity: .1 }), crepiB = M(0x5e4238, .95, 0, .05, { emissive: 0x5e3028, emissiveIntensity: .1 }), cadre = M(0xb7b3ae, .5, .5, .25);

  /* ---------- ciel ---------- */
  const uCiel = { uAube: { value: 0 } };
  const ciel = new Mesh(new SphereGeometry(420, 32, 24), new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms: uCiel,
    vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vD; uniform float uAube;
      void main(){
        float h=vD.y;
        vec3 n=mix(vec3(.07,.008,.013),vec3(.022,.004,.012),smoothstep(0.,.55,h));
        n+=vec3(.16,.035,.012)*exp(-abs(h)*9.);
        vec3 s=normalize(vec3(.34,.055,-1.));
        float d=max(dot(vD,s),0.);
        vec3 a=mix(vec3(.98,.46,.2),vec3(.46,.24,.36),smoothstep(0.,.2,h));
        a=mix(a,vec3(.1,.11,.27),smoothstep(.12,.62,h));
        a+=vec3(1.3,.55,.18)*pow(d,18.)*.7+vec3(3.4,1.9,.8)*pow(d,900.);
        gl_FragColor=vec4(mix(n,a,uAube),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  ciel.renderOrder = -1; scene.add(ciel);

  /* ---------- lumières ---------- */
  const hemi = new HemisphereLight(0x8a93b8, 0x2a1210, .38); scene.add(hemi);
  const soleil = new DirectionalLight(0xff9a5a, 0); soleil.position.set(20, 16, 30); scene.add(soleil);
  const lampe = (c, i, d, x, y, z) => { const l = new PointLight(c, i, d, 1.8); l.position.set(x, y, z); scene.add(l); return l; };
  const lRouge = lampe(ROUGE, 0, 17, -4.5, 7.7, 2.3), lBleu = lampe(BLEU, 0, 17, 1.4, 7.7, 2.3);
  lampe(0xe8f0ff, 20, 17, 8, 6.3, -5);
  const lCours = lampe(ROUGE, 24, 15, -10.5, 6.6, -16);
  const lBarre = lampe(0xfff2e0, 30, 13, 7.4, 7.2, -17.4);

  /* ---------- bâtiment ---------- */
  const at = new Atelier();
  const ouvertures = [[-16, -11.6], [-11, -6.6], [2, 6.4], [7, 11.4], [12, 16.4]];
  at.boite(crepi, 40, 2.1, .5, 0, 8.35, 0).boite(crepiB, 40.6, .22, .9, 0, 9.45, 0);
  at.boite(crepi, 40, .5, .5, 0, 4.75, 0);
  let bord = -20;
  for (const [a, b] of [...ouvertures, [20, 20]]) { if (a > bord) at.boite(crepi, a - bord, 2.4, .5, (a + bord) / 2, 6.1, 0); bord = b; }
  // le bandeau à motif obliques, entre rez-de-chaussée et étage
  const bandeau = new Mesh(new PlaneGeometry(40, 1.15), M(0xffffff, .95, 0, .04, {
    map: toile(256, 128, (g, w, h) => {
      g.fillStyle = '#8a6857'; g.fillRect(0, 0, w, h); g.strokeStyle = '#3f2a24'; g.lineWidth = 11; g.lineCap = 'round';
      for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) { g.beginPath(); g.moveTo(i * 38 + 6 + j * 9, j * 44 + 12); g.lineTo(i * 38 + 24 + j * 9, j * 44 + 32); g.stroke(); }
    }, [14, 1]),
  })); bandeau.position.set(0, 3.95, .27); scene.add(bandeau);
  for (let i = 0; i < 9; i++) at.boite(crepiB, .55, 3.4, .6, -20 + i * 5, 1.7, .05);
  at.boite(crepiB, .5, 9.4, 26, -20, 4.7, -13).boite(crepiB, .5, 9.4, 26, 20, 4.7, -13).boite(crepiB, 40, .3, 26, 0, 8.6, -13);
  // cadres de fenêtres ; la troisième s'ouvre pour laisser passer la caméra
  const vantaux = [];
  const vantail = (x) => { const v = new Atelier(); for (const s of [-1, 1]) v.boite(cadre, .09, 2.4, .08, s * 1.06, 0, 0).boite(cadre, 2.2, .09, .08, 0, s * 1.16, 0); const g = v.groupe(); g.position.set(x, 6.1, .02); scene.add(g); return g; };
  const vitre = new MeshBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: .045, blending: AdditiveBlending, depthWrite: false });
  ouvertures.forEach(([a, b], i) => {
    const m = (a + b) / 2, g = vantail(m - 1.1), d = vantail(m + 1.1); d.position.z = .1;
    for (const p of [g, d]) p.add(new Mesh(new PlaneGeometry(2.1, 2.3), vitre));
    if (i === 2) vantaux.push(g, d);
  });
  scene.add(at.groupe());
  // rez-de-chaussée : boutiques allumées en vert et en blanc, comme sur la photo de la salle
  const vitrine = (x, w, c, i) => {
    const t = toile(256, 192, (g, W, H) => {
      const d = g.createLinearGradient(0, 0, 0, H); d.addColorStop(0, '#fff'); d.addColorStop(1, '#5a5a5a'); g.fillStyle = d; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 2; for (let k = -H; k < W; k += 13) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + H, H); g.moveTo(k + H, 0); g.lineTo(k, H); g.stroke(); }
      g.fillStyle = '#050304'; g.fillRect(W / 2 - 4, 0, 8, H); g.fillRect(0, 60, W, 6);
    });
    const p = new Mesh(new PlaneGeometry(w, 3), new MeshBasicMaterial({ map: t, color: new Color(c).multiplyScalar(i) })); p.position.set(x, 1.6, -.1); scene.add(p);
  };
  [[-17.5, 0xffb070, .16], [-12.5, 0xffa060, .22], [-7.5, 0x7a5040, .12], [-2.5, 0x12c95c, .5], [2.5, 0x18b85a, .32], [7.5, 0xf4f7ff, 1.1], [12.5, 0xf4f7ff, .8], [17.5, 0x6a4a3a, .12]].forEach(([x, c, i]) => vitrine(x, 4.4, c, i));

  /* ---------- enseigne néon ---------- */
  const mot = (txt, x, w, coul) => {
    const H = 512, W = Math.round(H * w / 2.6);
    const ecrit = (glow) => toile(W, H, (g) => {
      g.font = `700 ${H * .5}px "Oleo Script Swash Caps"`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const l = g.measureText(txt).width, k = Math.min(1, W * .84 / l); g.translate(W / 2, H / 2); g.scale(k, k); g.fillStyle = '#fff';
      if (glow) { g.shadowColor = '#fff'; for (const b of [90, 50, 22]) { g.shadowBlur = b; g.fillText(txt, 0, 0); } } else g.fillText(txt, 0, 0);
    });
    const G = new Group(); G.position.set(x, 8.28, .3); scene.add(G);
    const net = ecrit(false), flou = ecrit(true), geo = new PlaneGeometry(w, 2.6);
    const tranche = new MeshBasicMaterial({ map: net, alphaTest: .5, color: new Color(coul).multiplyScalar(.35) });
    for (let i = 0; i < 6; i++) { const p = new Mesh(geo, tranche); p.position.z = i * .035; G.add(p); }
    const face = new MeshBasicMaterial({ map: net, alphaTest: .4, color: 0xffffff });
    const f = new Mesh(geo, face); f.position.z = .22; G.add(f);
    const lueur = new MeshBasicMaterial({ map: flou, transparent: true, blending: AdditiveBlending, depthWrite: false, color: coul });
    const l = new Mesh(new PlaneGeometry(w * 1.04, 2.7), lueur); l.position.z = .26; G.add(l);
    const blanc = new Color(0xffffff).lerp(new Color(coul), .2), base = new Color(coul);
    return (i) => { face.color.copy(blanc).multiplyScalar(.1 + 1.5 * i); lueur.color.copy(base).multiplyScalar(1.05 * i); tranche.color.copy(base).multiplyScalar(.08 + .5 * i); };
  };
  const neonG = mot('Gautier', -4.7, 6.8, ROUGE), neonF = mot('Gym Fit', 1.55, 7, BLEU);
  const allume = (t, d) => { t -= d; if (t < 0) return 0; if (t < 1.1) return Math.sin(t * 61) * Math.sin(t * 23) > .1 ? .85 : .08; return 1 - (Math.sin(t * .9 + d) > .996 ? .45 : 0) - .03 * Math.sin(t * 40); };
  const VOL = reduit ? 0 : court ? 2.2 : 4.6;   // durée de l'arrivée en drone, abrégée aux visites suivantes
  const av = [0, 0], NE = 160, et = { p: new Float32Array(NE * 3).fill(-99), c: new Float32Array(NE * 3), v: Array.from({ length: NE }, () => [0, 0, 0, 0]), n: 0 };
  const gE = new BufferGeometry(); gE.setAttribute('position', new BufferAttribute(et.p, 3)); gE.setAttribute('color', new BufferAttribute(et.c, 3));
  const mE = new Points(gE, new PointsMaterial({ map: texHalo, size: .2, vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending })); mE.frustumCulled = false; scene.add(mE);
  function etincelles(x, bleu) { if (reduit) return; for (let k = 0; k < 26; k++) { const i = et.n++ % NE, a = Math.random() * Math.PI, f = 1 + Math.random() * 3.4; et.p.set([x + (Math.random() - .5) * 5.4, 8.1 + Math.random() * .7, .6], i * 3); et.v[i] = [Math.cos(a) * f, Math.sin(a) * f * .8, .6 + Math.random() * 2.6, 1]; } et.bleu = bleu; }
  anim.push((t, dt) => { for (let i = 0; i < NE; i++) { const v = et.v[i]; if (v[3] <= 0) continue; v[3] -= dt * .72; v[1] -= 9 * dt; for (let k = 0; k < 3; k++) et.p[i * 3 + k] += v[k] * dt; if (et.p[i * 3 + 1] < .05) { et.p[i * 3 + 1] = .05; v[1] *= -.38; } const l = Math.max(0, v[3]) * 3; et.c.set([l, l * (.45 + .4 * v[3]), l * .2], i * 3); if (v[3] <= 0) et.p[i * 3 + 1] = -99; } gE.attributes.position.needsUpdate = gE.attributes.color.needsUpdate = true; });
  const ignite = (t) => { const a = reduit ? 1 : allume(t, VOL - 1.5), b = reduit ? 1 : allume(t, VOL - .8); neonG(a); neonF(b); if (a > .5 && av[0] <= .5) etincelles(-4.7, 0); if (b > .5 && av[1] <= .5) etincelles(1.55, 1); av[0] = a; av[1] = b; lRouge.intensity = 26 * a; lBleu.intensity = 44 * b; };
  anim.push(ignite);

  /* ---------- la rue et la ville ---------- */
  const terre = new Mesh(new PlaneGeometry(700, 700), M(0x4a2a1e, 1, 0, .03)); terre.rotation.x = -Math.PI / 2; scene.add(terre);
  const route = new Mesh(new PlaneGeometry(700, 9), M(0x17151a, .7, 0, .18)); route.rotation.x = -Math.PI / 2; route.position.set(0, .02, 15); scene.add(route);
  const rue = new Atelier();
  for (let i = -14; i < 15; i++) rue.boite(blancM, 2.2, .02, .14, i * 5, .04, 15);
  const lampadaires = [];
  for (const x of [-24, -13, 13, 25]) { rue.tube(noir, [x, 0, 9.4], [x, 7.4, 9.4], .07).tube(noir, [x, 7.4, 9.4], [x, 7.9, 11], .05); lampadaires.push([x, 7.85, 11]); }
  scene.add(rue.groupe());
  const eclat = (c, i, s, x, y, z) => { const m = new Sprite(new SpriteMaterial({ map: texHalo, color: new Color(c).multiplyScalar(i), blending: AdditiveBlending, depthWrite: false, transparent: true, fog: false })); m.scale.setScalar(s); m.position.set(x, y, z); scene.add(m); return m; };
  const lueursNuit = lampadaires.map((p) => eclat(0xffa62e, 1.5, 4.6, ...p));
  // des neems le long de la rue
  const feuille = M(0x1d3a24, 1, 0, .06, { flatShading: true }), tronc = M(0x3a261c, 1, 0, .05), arbres = new Atelier();
  for (const [x, z, s] of [[-19, 6, 1.1], [18.5, 6.4, 1.25], [-29, 5, 1.4], [30, 3, 1.5], [-34, -16, 1.6], [33, -22, 1.7]]) {
    arbres.tube(tronc, [x, 0, z], [x + .2, 3 * s, z], .16 * s, 7);
    for (let i = 0; i < 9; i++) arbres.piece(new IcosahedronGeometry(entre(.7, 1.25) * s, 1), feuille, x + entre(-1.3, 1.3) * s, (3.6 + entre(-.6, 1.3)) * s, z + entre(-1.2, 1.2) * s, alea() * 3, alea() * 3);
  }
  scene.add(arbres.groupe());
  const maisons = new InstancedMesh(new BoxGeometry(1, 1, 1), M(0x5d4238, 1, 0, .03), 300), o3 = new Object3D(), pts = [], cols = [];
  for (let i = 0; i < 300; i++) {
    const a = alea() * Math.PI * 2, r = entre(48, 210), x = Math.cos(a) * r, z = Math.sin(a) * r - 10, h = entre(2.5, r > 90 ? 13 : 7);
    o3.position.set(x, h / 2, z); o3.scale.set(entre(6, 15), h, entre(6, 15)); o3.rotation.y = entre(-.3, .3); o3.updateMatrix(); maisons.setMatrixAt(i, o3.matrix);
    for (let k = 0; k < 3; k++) { pts.push(x + entre(-8, 8), entre(1, h + 1.5), z + entre(-8, 8)); const c = new Color([0xffb347, 0xffd9a0, 0xffffff, 0xff7a3a][Math.floor(alea() * 4)]).multiplyScalar(entre(.5, 1.6)); cols.push(c.r, c.g, c.b); }
  }
  scene.add(maisons);
  const semis = (p, c, taille, opa) => {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
    if (c) g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3));
    const q = new Points(g, new PointsMaterial({ map: texHalo, size: taille, vertexColors: !!c, transparent: true, opacity: opa, blending: AdditiveBlending, depthWrite: false })); q.frustumCulled = false; scene.add(q); return q;
  };
  const lumieres = semis(pts, cols, 3.2, 1);
  // la poussière d'harmattan dans la lumière
  const gr = []; for (let i = 0; i < (mobile ? 260 : 620); i++) gr.push(entre(-18, 18), entre(4.3, 7.5), entre(-24, 6));
  const poussiere = semis(gr, null, .035, .5);
  if (!reduit) anim.push((t) => { poussiere.position.set(Math.sin(t * .11) * .7, Math.sin(t * .17) * .16, Math.cos(t * .09) * .6); });

  /* ---------- la salle : murs, sol, plafond, ventilateurs verts ---------- */
  const texSol = toile(512, 512, (g, w, h) => {
    g.fillStyle = '#17181c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${alea() > .5 ? '150,155,170' : '0,0,0'},${alea() * .28})`; g.fillRect(alea() * w, alea() * h, 1.6, 1.6); }
    g.strokeStyle = '#08080a'; g.lineWidth = 3; g.strokeRect(0, 0, w, h);
  }, [18, 12]);
  const sol = new Mesh(new PlaneGeometry(39.4, 25.6), M(0xffffff, .5, .1, .62, { map: texSol })); sol.rotation.x = -Math.PI / 2; sol.position.set(0, SOL + .003, -13); scene.add(sol);
  const sa = new Atelier();
  sa.boite(ardoise, 39.4, .3, 25.6, 0, SOL - .16, -13).boite(blancM, 39.4, .1, 25.6, 0, PLAFOND, -13);
  sa.boite(ardoise, .2, 3.4, 25.6, -19.6, 5.9, -13).boite(ardoise, .2, 3.4, 25.6, 19.6, 5.9, -13);
  sa.boite(ardoise, 39.4, 3.4, .2, 0, 5.9, -25.8).boite(rougeM, 12.5, 3.4, .1, 7.6, 5.9, -25.6);
  for (let i = 0; i < 5; i++) sa.boite(blancM, 39.4, .22, .28, 0, PLAFOND - .12, -3 - i * 5);
  for (const [x, z] of [[-.6, -8.2], [1, -17], [13.6, -8], [14.2, -17], [-15.4, -9.5], [-3.2, -21.5]]) sa.boite(ardoise, .62, 3.4, .62, x, 5.9, z).boite(boisM, .68, .24, .68, x, SOL + .12, z);
  scene.add(sa.groupe());
  const tubes = new InstancedMesh(new BoxGeometry(2.6, .05, .13), new MeshBasicMaterial({ color: new Color(0xeef4ff).multiplyScalar(2.1) }), 30); let nT = 0;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) { o3.position.set(-15.5 + i * 6.2, PLAFOND - .08, -2.6 - j * 5 - 1.8); o3.scale.set(1, 1, 1); o3.rotation.set(0, 0, 0); o3.updateMatrix(); tubes.setMatrixAt(nT++, o3.matrix); }
  scene.add(tubes);
  const pale = new Atelier();
  for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3; pale.piece(new BoxGeometry(1.05, .018, .2), vertM, Math.cos(a) * .72, 0, -Math.sin(a) * .72, .16, a); }
  pale.piece(new CylinderGeometry(.16, .13, .13, 20), vertM).piece(new CylinderGeometry(.02, .02, .5, 8), vertM, 0, .3, 0);
  const ventilo = pale.groupe(), ventilos = [];
  for (const [x, z] of [[4.4, -5.6], [9.6, -7.4], [-8, -5], [-13.6, -6], [-9.6, -14.4], [-4.8, -17], [4.5, -13], [10.8, -14.5]]) { const v = ventilo.clone(); v.position.set(x, PLAFOND - .58, z); scene.add(v); ventilos.push(v); }
  if (!reduit) anim.push((t, dt) => ventilos.forEach((v, i) => { v.rotation.y += dt * (4.2 + i % 3); }));

  const ombreT = toile(128, 128, (g) => { const d = g.createRadialGradient(64, 64, 0, 64, 64, 64); d.addColorStop(0, 'rgba(0,0,0,.85)'); d.addColorStop(.6, 'rgba(0,0,0,.4)'); d.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = d; g.fillRect(0, 0, 128, 128); });
  const ombreM = new MeshBasicMaterial({ map: ombreT, transparent: true, depthWrite: false });
  const ombre = (x, z, w, d, y = .012) => { const p = new Mesh(new PlaneGeometry(w, d), ombreM); p.rotation.x = -Math.PI / 2; p.position.set(x, SOL + y, z); scene.add(p); return p; };

  /* ---------- disques ---------- */
  const DISQUES = { 25: { r: .225, e: .06, c: 0xc3101f }, 20: { r: .225, e: .052, c: 0x1f3fd0 }, 10: { r: .17, e: .042, c: 0x0c8a4c } };
  for (const [kg, d] of Object.entries(DISQUES)) {
    const { r, e } = d, h = e / 2, p = [[.027, -h], [.07, -h], [.075, -h * .5], [r * .74, -h * .5], [r * .8, -h], [r * .98, -h], [r, -h * .7], [r, h * .7], [r * .98, h], [r * .8, h], [r * .74, h * .5], [.075, h * .5], [.07, h], [.027, h], [.027, -h]];
    d.geo = new LatheGeometry(p.map(([a, b]) => new Vector2(a, b)), 56).rotateZ(Math.PI / 2);
    d.mat = M(d.c, .46, .05, .75);
    const tex = toile(256, 256, (g) => {
      g.translate(128, 128); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const arc = (s, a0, R, px) => { g.font = `800 ${px}px "Sofia Sans Extra Condensed Variable"`; [...s].forEach((ch, i) => { g.save(); g.rotate(a0 + (i - (s.length - 1) / 2) * px * .47 / R); g.fillText(ch, 0, -R); g.restore(); }); };
      arc('GAUTIER GYM FIT', 0, 84, 36); arc(`${kg} KG`, Math.PI, 84, 48);
    });
    d.face = new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: .82 }); d.disc = new CircleGeometry(r * .86, 40);
  }
  const disque = (kg) => { const d = DISQUES[kg], g = new Group(); g.add(new Mesh(d.geo, d.mat)); for (const s of [-1, 1]) { const f = new Mesh(d.disc, d.face); f.position.x = s * (d.e * .25 + .004); f.rotation.y = s * Math.PI / 2; g.add(f); } return g; };

  /* ---------- musculation ---------- */
  const mu = new Atelier(), tx = 6.4, tz = -9.6;
  const Y = (y) => SOL + y;
  // tour à poulies à quatre postes
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) mu.boite(noir, .11, 2.75, .11, tx + sx * .55, Y(1.4), tz + sz * .55);
  mu.boite(noir, 1.4, .12, 1.4, tx, Y(2.75), tz).boite(noir, 1.6, .1, .12, tx, Y(.06), tz + .55).boite(noir, 1.6, .1, .12, tx, Y(.06), tz - .55);
  mu.boite(chassis, 4.6, .1, .12, tx, Y(2.82), tz);
  for (const s of [-1, 1]) {
    mu.tube(noir, [tx + s * 2.25, Y(2.82), tz], [tx + s * 2.25, Y(0), tz], .06).boite(noir, .7, .08, .9, tx + s * 2.25, Y(.04), tz);
    mu.piece(new TorusGeometry(.09, .025, 10, 24), acier, tx + s * 1.5, Y(2.68), tz).tube(acier, [tx + s * 1.5, Y(2.6), tz], [tx + s * 1.5, Y(1.98), tz], .008, 6);
    mu.tube(acier, [tx + s * 1.5 - .5, Y(1.9), tz], [tx + s * 1.5 + .5, Y(1.9), tz], .018).tube(acier, [tx + s * 1.5 - .5, Y(1.9), tz], [tx + s * 1.5 - .62, Y(1.78), tz], .018).tube(acier, [tx + s * 1.5 + .5, Y(1.9), tz], [tx + s * 1.5 + .62, Y(1.78), tz], .018).tube(acier, [tx + s * 1.5, Y(1.98), tz], [tx + s * 1.5, Y(1.9), tz], .018);
    mu.coussin(vinyle, .36, .1, .42, tx + s * 1.5, Y(.52), tz).tube(noir, [tx + s * 1.5, Y(.5), tz], [tx + s * 1.5, Y(0), tz], .045).coussin(vinyle, .14, .14, .5, tx + s * 1.18, Y(.7), tz).boite(noir, .8, .06, .1, tx + s * 1.2, Y(.05), tz);
    for (const g of [-.14, .14]) mu.tube(acier, [tx + g, Y(.1), tz + s * .52], [tx + g, Y(2.7), tz + s * .52], .014, 8);
    for (let k = 0; k < 6; k++) mu.boite(caout, .44, .058, .17, tx, Y(.16 + k * .064), tz + s * .52);
  }
  // banc développé couché avec sa barre, siège bordeaux comme dans la salle
  const bx = 3.9, bz = -11.2;
  mu.coussin(vinyle, .34, .1, 1.35, bx, Y(.46), bz + .25).boite(chassis, .08, .4, .08, bx, Y(.2), bz + .75).boite(chassis, .08, .4, .08, bx, Y(.2), bz - .3).boite(chassis, .7, .06, .08, bx, Y(.03), bz + .75);
  for (const s of [-1, 1]) mu.tube(chassis, [bx + s * .55, Y(0), bz - .5], [bx + s * .55, Y(1.25), bz - .5], .042).boite(chassis, .1, .07, .85, bx + s * .55, Y(.035), bz - .3).boite(acier, .05, .1, .12, bx + s * .55, Y(1.0), bz - .42);
  mu.boite(chassis, 1.1, .07, .07, bx, Y(.3), bz - .5).tube(acier, [bx - 1.1, Y(1.09), bz - .42], [bx + 1.1, Y(1.09), bz - .42], .014);
  for (const s of [-1, 1]) [[25, .74], [20, .8], [10, .85]].forEach(([kg, x]) => { const d = disque(kg); d.position.set(bx + s * x, Y(1.09), bz - .42); d.rotation.x = 1.1 * s; scene.add(d); });
  // presse à cuisses inclinée
  const px = 10.4, pz = -10.6;
  mu.boite(chassis, 1.1, .08, 2.6, px, Y(.06), pz);
  for (const s of [-1, 1]) mu.tube(chassis, [px + s * .5, Y(.1), pz + 1.2], [px + s * .5, Y(1.75), pz - 1.1], .05).tube(chassis, [px + s * .5, Y(0), pz - 1.1], [px + s * .5, Y(1.75), pz - 1.1], .05).tube(acier, [px + s * .42, Y(1.12), pz - .35], [px + s * .95, Y(1.12), pz - .35], .024);
  mu.coussin(vinyle, .56, .12, .55, px, Y(.4), pz + .85).coussin(vinyle, .56, .8, .13, px, Y(.72), pz + 1.28, .55).boite(noir, .95, .7, .06, px, Y(1.05), pz - .25, 0, -.6);
  for (const s of [-1, 1]) [[20, .62], [20, .69], [25, .76]].forEach(([kg, x]) => { const d = disque(kg); d.position.set(px + s * x, Y(1.12), pz - .35); scene.add(d); });
  // râtelier d'haltères
  for (let e = 0; e < 2; e++) mu.boite(noir, 4.6, .05, .42, 8.3, Y(.5 + e * .48), -14.2 - e * .16, 0, .28);
  for (const x of [6.1, 10.5]) mu.tube(noir, [x, Y(0), -14], [x, Y(1.25), -14.5], .05).boite(noir, .1, .06, .9, x, Y(.03), -14.3);
  scene.add(mu.groupe());
  const hg = mergeGeometries([new CylinderGeometry(.018, .018, .14, 10).rotateX(Math.PI / 2).toNonIndexed()]);
  const ht = mergeGeometries([-1, 1].map((s) => new CylinderGeometry(.082, .082, .13, 6).rotateX(Math.PI / 2).translate(0, 0, s * .13).toNonIndexed()));
  const hA = new InstancedMesh(hg, acier, 24), hB = new InstancedMesh(ht, caout, 24);
  for (let i = 0; i < 24; i++) { const e = i < 12 ? 0 : 1; o3.position.set(6.25 + (i % 12) * .372, Y(.62 + e * .48), -14.18 - e * .16); o3.rotation.set(.28, 0, 0); o3.scale.setScalar(.8 + (i % 12) * .035); o3.updateMatrix(); hA.setMatrixAt(i, o3.matrix); hB.setMatrixAt(i, o3.matrix); }
  scene.add(hA, hB);
  // les charges de la tour qui montent et descendent
  const charges = [-1, 1].map((s) => { const c = new Atelier(); for (let k = 0; k < 8; k++) c.boite(noir, .44, .055, .17, 0, k * .062, 0); c.boite(rougeM, .46, .03, .175, 0, .49, 0).tube(acier, [0, .5, 0], [0, 1.6, 0], .009, 6); const g = c.groupe(); g.position.set(tx, Y(.55), tz + s * .52); scene.add(g); return g; });
  if (!reduit) anim.push((t) => charges.forEach((c, i) => { const u = (Math.sin(t * 1.5 + i * 2.2) + 1) / 2; c.position.y = Y(.55 + .5 * u * u * (3 - 2 * u)); }));
  ombre(tx, tz, 5.6, 2.8); ombre(bx, bz, 2.6, 2.4); ombre(px, pz, 2.6, 3.6); ombre(8.3, -14.2, 6, 1.6);

  /* ---------- cardio : les tapis face aux baies vitrées ---------- */
  const texBande = toile(64, 256, (g) => { g.fillStyle = '#121317'; g.fillRect(0, 0, 64, 256); for (let i = 0; i < 8; i++) { g.fillStyle = i % 4 ? '#1c1e25' : '#6e7480'; g.fillRect(0, i * 32, 64, 2); } }, [1, 3]);
  const bandeM = M(0xffffff, .7, 0, .5, { map: texBande });
  const ecran = toile(256, 160, (g, w, h) => {
    g.fillStyle = '#060a1c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#ff2f45'; g.lineWidth = 6; g.lineJoin = 'round'; g.beginPath(); g.moveTo(0, 104);
    for (let i = 0; i < 3; i++) { const x = i * 86; [[24, 104], [34, 84], [42, 104], [50, 104], [58, 34], [68, 138], [76, 104], [86, 104]].forEach(([a, b]) => g.lineTo(x + a, b)); } g.stroke();
    g.fillStyle = '#fff'; g.font = '800 44px "Sofia Sans Extra Condensed Variable"'; g.fillText('5,00 KM', 14, 42);
  });
  const ecranM = new MeshBasicMaterial({ map: ecran, color: new Color(0xffffff).multiplyScalar(1.6) }), ca = new Atelier();
  for (let i = 0; i < 6; i++) {
    const x = -16 + i * 1.95, z = -2.6;
    ca.boite(noir, .86, .16, 1.85, x, Y(.1), z).boite(chassis, .1, .05, 1.8, x - .4, Y(.2), z).boite(chassis, .1, .05, 1.8, x + .4, Y(.2), z).coussin(noir, .84, .22, .42, x, Y(.2), z + .82);
    for (const s of [-1, 1]) ca.tube(chassis, [x + s * .4, Y(.2), z + .7], [x + s * .38, Y(1.25), z + .86], .035).tube(noir, [x + s * .38, Y(1.02), z + .82], [x + s * .38, Y(.96), z + .2], .028);
    ca.coussin(noir, .92, .5, .09, x, Y(1.36), z + .9, .38);
    const b = new Mesh(new PlaneGeometry(.66, 1.6), bandeM); b.rotation.x = -Math.PI / 2; b.position.set(x, Y(.186), z - .08); scene.add(b);
    const e = new Mesh(new PlaneGeometry(.56, .34), ecranM); e.position.set(x, Y(1.375), z + .845); e.rotation.set(.38, Math.PI, 0, 'YXZ'); e.rotation.order = 'YXZ'; e.rotation.set(-.38, Math.PI, 0); scene.add(e);
    ombre(x, z, 1.6, 2.6);
  }
  scene.add(ca.groupe());
  if (!reduit) anim.push((t, dt) => { texBande.offset.y = (texBande.offset.y - dt * 1.9) % 1; });

  /* ---------- cours collectifs : le sol bat la mesure ---------- */
  let horloge = null; const temps = (t) => horloge?.() ?? t * BPM / 60;
  const cx = -10.4, cz = -16.6, uB = { uT: { value: 0 }, uBeat: { value: 0 } };
  const piste = new Mesh(new CircleGeometry(4.7, 72), new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: uB,
    vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 p; uniform float uT,uBeat;
      void main(){ float r=length(p); float w=fract(r*.42-uT); float l=smoothstep(.86,.99,w)*(1.-smoothstep(.99,1.,w));
        vec3 c=mix(vec3(1.,.1,.2),vec3(.26,.2,1.),smoothstep(.6,4.4,r));
        float a=(l*1.15+.07+.14*uBeat*(1.-r/4.7))*(1.-smoothstep(3.6,4.7,r)); gl_FragColor=vec4(c*a*1.15,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })); piste.rotation.x = -Math.PI / 2; piste.position.set(cx, SOL + .02, cz); scene.add(piste);
  const co = new Atelier(), tapisR = M(0xb0182a, .8, 0, .5), tapisB = M(0x2b2aa8, .8, 0, .5);
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + .2; co.piece(new RoundedBoxGeometry(.66, .035, 1.6, 2, .015), i % 2 ? tapisR : tapisB, cx + Math.cos(a) * 2.75, Y(.035), cz + Math.sin(a) * 2.75, 0, -a + Math.PI / 2); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, x = cx + Math.cos(a) * 1.15, z = cz + Math.sin(a) * 1.15; co.piece(new SphereGeometry(.125, 24, 18), i % 2 ? noir : rougeM, x, Y(.12), z).piece(new TorusGeometry(.085, .02, 10, 24, Math.PI * 1.25), acier, x, Y(.26), z, 0, a, -Math.PI * .125); }
  scene.add(co.groupe());
  const ballons = [[-1.9, -.4, .36, 0xe02438], [.2, -2, .42, 0x4a46ff], [2, .5, .36, 0xf2efe9]].map(([x, z, r, c], i) => { const b = new Mesh(new SphereGeometry(r, 40, 28), M(c, .32, 0, .9)); b.position.set(cx + x, Y(r), cz + z); scene.add(b); return { b, r, o: ombre(cx + x, cz + z, r * 2.6, r * 2.6, .03), i }; });
  const NB = 34, egal = new InstancedMesh(new BoxGeometry(.2, 1, .06), new MeshBasicMaterial(), NB);
  for (let i = 0; i < NB; i++) egal.setColorAt(i, new Color(ROUGE).lerp(new Color(BLEU), i / (NB - 1)).multiplyScalar(.95));
  scene.add(egal);
  const poseEgal = (t) => { for (let i = 0; i < NB; i++) { const v = .35 + .65 * Math.abs(Math.sin(t * 3.1 + i * .55) * Math.sin(t * 1.7 + i * .21)) * (.55 + .45 * uB.uBeat.value); o3.position.set(-16.4 + i * .36, 5.9, -25.62); o3.rotation.set(0, 0, 0); o3.scale.set(1, v * 2.5, 1); o3.updateMatrix(); egal.setMatrixAt(i, o3.matrix); } egal.instanceMatrix.needsUpdate = true; };
  poseEgal(2.2);
  if (!reduit) anim.push((t) => {
    const b = temps(t), f = b % 1; uB.uT.value = b * .5 % 1; uB.uBeat.value = Math.exp(-f * 4); lCours.intensity = 15 + 26 * uB.uBeat.value; poseEgal(t);
    for (const { b: m, r, o, i } of ballons) { const u = (b * .5 + i / 3) % 1, h = 4 * u * (1 - u), e = Math.exp(-Math.min(u, 1 - u) * 26) * .2; m.position.y = Y(r * (1 - e) + h * 1.15); m.scale.set(1 + e * .6, 1 - e, 1 + e * .6); o.scale.setScalar(1 - h * .45); }
  });

  /* ---------- la barre ---------- */
  const BX = 7.4, BZ = -19.4;
  const pl = new Atelier(); pl.boite(boisM, 2.2, .06, 2.5, BX, Y(.03), BZ).boite(caout, 1, .06, 2.5, BX - 1.6, Y(.03), BZ).boite(caout, 1, .06, 2.5, BX + 1.6, Y(.03), BZ).boite(acier, 4.3, .065, .06, BX, Y(.03), BZ + 1.28).boite(acier, 4.3, .065, .06, BX, Y(.03), BZ - 1.28); scene.add(pl.groupe());
  const mur = new Mesh(new PlaneGeometry(6.9, 2.7), new MeshBasicMaterial({ transparent: true, color: 0xe9dfdc, map: toile(1312, 512, (g, w, h) => { g.fillStyle = '#fff'; g.font = '900 292px "Sofia Sans Extra Condensed Variable"'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText('PLUS FORT', w / 2, 236); g.fillText('QU’HIER', w / 2, 474); }) }));
  mur.position.set(6.5, 6.05, -25.53); scene.add(mur);
  const faisceau = new Mesh(new ConeGeometry(2.3, 3.4, 48, 1, true), new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, vertexShader: 'varying float h; varying vec3 n,v; void main(){ h=uv.y; vec4 m=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-m.xyz); gl_Position=projectionMatrix*m; }', fragmentShader: 'varying float h; varying vec3 n,v; void main(){ float f=pow(abs(dot(n,v)),2.2); gl_FragColor=vec4(vec3(1.,.9,.78)*f*h*h*.2,1.); }' }));
  faisceau.position.set(BX, 5.9, BZ); scene.add(faisceau);
  const barre = new Group(); barre.position.set(BX, Y(.06 + .225), BZ); barre.rotation.y = -.42; scene.add(barre);
  const gB = mergeGeometries([new CylinderGeometry(.015, .015, 1.32, 14, 24).rotateZ(Math.PI / 2), ...[-1, 1].flatMap((s) => [new CylinderGeometry(.026, .026, .44, 18, 6).rotateZ(Math.PI / 2).translate(s * .89, 0, 0), new CylinderGeometry(.04, .04, .03, 18).rotateZ(Math.PI / 2).translate(s * .665, 0, 0)])]);
  const repos = gB.attributes.position.array.slice(); barre.add(new Mesh(gB, acier));
  const oBarre = ombre(BX, BZ, 2.8, 1.5, .068); oBarre.rotation.z = -.42;
  const HT = .56; let pose = [], pli = 0, leve = null, secousse = 0, joie = 0, hBarre = 0, prise = 0, auChoc = null;
  const plier = (k) => { const p = gB.attributes.position; for (let i = 0; i < p.count; i++) { const x = repos[i * 3]; p.array[i * 3 + 1] = repos[i * 3 + 1] - k * x * x; } p.needsUpdate = true; for (const d of pose) { d.g.position.y = -k * d.x * d.x; d.g.rotation.z = -2 * k * d.x; } };
  const NC = 150, cr = { p: new Float32Array(NC * 3), v: [], vie: 0 }; const gC = new BufferGeometry(); gC.setAttribute('position', new BufferAttribute(cr.p, 3));
  const mC = new PointsMaterial({ map: texHalo, size: .16, color: 0xffeedd, transparent: true, opacity: 0, depthWrite: false }); const craie = new Points(gC, mC); craie.frustumCulled = false; scene.add(craie);
  const nuage = (f) => { cr.vie = 1; for (let i = 0; i < NC; i++) { const s = i % 2 ? 1 : -1, a = Math.random() * 6.28, v = Math.random() * 1.5 * f; cr.p.set([BX + s * .8 * Math.cos(.42), Y(.1), BZ + s * .8 * Math.sin(.42)], i * 3); cr.v[i] = [Math.cos(a) * v, Math.random() * 1.1 * f, Math.sin(a) * v]; } };
  function charger(liste) {
    const avant = pose.length / 2; pose.forEach((d) => barre.remove(d.g)); pose = []; let x = .685;
    liste.forEach((kg, i) => { x += DISQUES[kg].e / 2 + .002; for (const s of [-1, 1]) { const g = disque(kg), neuf = i >= avant && !reduit; g.position.x = s * (x + (neuf ? .8 : 0)); barre.add(g); pose.push({ g, x: s * x, neuf }); } x += DISQUES[kg].e / 2; });
    plier(pli); demander();
  }
  function soulever(total) {
    if (leve) return Promise.resolve(false);
    return new Promise((fin) => { leve = { t: -1, total, monte: .55 + total / 260, fin, tombe: false }; if (reduit) { leve = null; fin(true); } });
  }
  anim.push((t, dt) => {
    for (const d of pose) if (d.neuf) { d.g.position.x += (d.x - d.g.position.x) * Math.min(1, dt * 13); if (Math.abs(d.x - d.g.position.x) < .002) { d.g.position.x = d.x; d.neuf = false; } }
    if (leve) {
      const L = leve; L.t += dt; const f = Math.min(1, L.total / 240); let y = 0, k = 0;
      if (L.t < 0) { /* il se place */ } else if (L.t < L.monte) { const u = L.t / L.monte; y = HT * u * u * (3 - 2 * u); k = .1 * f * Math.min(1, u * 4); y += Math.sin(t * 46) * .005 * f; }
      else if (L.t < L.monte + .75) { y = HT + Math.sin(t * 38) * .004 * f; k = .085 * f; }
      else { const u = L.t - L.monte - .75, h = HT - 4.9 * u * u * 1.35; if (h > 0) y = h; else { if (!L.tombe) { L.tombe = true; secousse = .4 + f; nuage(.6 + f * .7); auChoc?.(.5 + f); joie = 2.6; L.fin(true); } const v = L.t - L.monte - .75 - Math.sqrt(HT / 6.6); y = Math.abs(Math.sin(v * 13)) * .09 * Math.exp(-v * 7); k = -.05 * f * Math.exp(-v * 6) * Math.sin(v * 30); if (v > .9) { leve = null; y = 0; k = 0; } } }
      hBarre = y; barre.position.y = Y(.285 + y); pli = k; plier(k); oBarre.scale.setScalar(1 + y * .35);
    }
    if (cr.vie > 0) { cr.vie -= dt * .75; for (let i = 0; i < NC; i++) { const v = cr.v[i]; for (let a = 0; a < 3; a++) { cr.p[i * 3 + a] += v[a] * dt; v[a] *= 1 - 2.2 * dt; } } gC.attributes.position.needsUpdate = true; mC.opacity = Math.max(0, cr.vie) * .5; }
    secousse *= Math.exp(-dt * 6);
  });

  /* ---------- les athlètes ---------- */
  const eq = creerAthletes(scene, { mobile });
  const coureurs = (mobile ? [1, 3, 4] : [0, 1, 3, 4]).map((i, k) => { const a = eq.athlete({ taille: [1, .96, 1.03, .98][k] }); a.racine.position.set(-16 + i * 1.95, Y(.186), -2.78); return { a, v: 8.6 + k * .45, d: k * 1.9 }; });
  const groupe = (mobile ? [0, 2, 4, 6, 8] : [0, 1, 2, 4, 5, 6, 8]).map((i, k) => { const a = eq.athlete({ taille: .92 + (k % 3) * .05 }), q = i / 9 * Math.PI * 2 + .2; a.racine.position.set(cx + Math.cos(q) * 2.75, Y(.05), cz + Math.sin(q) * 2.75); a.racine.rotation.y = Math.atan2(-Math.cos(q), -Math.sin(q)); return { a, d: 0 }; });
  const meneur = eq.athlete({ taille: 1.04, force: 1.3 }); meneur.racine.position.set(cx, Y(.02), cz); meneur.racine.rotation.y = .72; groupe.push({ a: meneur, d: 0 });
  const curl = eq.athlete({ taille: 1.02 }); curl.racine.position.set(4.95, Y(0), -8.05); curl.racine.rotation.y = -.78; ombre(4.95, -8.05, 1.5, 1.5);
  const mains = [0, 1].map(() => { const h = new Group(); h.add(new Mesh(hg, acier), new Mesh(ht, caout)); h.rotation.y = Math.PI / 2; curl.racine.add(h); return h; });
  const fort = eq.athlete({ taille: 1, force: 1.2 }); fort.racine.position.set(BX, Y(.06), BZ); fort.racine.rotation.y = -.42;
  anim.push((t, dt) => {
    eq.regler(t, H * dpr, camera.fov); const z = camera.position.z, b = temps(t);
    for (const { a, v, d } of coureurs) a.poses.course((reduit ? 1.1 : t * v) + d);
    for (const { a, d } of groupe) { a.racine.visible = z < 12; if (a.racine.visible) a.poses.danse(reduit ? .6 : b - d); }
    curl.poses.flexion(reduit ? .8 : t * 2.1); mains.forEach((m, i) => m.position.copy(curl.J.ma[i]).lerp(curl.J.bo[i], .55));
    fort.racine.visible = z < 12; const vise = leve && !leve.tombe ? 1 : 0; prise += (vise - prise) * Math.min(1, dt * (vise ? 6.5 : 7)); joie = Math.max(0, joie - dt);
    fort.poses.souleve(prise, leve && !leve.tombe ? hBarre : 0, HT, Math.min(1, joie * 2.2, (2.6 - joie) * 3.2) * (1 - prise), t);
  });

  /* ---------- parcours de la caméra ----------
     [section, u, position, cible, champ, aube, glissement x, glissement y]
     u : 0 = la section se fige, 1 = elle se libère, au-delà = trajet vers la suivante. */
  const PARCOURS = [
    ['accueil', 0, [-1.5, 6.3, 18], [-1.5, 5.75, 0], 40, 0, 0, 0],
    ['accueil', .45, [-.8, 6.3, 14.8], [-1, 5.9, 0], 40, 0, 0, 0],
    ['accueil', 1.2, [4.2, 6.1, 5.4], [4.3, 6, -6], 44, 0, 0, 0],
    ['accueil', 1.55, [4.2, 6, -.4], [5, 5.8, -8], 50, 0, .06, 0],
    ['musculation', 0, [2.3, 5.75, -4.9], [6.1, 5.45, -10], 46, 0, .17, 1],
    ['musculation', 1, [1.4, 5.55, -5.9], [6.3, 5.4, -10.2], 46, 0, .17, 1],
    ['musculation', 1.5, [-1.6, 5.95, -4.9], [-6, 5.3, -5.6], 50, 0, .1, .6],
    ['cardio', 0, [-4.2, 5.95, -5.7], [-10.4, 5.2, -2], 46, 0, .15, 1],
    ['cardio', 1, [-6, 5.8, -6.1], [-12, 5.2, -1.8], 46, 0, .15, 1],
    ['cardio', 1.5, [-4.6, 6.2, -8.3], [-9.6, 5, -10], 50, 0, .13, .8],
    ['cours', 0, [-4.4, 6.75, -10.4], [-10.2, 4.75, -17], 48, 0, .15, 1],
    ['cours', 1, [-5.8, 6.4, -10], [-10.6, 4.85, -17.2], 48, 0, .15, 1],
    ['cours', 1.5, [1.6, 6, -12.2], [2.6, 5.2, -19], 48, 0, .13, .8],
    ['barre', 0, [8.6, 5.3, -15.3], [7.3, 5.12, -19.4], 42, 0, .19, 1],
    ['barre', 1, [8.1, 5.15, -15], [7.3, 5.12, -19.4], 42, 0, .19, 1],
    ['barre', 1.3, [4.6, 6, -7], [4.6, 5.9, -19], 46, .15, .08, .5],
    ['barre', 1.62, [4.2, 6.1, 3], [3.6, 6.1, -12], 46, .7, 0, .2],
    ['horaires', 0, [-3, 8.4, 25], [-1, 7.6, 0], 42, 1, .15, .5],
    ['horaires', 1, [-6, 9.4, 27], [-1, 8, 0], 42, 1, .15, .5],
    ['acces', 0, [11, 11.5, 27], [1, 7, 0], 42, 1, .14, .6],
    ['acces', 1, [15, 13, 27], [1.5, 6.6, 0], 42, 1, .14, .6],
  ];
  let traj = null, arrets = [];
  let L = 1, H = 1, portrait = false;
  function mesurer() {
    L = innerWidth; H = innerHeight; const asp = L / H; portrait = L < 860;
    const xs = [], cols = Array.from({ length: 10 }, () => []); arrets = [];
    for (const [id, u, p, c, fov, ab, sx, sy] of PARCOURS) {
      const el = document.getElementById(id), haut = el.getBoundingClientRect().top + scrollY, epi = Math.max(1, el.offsetHeight - H);
      const x = u <= 1 ? haut + u * epi : haut + epi + (u - 1) * H; if (u === 0 || u === 1) arrets.push(x);
      const recul = p[2] > 10 ? Math.max(1, (id === 'accueil' ? 1.72 : 1.25) / asp / (id === 'accueil' ? 1.25 : 1)) : 1;
      const dehors = p[2] > 10;
      const f = dehors ? fov : portrait ? (id === 'barre' && u <= 1 ? 74 : Math.min(66, fov + 16)) : fov;
      xs.push(xs.length && x <= xs[xs.length - 1] ? xs[xs.length - 1] + 1 : x);
      [p[0], dehors ? p[1] + (recul - 1) * 1.2 : p[1], dehors ? p[2] * Math.min(recul, 2.6) : p[2], ...c, f, ab, portrait ? 0 : sx, portrait ? (id === 'accueil' && u < 1 ? (asp > .75 ? .2 : .13) : sy * .2) : 0].forEach((v, i) => cols[i].push(v));
    }
    traj = cols.map((ys) => courbe(xs, ys));
    renderer.setPixelRatio(dpr); renderer.setSize(L, H, false); camera.aspect = asp;
    if (composer) { composer.setPixelRatio(dpr); composer.setSize(L, H); }
    demander();
  }

  /* ---------- rendu ---------- */
  let dpr = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 1.75), composer = null;
  const vitesse = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uV: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uV; varying vec2 vUv;
      void main(){ vec2 d=vUv-.5; float k=dot(d,d)*uV; vec3 s=vec3(0.); for(int i=0;i<7;i++){ float f=float(i)/6.; vec2 o=d*k*f; s+=vec3(texture2D(tDiffuse,vUv-o*1.25).r,texture2D(tDiffuse,vUv-o).g,texture2D(tDiffuse,vUv-o*.72).b); } gl_FragColor=vec4(s/7.*(1.-dot(d,d)*.42),1.); }` });
  if (!mobile) {
    composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera)); composer.addPass(new UnrealBloomPass(new Vector2(256, 256), .17, .45, 1)); composer.addPass(vitesse); composer.addPass(new OutputPass());
  }
  const sou = { x: 0, y: 0, cx: 0, cy: 0 };
  if (!mobile && !reduit) addEventListener('pointermove', (e) => { sou.x = e.clientX / L - .5; sou.y = e.clientY / H - .5; }, { passive: true });
  let y0 = scrollY, t = 0, dernier = 0, boucle = 0, masque = false, lent = 0, vus = 0, allure = 0;
  const cible = new Vector3(), froid = new Color(0x8a93b8), chaud = new Color(0xffc9a8);
  function image(dt) {
    t += dt; let v = scrollY;
    if (reduit) v = arrets.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
    const yA = y0; y0 = reduit ? v : y0 + (v - y0) * (1 - Math.exp(-dt * 7)); allure += (Math.min(1, Math.abs(y0 - yA) / Math.max(dt, .004) / H / 2.2) - allure) * Math.min(1, dt * 9); vitesse.uniforms.uV.value = reduit ? 0 : allure * .85;
    const k = traj.map((f) => f(y0));
    sou.cx += (sou.x - sou.cx) * Math.min(1, dt * 4); sou.cy += (sou.y - sou.cy) * Math.min(1, dt * 4);
    const vol = reduit ? 0 : Math.pow(1 - borne(t / VOL), 3) * borne(1 - y0 / H * 1.6), gd = court ? .45 : 1;
    camera.position.set(k[0] + sou.cx * .5, k[1] - sou.cy * .3 + vol * 34 * gd, k[2] + vol * 74 * gd); camera.position.x -= Math.sin(vol * 1.5) * 46 * gd;
    cible.set(k[3], k[4] + vol * 3, k[5]); camera.lookAt(cible); camera.rotation.z += Math.sin(vol * Math.PI) * .16 * gd;
    if (secousse > .01) { camera.position.y += Math.sin(t * 70) * .022 * secousse; camera.rotation.z += Math.sin(t * 57) * .006 * secousse; }
    camera.fov = k[6]; camera.setViewOffset(L, H, -k[8] * L, k[9] * H, L, H);
    const a = borne(k[7]); uCiel.uAube.value = a; scene.fog.color.copy(nuit).lerp(aube, a * .8); scene.fog.density = .0085 - .003 * a;
    hemi.intensity = .38 + 1.25 * a; hemi.color.copy(froid).lerp(chaud, a); soleil.intensity = 1.1 * a; lumieres.material.opacity = 1 - .75 * a; lueursNuit.forEach((s) => { s.material.opacity = 1 - .8 * a; });
    const ouv = borne((9 - Math.abs(camera.position.z)) / 6); vantaux[0].position.x = 3.1 - ouv * 2.15; vantaux[1].position.x = 5.3 + ouv * 2.15;
    for (const f of anim) f(t, dt);
    renderer.info.autoReset = false; renderer.info.reset(); if (composer) composer.render(dt); else renderer.render(scene, camera);
  }
  /* si l'appareil peine, on baisse la finesse puis on retire le halo : la page reste fluide */
  function surveiller(ms) {
    if (++vus < 40) return; lent = lent * .95 + ms * .05;
    if (vus % 60 === 0 && lent > 27) { if (dpr > 1) dpr = Math.max(1, dpr - .4); else if (composer) { composer.dispose(); composer = null; } else if (dpr > .75) dpr = .75; else return; lent = 16; mesurer(); }
  }
  function tour(n) { boucle = 0; const ms = n - (dernier || n - 16); dernier = n; image(Math.min(.09, ms / 1000)); if (!reduit) { if (ms < 200) surveiller(ms); demander(); } }
  function demander() { if (!boucle && !masque && traj) boucle = requestAnimationFrame(tour); }
  const pause = (m) => { masque = m; if (!m) { dernier = 0; demander(); } else if (boucle) { cancelAnimationFrame(boucle); boucle = 0; } };
  document.addEventListener('visibilitychange', () => pause(document.hidden));
  if (reduit) addEventListener('scroll', demander, { passive: true });
  let att; addEventListener('resize', () => { clearTimeout(att); att = setTimeout(mesurer, 120); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); pause(true); document.documentElement.classList.add('sans-3d'); });
  mesurer(); image(.001);
  return { charger, soulever, mesurer, VOL, brancher: (h, choc) => { horloge = h; auChoc = choc; }, dedans: () => borne((3 - camera.position.z) / 8) * (camera.position.z > -12 ? .8 : 1), pause, image, info: () => ({ dessins: renderer.info.render.calls, triangles: renderer.info.render.triangles, ms: lent, dpr, halo: !!composer }) };
}
