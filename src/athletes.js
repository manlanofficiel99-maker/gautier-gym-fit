/* Athlètes de lumière : un corps sombre découpé par deux néons (rouge à gauche, bleu à droite),
   couvert de points lumineux. Aucun fichier 3D : le corps est construit et animé par le code. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, Points, ShaderMaterial, Vector3 } from 'three';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const mix = (a, b, t) => a + (b - a) * t;
const lisse = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/* chaque os : longueur et profil [position 0..1, largeur, épaisseur] */
const TORSE = [.6, [[0, .1, .08], [.06, .15, .108], [.16, .163, .122], [.36, .132, .1], [.55, .158, .116], [.76, .198, .136], [.88, .182, .112], [.95, .11, .08], [1, .062, .06]]];
const TETE = [.3, [[0, .06, .062], [.2, .054, .058], [.34, .06, .076], [.5, .075, .096], [.7, .08, .102], [.86, .066, .086], [.96, .036, .048], [1, .002, .002]]];
const BRAS = [.3, [[0, .03, .03], [.05, .056, .058], [.2, .07, .072], [.5, .053, .06], [.82, .04, .043], [1, .037, .038]]];
const AVANT = [.27, [[0, .036, .037], [.2, .048, .045], [.6, .034, .032], [1, .024, .021]]];
const MAIN = [.15, [[0, .024, .02], [.35, .04, .022], [.75, .032, .02], [1, .004, .004]]];
const CUISSE = [.45, [[0, .06, .066], [.07, .088, .096], [.22, .095, .106], [.6, .073, .082], [.92, .053, .058], [1, .05, .053]]];
const JAMBE = [.43, [[0, .049, .052], [.1, .053, .06], [.28, .058, .07], [.6, .041, .046], [1, .032, .037]]];
const PIED = [.25, [[0, .008, .008], [.12, .036, .036], [.5, .044, .034], [.85, .042, .022], [1, .006, .006]]];
const OS = [TORSE, TETE, BRAS, BRAS, AVANT, AVANT, MAIN, MAIN, CUISSE, CUISSE, JAMBE, JAMBE, PIED, PIED];

