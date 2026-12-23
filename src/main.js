import { creerScene } from './scene.js';
import { creerSon } from './son.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const racine = document.documentElement, reduit = matchMedia('(prefers-reduced-motion:reduce)').matches;
if (!reduit) racine.classList.add('anime');

/* ---------- horaires (Google, décembre 2026). Index 0 = dimanche. Ouagadougou est à l'heure UTC. ---------- */
const HEURES = [[15, 21], [5, 22], [5, 22], [5, 22], [5, 22], [5, 22], [5, 21]];
const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
function horaires() {
  const n = new Date(), j = n.getUTCDay(), h = n.getUTCHours() + n.getUTCMinutes() / 60, [a, b] = HEURES[j], ouvert = h >= a && h < b;
  const d = (j + 1) % 7, txt = ouvert ? `Ouvert maintenant, jusqu’à ${b} h` : h < a ? `Fermé, ouvre aujourd’hui à ${a} h` : `Fermé, ouvre demain à ${HEURES[d][0]} h`;
  $$('[data-etat]').forEach((e) => { e.textContent = txt; e.classList.toggle('ouvert', ouvert); });
  const corps = $('[data-heures]'); corps.replaceChildren();
  for (const i of [1, 2, 3, 4, 5, 6, 0]) {
    const [x, y] = HEURES[i], tr = document.createElement('tr'), th = document.createElement('th'), p = document.createElement('td'), t = document.createElement('td'), s = document.createElement('span'), r = document.createElement('i');
    th.scope = 'row'; th.textContent = JOURS[i]; t.textContent = `${x} h – ${y} h`; s.className = 'piste'; p.setAttribute('aria-hidden', 'true');
    r.style.setProperty('--a', `${x / .24}%`); r.style.setProperty('--l', `${(y - x) / .24}%`); s.append(r);
    if (i === j) { tr.className = 'jour'; const u = document.createElement('u'); u.style.setProperty('--m', `${h / .24}%`); s.append(u); }
    p.append(s); tr.append(th, p, t); corps.append(tr);
  }
}
horaires(); setInterval(horaires, 60000);

/* ---------- menu ---------- */
const burger = $('.burger'), menu = $('#menu'), etroit = matchMedia('(max-width:859px)');
const ouvrir = (o) => { menu.classList.toggle('ouvert', o); burger.setAttribute('aria-expanded', o); $('.nom', burger).textContent = o ? 'Fermer' : 'Menu'; document.body.style.overflow = o ? 'hidden' : ''; for (const e of [$('main'), $('.pied')]) e.inert = o; if (o) setTimeout(() => $('a', menu).focus(), 60); };
burger.addEventListener('click', () => ouvrir(burger.getAttribute('aria-expanded') !== 'true'));
menu.addEventListener('click', (e) => { if (e.target.closest('a') && etroit.matches) ouvrir(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.classList.contains('ouvert')) { ouvrir(false); burger.focus(); } });
etroit.addEventListener('change', () => ouvrir(false));

/* ---------- apparitions, rubrique en cours, bouton flottant ---------- */
const voit = new IntersectionObserver((l) => l.forEach((e) => e.target.classList.toggle('vu', e.isIntersecting)), { rootMargin: '-28% 0px -28% 0px' });
$$('.fixe').forEach((e) => voit.observe(e));
const sections = $$('main > section'), tete = $('.tete'), flot = $('.flottant'), reliefs = $$('[data-relief]');
let prevu = false, son = null, scene = null;
const scenes = $$('.scene'); scenes.forEach((s) => { s.lignes = $$('.ligne', s); });
function auDefilement() {
  prevu = false; const m = innerHeight / 2; let ici = 'accueil';
  for (const s of sections) if (s.getBoundingClientRect().top <= m) ici = s.id;
  const pied = $('.pied').getBoundingClientRect().top < innerHeight;
  $$('#menu a[href^="#"]').forEach((a) => (a.hash === '#' + ici ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')));
  tete.classList.toggle('pose', scrollY > innerHeight * .9);
  flot.classList.toggle('vu', ['musculation', 'cardio', 'maison'].includes(ici) && !pied);
  if (!reduit) for (const s of scenes) { const r = s.getBoundingClientRect(), k = Math.max(0, Math.min(1, (innerHeight - r.bottom) / innerHeight)); if (k !== s.k) { s.k = k; s.lignes.forEach((l, i) => { l.style.transform = k ? `translate3d(${(i % 2 ? 1 : -1) * k * 38}vw,0,0) skewX(${(i % 2 ? -1 : 1) * k * 16}deg)` : ''; }); } }
  son?.ambiance(scene?.dedans() ?? 0);
  if (!reduit) reliefs.forEach((f, i) => { const r = f.parentElement.getBoundingClientRect(), y = r.top + f.offsetTop - f.parentElement.offsetTop + f.offsetHeight / 2, k = Math.max(-1, Math.min(1, (y - m) / innerHeight)); f.style.transform = `rotateX(${k * 24}deg) rotateY(${(i ? 1 : -1) * (6 + k * 8)}deg) translate3d(0,${k * 34}px,${-Math.abs(k) * 130}px)`; });
}
addEventListener('scroll', () => { if (!prevu) { prevu = true; requestAnimationFrame(auDefilement); } }, { passive: true });
addEventListener('resize', auDefilement); auDefilement();

/* ---------- chiffres qui montent ---------- */
if (!reduit) {
  const io = new IntersectionObserver((l) => l.forEach((e) => {
    if (!e.isIntersecting) return; io.unobserve(e.target); const v = +e.target.dataset.compte, t0 = performance.now(), dec = v % 1 ? 1 : 0;
    const pas = (n) => { const u = Math.min(1, (n - t0) / 1300), q = v * (1 - Math.pow(1 - u, 4)); e.target.textContent = q.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }); if (u < 1) requestAnimationFrame(pas); }; requestAnimationFrame(pas);
  }), { threshold: .6 });
  $$('[data-compte]').forEach((e) => io.observe(e));
}

