import { createHash } from 'node:crypto'; import { build } from 'esbuild'; import sharp from 'sharp'; import { cp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
/* Adresse définitive, une fois connue : SITE=https://exemple.com/ node build.mjs */
const SITE = process.env.SITE ? process.env.SITE.replace(/\/*$/, '/') : '';
const RACINE = SITE ? new URL(SITE).pathname : '/';
const D = process.env.SORTIE === 'docs' ? 'docs' : 'site'; await rm(D, { recursive: true, force: true }); for (const d of ['img', 'fonts']) await mkdir(`${D}/${d}`, { recursive: true });
const ICONE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1c0509"/><path d="M8 32h48" stroke="#fdf1ea" stroke-width="5"/><rect x="13" y="15" width="9" height="34" rx="3" fill="#ff2338"/><rect x="42" y="15" width="9" height="34" rx="3" fill="#5a4cff"/></svg>';
const F = 'node_modules/@fontsource'; const ph = (a, b) => sharp(`photos-source/${a}.jpg`).jpeg({ quality: 82, mozjpeg: true }).toFile(`${D}/img/${b}.jpg`);
await Promise.all([
  build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: 'es2020', legalComments: 'none', outfile: `${D}/main.js` }),
  build({ entryPoints: ['src/style.css'], minify: true, outfile: `${D}/style.css` }),
  D === 'docs' ? writeFile('docs/.nojekyll', '') : cp('src/_headers', `${D}/_headers`),
  readFile('src/index.html', 'utf8').then((h) => writeFile(`${D}/index.html`, h.replaceAll('%SITE%', SITE).replace('<link rel="icon"', SITE ? `<meta property="og:url" content="${SITE}">\n  <link rel="canonical" href="${SITE}">\n  <link rel="icon"` : '<link rel="icon"'))),
  readFile('src/404.html', 'utf8').then((h) => writeFile(`${D}/404.html`, h.replaceAll('href="/', `href="${RACINE}`))),
  writeFile(`${D}/robots.txt`, 'User-agent: *\nAllow: /\n'),
  sharp('photos-source/partage.png').jpeg({ quality: 84, mozjpeg: true }).toFile(`${D}/img/partage.jpg`),
  cp(`${F}/oleo-script-swash-caps/files/oleo-script-swash-caps-latin-700-normal.woff2`, `${D}/fonts/oleo.woff2`),
  cp(`${F}-variable/sofia-sans/files/sofia-sans-latin-wght-normal.woff2`, `${D}/fonts/sofia.woff2`),
  cp(`${F}-variable/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-latin-wght-normal.woff2`, `${D}/fonts/sofia-condensed.woff2`),
  ph('facade', 'facade'), ph('champ3', 'champion-medailles'), ph('champ2', 'champion-accueil'),
  writeFile(`${D}/img/icone.svg`, ICONE), sharp(Buffer.from(ICONE), { density: 300 }).resize(180).png().toFile(`${D}/img/icone-180.png`),
]);
// empreinte dans l'adresse : après une mise à jour, le navigateur ne mélange jamais anciens et nouveaux fichiers
const empreinte = async (f) => createHash('sha256').update(await readFile(`${D}/${f}`)).digest('hex').slice(0, 10);
const [vs, vm] = await Promise.all([empreinte('style.css'), empreinte('main.js')]);
for (const p of ['index.html', '404.html']) await writeFile(`${D}/${p}`, (await readFile(`${D}/${p}`, 'utf8')).replace('style.css"', `style.css?v=${vs}"`).replace('main.js"', `main.js?v=${vm}"`));