function modele(nbPoints) {
  const pos = [], nor = [], os = [], idx = [], S = 16, tri = [];
  OS.forEach(([L, prof], b) => {
    const base = pos.length / 3;
    prof.forEach(([t, rx, rz], i) => {
      const a = prof[Math.max(0, i - 1)], c = prof[Math.min(prof.length - 1, i + 1)], pente = -(c[1] - a[1]) / Math.max(.001, (c[0] - a[0]) * L);
      for (let s = 0; s < S; s++) {
        const q = s / S * Math.PI * 2, cx = Math.cos(q), cz = Math.sin(q), n = V(cx / Math.max(rx, .01), 0, cz / Math.max(rz, .01)).normalize();
        n.y = Math.max(-3, Math.min(3, pente)); n.normalize();
        pos.push(cx * rx, t * L, cz * rz); nor.push(n.x, n.y, n.z); os.push(b);
        if (i < prof.length - 1) { const u = base + i * S + s, v = base + i * S + (s + 1) % S; idx.push(u, u + S, v, v, u + S, v + S); }
      }
    });
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('aOs', new BufferAttribute(new Float32Array(os), 1)); g.setIndex(idx);
  // semis de points réguliers à la surface, au prorata de l'aire des triangles
  let total = 0; const P = (i) => V(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), N = (i) => V(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]);
  for (let i = 0; i < idx.length; i += 3) { const a = P(idx[i]), aire = P(idx[i + 1]).sub(a).cross(P(idx[i + 2]).sub(a)).length(); total += aire; tri.push(total); }
  const pp = new Float32Array(nbPoints * 3), pn = new Float32Array(nbPoints * 3), po = new Float32Array(nbPoints), ph = new Float32Array(nbPoints);
  for (let k = 0, j = 0; k < nbPoints; k++) {
    const vise = (k + Math.random()) / nbPoints * total; while (tri[j] < vise && j < tri.length - 1) j++;
    let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const [a, b, c] = [idx[j * 3], idx[j * 3 + 1], idx[j * 3 + 2]], w = 1 - u - v;
    P(a).multiplyScalar(w).addScaledVector(P(b), u).addScaledVector(P(c), v).toArray(pp, k * 3); N(a).multiplyScalar(w).addScaledVector(N(b), u).addScaledVector(N(c), v).normalize().toArray(pn, k * 3);
    po[k] = os[a]; ph[k] = Math.random();
  }
  const q = new BufferGeometry();
  q.setAttribute('position', new BufferAttribute(pp, 3)); q.setAttribute('normal', new BufferAttribute(pn, 3)); q.setAttribute('aOs', new BufferAttribute(po, 1)); q.setAttribute('aH', new BufferAttribute(ph, 1));
  return { g, q };
}

const SORTIE = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const DEBUT = 'attribute float aOs; uniform mat4 uOs[14]; varying vec3 vN,vV;';

export function creerAthletes(scene, { mobile }) {
  const { g, q } = modele(mobile ? 1300 : 2600), temps = { value: 0 }, taille = { value: 900 };

  function athlete({ rouge = 0xff2338, bleu = 0x5a4bff, taille: ech = 1, force = 1 } = {}) {
    const mats = OS.map(() => new Matrix4()), u = { uOs: { value: mats }, uR: { value: new Color(rouge) }, uB: { value: new Color(bleu) }, uT: temps, uP: taille, uF: { value: force } };
    const corps = new Mesh(g, new ShaderMaterial({
      uniforms: u,
      vertexShader: `${DEBUT} void main(){ mat4 m=modelMatrix*uOs[int(aOs+.5)]; vec4 w=m*vec4(position,1.); vN=normalize(mat3(m)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vN,vV; uniform vec3 uR,uB; uniform float uF;
        void main(){ vec3 n=normalize(vN),v=normalize(vV); float f=pow(1.-max(dot(n,v),0.),2.4); float c=dot(n,normalize(cross(vec3(0.,1.,0.),v)));
          vec3 t=mix(uR,uB,smoothstep(-.35,.35,c)); float d=max(n.y,0.)*.16;
          gl_FragColor=vec4(vec3(.012,.01,.022)+t*(f*1.7*uF+.045)+vec3(.8,.85,1.)*d*.22,1.); ${SORTIE} }`,
    }));
    const points = new Points(q, new ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `${DEBUT} attribute float aH; uniform float uT,uP; varying float vA,vC;
        void main(){ mat4 m=modelMatrix*uOs[int(aOs+.5)]; vec3 n=normalize(mat3(m)*normal); vec4 w=m*vec4(position,1.);
          float e=step(.9,aH), k=fract(uT*.45+aH*37.); w.xyz+=n*(.005+e*k*.1); w.y+=e*k*k*.38;
          vec3 v=normalize(cameraPosition-w.xyz); vC=dot(n,normalize(cross(vec3(0.,1.,0.),v)));
          vA=mix(.34+.5*pow(.5+.5*sin(uT*2.6+aH*80.),3.),(1.-k)*1.1,e); vec4 p=viewMatrix*w; gl_PointSize=clamp(uP*(.0085+.006*e)/-p.z,1.,7.); gl_Position=projectionMatrix*p; }`,
      fragmentShader: `varying float vA,vC; uniform vec3 uR,uB; uniform float uF; void main(){ float d=length(gl_PointCoord-.5); vec3 t=mix(uR,uB,smoothstep(-.5,.5,vC)); gl_FragColor=vec4(mix(t,vec3(1.),.3)*vA*uF*smoothstep(.5,.1,d)*1.25,1.); ${SORTIE} }`,
    }));
    corps.frustumCulled = points.frustumCulled = false;
    const racine = new Group(); racine.add(corps, points); racine.scale.setScalar(ech); scene.add(racine);

    // articulations, dans le repère de l'athlète : x vers sa gauche, y en haut, z devant lui
    const J = { bas: V(), cou: V(), tete: V(), ep: [V(), V()], co: [V(), V()], ma: [V(), V()], bo: [V(), V()], ha: [V(), V()], ge: [V(), V()], ch: [V(), V()], po: [V(), V()], av: V(0, 0, 1) };
    const X = V(), Y = V(), Z = V();
    const os = (i, a, b, avant) => { Y.subVectors(b, a); const l = Y.length() || .001; Y.divideScalar(l); Z.copy(avant).addScaledVector(Y, -avant.dot(Y)); if (Z.lengthSq() < 1e-4) Z.set(0, Y.z > 0 ? -1 : 1, 0).addScaledVector(Y, -Y.y * (Y.z > 0 ? -1 : 1)); Z.normalize(); X.crossVectors(Y, Z); mats[i].makeBasis(X, Y.multiplyScalar(l / OS[i][0]), Z).setPosition(a); };
    const D = V(), M = V();
    const plier = (a, cible, l1, l2, pole, milieu) => { D.subVectors(cible, a); let d = D.length(); const m = (l1 + l2) * .999; if (d > m) { cible.copy(a).addScaledVector(D, m / d); d = m; D.subVectors(cible, a); } D.divideScalar(d || 1); const c = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - c * c)); M.copy(pole).addScaledVector(D, -pole.dot(D)).normalize(); milieu.copy(a).addScaledVector(D, c).addScaledVector(M, h); };
    const S = [1, -1], av = V(0, 0, 1);
    /* buste : bassin + inclinaison ; épaules et hanches suivent */
    const buste = (y, z, pench, tors = 0) => {
      J.bas.set(0, y - .02, z); D.set(0, Math.cos(pench), Math.sin(pench)); J.cou.copy(J.bas).addScaledVector(D, .6); J.tete.copy(J.cou); J.tete.y += .295; J.tete.z += .045 + pench * .06;
      S.forEach((s, i) => { J.ep[i].copy(J.bas).addScaledVector(D, .525); J.ep[i].x += s * .195 * Math.cos(tors); J.ep[i].z += s * .195 * Math.sin(tors); J.ha[i].set(s * .098 * Math.cos(tors * .5), y - .02, z - s * .098 * Math.sin(tors * .5)); });
      av.set(-Math.sin(tors), 0, Math.cos(tors));
    };
    const finir = () => {
      os(0, J.bas, J.cou, av); os(1, J.cou, J.tete, J.av);
      for (let i = 0; i < 2; i++) { os(2 + i, J.ep[i], J.co[i], av); os(4 + i, J.co[i], J.ma[i], av); J.bo[i].subVectors(J.ma[i], J.co[i]).normalize().multiplyScalar(.15).add(J.ma[i]); os(6 + i, J.ma[i], J.bo[i], av); os(8 + i, J.ha[i], J.ge[i], J.av); os(10 + i, J.ge[i], J.ch[i], J.av); os(12 + i, V(J.ch[i].x, J.ch[i].y - .035, J.ch[i].z - .06), J.po[i], V(0, 1, 0)); }
    };
    const PG = [V(.25, 0, 1), V(-.25, 0, 1)];
    const piedsAuSol = (x, z = 0, lev = 0) => S.forEach((s, i) => { J.ch[i].set(s * x, .085 + lev, z); plier(J.ha[i], J.ch[i], .45, .43, PG[i], J.ge[i]); J.po[i].set(J.ch[i].x * 1.12, .025 + lev * .5, z + .19); });

    const poses = {
      course(p) {
        const r = [p, p + Math.PI], lat = Math.sin(p) * .16; buste(1, 0, .13, lat); let min = 9;
        r.forEach((q, i) => { const c = .2 + .68 * Math.sin(q), k = .28 + 1.35 * Math.pow(.5 + .5 * Math.cos(q), 1.6), b = c - k; J.ge[i].set(J.ha[i].x, J.ha[i].y - Math.cos(c) * .45, J.ha[i].z + Math.sin(c) * .45); J.ch[i].set(J.ha[i].x * .8, J.ge[i].y - Math.cos(b) * .43, J.ge[i].z + Math.sin(b) * .43); const f = b + 1.35; J.po[i].set(J.ch[i].x, J.ch[i].y - Math.cos(f) * .2 - .02, J.ch[i].z + Math.sin(f) * .2); min = Math.min(min, J.ch[i].y - .085, J.po[i].y - .02); });
        const dy = -min + .035 * Math.max(0, Math.sin(2 * p + .6)); for (const o of [J.bas, J.cou, J.tete, ...J.ep, ...J.ha, ...J.ge, ...J.ch, ...J.po]) o.y += dy;
        S.forEach((s, i) => { const a = -.15 - .72 * Math.sin(r[i]), b = a + 1.55; J.co[i].set(J.ep[i].x + s * .05, J.ep[i].y - Math.cos(a) * .29, J.ep[i].z + Math.sin(a) * .29); J.ma[i].set(J.co[i].x - s * .06, J.co[i].y - Math.cos(b) * .26, J.co[i].z + Math.sin(b) * .26); }); finir();
      },
      /* b : temps musical. Quatre temps de sauts écartés, quatre de flexions, bras lancés. */
      danse(b) {
        const m = ((b % 16) + 16) % 16, u = .5 - .5 * Math.cos(b * Math.PI);
        if (m < 8) { const saut = Math.abs(Math.sin(b * Math.PI)) * .1; buste(.93 - .03 * u + saut, 0, .03); piedsAuSol(.1 + .3 * u, 0, saut); S.forEach((s, i) => { const a = .25 + 2.55 * u; J.ma[i].set(J.ep[i].x + s * Math.sin(a) * .54, J.ep[i].y - Math.cos(a) * .54, .05); plier(J.ep[i], J.ma[i], .3, .27, V(0, 0, -1), J.co[i]); }); }
        else { buste(mix(.94, .56, u), -.26 * u, .06 + .55 * u); piedsAuSol(.24, .02); S.forEach((s, i) => { J.ma[i].set(s * .1, J.ep[i].y + mix(-.52, -.02, u), J.ep[i].z + mix(.08, .5, u)); plier(J.ep[i], J.ma[i], .3, .27, V(s, -.6, -.2), J.co[i]); }); }
        finir();
      },
      flexion(p) {
        buste(.945, 0, -.02 + .02 * Math.sin(p)); piedsAuSol(.15, .02);
        S.forEach((s, i) => { const u = lisse(.5 + .5 * Math.sin(p + (i ? Math.PI : 0))), a = .12 + 2.15 * u; J.co[i].set(J.ep[i].x + s * .06, J.ep[i].y - .29, J.ep[i].z + .02 + .05 * u); J.ma[i].set(J.co[i].x + s * .02, J.co[i].y - Math.cos(a) * .265, J.co[i].z + Math.sin(a) * .265); }); finir();
      },
      /* prise 0..1 : debout -> mains sur la barre ; h : hauteur de la barre ; joie 0..1 : bras levés */
      souleve(prise, h, HT, joie, t) {
        const mo = h / HT, k = prise * (1 - lisse(mo)), souffle = Math.sin(t * 1.7) * .006, rec = mix(-.34, 0, prise);
        buste(mix(.945, .56, k) + souffle, mix(rec, -.4, k) , mix(-.02, .98, k)); piedsAuSol(.17, rec + mix(0, -.06, prise));
        S.forEach((s, i) => {
          const c = mix(J.ep[i].x + s * .1, s * .3, prise), bx = mix(-.47, 0, 1), saute = Math.sin(t * 9) * .02;
          const reposY = J.ep[i].y - .54, barY = .225 + h + .02; J.ma[i].set(mix(c, J.ep[i].x + s * .26, joie), mix(mix(reposY, barY, prise), J.ep[i].y + .47 + saute, joie), mix(mix(rec + .08, 0, prise), rec, joie));
          plier(J.ep[i], J.ma[i], .3, .285, V(s * .8, -.2, prise > .5 ? -.3 : -1), J.co[i]);
        }); finir();
      },
    };
    return { racine, poses, J, u };
  }
  return { athlete, regler: (t, h, fov) => { temps.value = t; taille.value = h / Math.tan(fov * Math.PI / 360); } };
}