/* ---------- la barre : elle retient la charge d'un jour sur l'autre, sur cet appareil seulement ---------- */
let liste = [20], occupe = false;
const CLE = 'ggf-barre', jour = () => new Date().toISOString().slice(0, 10), MAX = 6;
const lire = () => { try { const v = JSON.parse(localStorage.getItem(CLE)); return v && Number.isFinite(v.kg) && /^\d{4}-\d\d-\d\d$/.test(v.jour) ? v : null; } catch { return null; } };
const ecrire = (v) => { try { localStorage.setItem(CLE, JSON.stringify(v)); } catch { /* navigation privée */ } };
const total = () => 20 + liste.reduce((a, k) => a + 2 * k, 0), dire = (t) => { $('[data-memoire]').textContent = t; };
const avant = lire(), hier = avant && avant.jour !== jour() ? avant.kg : null;
if (hier) dire(`La dernière fois, vous avez soulevé ${hier} kg. Aujourd’hui ?`);
function maj() { $('[data-kg]').textContent = total(); $$('[data-disque]').forEach((b) => { b.disabled = occupe || liste.length >= MAX; }); $('[data-vider]').disabled = occupe || !liste.length; $('[data-soulever]').disabled = occupe; scene?.charger(liste); }
$$('[data-disque]').forEach((b) => b.addEventListener('click', () => { if (liste.length < MAX && !occupe) { liste.push(+b.dataset.disque); maj(); } }));
$('[data-vider]').addEventListener('click', () => { liste = []; maj(); });
$('[data-soulever]').addEventListener('click', async () => {
  if (occupe) return; const kg = total(); occupe = true; maj(); await scene?.soulever(kg); occupe = false; maj();
  const deja = lire(); if (!deja || deja.jour !== jour() || deja.kg < kg) ecrire({ kg, jour: jour() });
  dire(hier ? (kg > hier ? `${kg} kg, contre ${hier} la dernière fois. Plus fort qu’hier.` : `${kg} kg. Il en faut plus de ${hier} pour battre votre dernière visite.`) : `${kg} kg soulevés. Revenez demain pour faire mieux.`);
});

/* ---------- son : coupé par défaut ---------- */
const bSon = $('.son');
if (!(window.AudioContext || window.webkitAudioContext)) bSon.hidden = true;
bSon.addEventListener('click', async () => { son ??= creerSon(); const o = await son.basculer(); bSon.setAttribute('aria-pressed', o); bSon.setAttribute('aria-label', o ? 'Couper le son' : 'Activer le son'); son.ambiance(scene?.dedans() ?? 0); });
setInterval(() => { if (son?.actif) son.ambiance(scene?.dedans() ?? 0); }, 250);
document.addEventListener('visibilitychange', () => son?.pause(document.hidden));

/* ---------- photos dévoilées ---------- */
const dev = new IntersectionObserver((l) => l.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('devoile'); dev.unobserve(e.target); } }), { threshold: .25 });
$$('[data-devoile]').forEach((e) => dev.observe(e));

/* ---------- 3D ---------- */
let court = false; try { court = !!sessionStorage.getItem('ggf-vu'); sessionStorage.setItem('ggf-vu', '1'); } catch { /* navigation privée */ }
(async () => {
  try {
    await Promise.all(['700 80px "Oleo Script Swash Caps"', '900 80px "Sofia Sans Extra Condensed Variable"'].map((f) => document.fonts.load(f, 'Gautier')));
    scene = creerScene($('#scene'), { reduit, court });
    scene.brancher(() => son?.temps() ?? null, (f) => son?.choc(f));
    maj(); racine.classList.add('pret'); addEventListener('load', () => scene.mesurer());
    // la 3D se repose quand la section photo couvre tout l'écran
    new IntersectionObserver(([e]) => { const r = e.boundingClientRect; scene.pause(e.isIntersecting && r.top <= 0 && r.bottom >= innerHeight); }, { threshold: Array.from({ length: 21 }, (_, i) => i / 20) }).observe($('#maison'));
    racine.scene3d = scene;
  } catch (e) { console.warn('3D indisponible, affichage simple.', e); racine.classList.add('sans-3d'); maj(); }
})();
