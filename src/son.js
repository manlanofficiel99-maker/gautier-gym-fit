/* Son fabriqué par le code, aucun fichier audio. Coupé par défaut : le visiteur l'active.
   Dehors la musique est étouffée ; elle s'ouvre quand on entre dans la salle. */
export const BPM = 126;
export function creerSon() {
  const c = new (window.AudioContext || window.webkitAudioContext)(), tout = c.createGain(), comp = c.createDynamicsCompressor(), mus = c.createGain(), filtre = c.createBiquadFilter();
  tout.gain.value = 0; filtre.type = 'lowpass'; filtre.frequency.value = 220; mus.gain.value = .5; mus.connect(filtre).connect(tout).connect(comp).connect(c.destination);
  const bruit = c.createBuffer(1, c.sampleRate, c.sampleRate), d = bruit.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const env = (g, t, v, l) => { g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + l); };
  const osc = (type, f0, f1, t, v, l, vers = mus) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + l * .6); env(g, t, v, l); o.connect(g).connect(vers); o.start(t); o.stop(t + l + .02); };
  const souffle = (t, v, l, f, type = 'highpass', vers = mus) => { const s = c.createBufferSource(), g = c.createGain(), q = c.createBiquadFilter(); s.buffer = bruit; q.type = type; q.frequency.value = f; env(g, t, v, l); s.connect(q).connect(g).connect(vers); s.start(t, Math.random() * .5); s.stop(t + l + .02); };
  // le grésillement de l'enseigne
  const neon = c.createGain(), o1 = c.createOscillator(), fq = c.createBiquadFilter(); neon.gain.value = 0; o1.type = 'sawtooth'; o1.frequency.value = 100; fq.type = 'bandpass'; fq.frequency.value = 900; fq.Q.value = .8; o1.connect(fq).connect(neon).connect(tout); o1.start();
  const NOTES = [43.65, 43.65, 51.91, 43.65, 38.89, 38.89, 58.27, 51.91], pas = 60 / BPM / 4; let n = 0, debut = 0, minuteur = 0, actif = false;
  const jouer = (i, t) => {
    const p = i % 16, mesure = Math.floor(i / 16) % 8;
    if (p % 4 === 0) osc('sine', 150, 44, t, .95, .28);
    if (p % 8 === 4) souffle(t, .32, .16, 1500, 'bandpass');
    if (p % 4 === 2) souffle(t, .16, .05, 7500); else if (p % 2) souffle(t, .05, .03, 9000);
    if (p % 4 !== 0) osc('sawtooth', NOTES[mesure], NOTES[mesure], t, .2, .13);
    if (mesure > 3 && [0, 3, 6, 10, 13].includes(p)) osc('triangle', NOTES[mesure] * 8, NOTES[mesure] * 8, t, .13, .2);
  };
  const avance = () => { while (debut + n * pas < c.currentTime + .14) { const t = debut + n * pas; if (t > c.currentTime) jouer(n, t); n++; } };
  const vers = (p, v, l = .35) => p.setTargetAtTime(v, c.currentTime, l);
  return {
    get actif() { return actif; },
    async basculer() { actif = !actif; if (actif) { await c.resume(); debut = c.currentTime + .08; n = 0; minuteur = setInterval(avance, 40); vers(tout.gain, .55, .25); } else { clearInterval(minuteur); vers(tout.gain, 0, .08); setTimeout(() => { if (!actif) c.suspend(); }, 500); } return actif; },
    temps: () => (actif && c.currentTime > debut ? (c.currentTime - debut) * BPM / 60 : null),
    /* dedans 0..1 : 0 dans la rue, 1 au cœur de la salle */
    ambiance(dedans) { if (!actif) return; vers(filtre.frequency, 190 * Math.pow(70, dedans)); vers(mus.gain, .5 + .3 * dedans); vers(neon.gain, .05 * (1 - dedans)); },
    choc(f) { if (!actif) return; const t = c.currentTime; osc('sine', 95, 32, t, 1, .5, tout); souffle(t, .5 * f, .3, 260, 'lowpass', tout); for (const h of [523, 811, 1307, 2093]) osc('triangle', h, h * .995, t, .11 * f, .55, tout); },
    pause(m) { if (!actif) return; if (m) c.suspend(); else c.resume(); },
  };
}
