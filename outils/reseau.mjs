// Construit routes/reseau.bin.gz à partir d'un extrait d'OpenStreetMap au format OPL (voir .github/workflows/reseau.yml).
// Usage : node outils/reseau.mjs extrait.opl dossier-de-sortie
import { createReadStream, mkdirSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { encoderReseau, droite, SENS_UNIQUE, SANS_ACCES } from '../moteur/routes.mjs';

// Vitesses réalistes en km/h, feux et arrêts compris ; elles servent à choisir le chemin, pas à annoncer une durée.
const VITESSES = {
  motorway: 95, motorway_link: 50, trunk: 70, trunk_link: 45, primary: 45, primary_link: 35, secondary: 40, secondary_link: 35,
  tertiary: 35, tertiary_link: 30, unclassified: 30, residential: 25, living_street: 10,
};
const PRUDENCE = { motorway: 0.95, trunk: 0.85 }; // part de la limite affichée réellement tenue
const TOLERANCE_M = 12; // écart maximal entre le tracé simplifié et la rue

const dechiffrer = (s) => s.replace(/%([0-9a-f]+)%/gi, (_, h) => String.fromCodePoint(Number.parseInt(h, 16)));
export function lireAttributs(champ) {
  const o = {};
  for (const paire of champ ? champ.split(',') : []) {
    const i = paire.indexOf('=');
    o[dechiffrer(paire.slice(0, i))] = dechiffrer(paire.slice(i + 1));
  }
  return o;
}

/** Règles de circulation en voiture ; null si la voie est interdite, privée ou à péage. */
export function regleVoie(t) {
  const v = VITESSES[t.highway];
  if (!v || t.area === 'yes' || t.toll === 'yes') return null;
  const acces = t.motorcar ?? t.motor_vehicle ?? t.vehicle ?? t.access;
  if (['no', 'private', 'agricultural', 'forestry', 'delivery', 'customers', 'emergency'].includes(acces)) return null;
  const classe = t.highway.replace('_link', '');
  const limite = /^\d+$/.test(t.maxspeed ?? '') ? Number(t.maxspeed) : null;
  let kmh = v;
  if (limite) kmh = t.highway in PRUDENCE ? limite * PRUDENCE[t.highway] : Math.min(limite * 0.85, Math.max(v, limite * 0.75));
  const rond = ['roundabout', 'circular'].includes(t.junction);
  let sens = 0;
  if (['yes', 'true', '1'].includes(t.oneway) || ((t.highway === 'motorway' || t.highway === 'motorway_link' || rond) && !['no', '-1'].includes(t.oneway))) sens = 1;
  if (t.oneway === '-1' || t.oneway === 'reverse') sens = -1;
  return { code: Math.min(31, Math.max(1, Math.round(kmh / 5))) | (sens ? SENS_UNIQUE : 0) | (classe === 'motorway' ? SANS_ACCES : 0), sens };
}

/** Indices à garder pour que le tracé reste à moins de TOLERANCE_M de la rue (Douglas-Peucker). */
function simplifier(pts) {
  const garder = new Set([0, pts.length - 1]);
  const pile = [[0, pts.length - 1]];
  while (pile.length) {
    const [i, j] = pile.pop();
    const kx = Math.cos(pts[i][0] * 1e-5 * Math.PI / 180);
    const [y0, x0] = [pts[i][0], pts[i][1] * kx];
    const dy = pts[j][0] - y0;
    const dx = pts[j][1] * kx - x0;
    let max = 0;
    let k = -1;
    for (let q = i + 1; q < j; q++) {
      const py = pts[q][0] - y0;
      const px = pts[q][1] * kx - x0;
      const t = Math.min(1, Math.max(0, (py * dy + px * dx) / (dy * dy + dx * dx || 1)));
      const d = Math.hypot(py - t * dy, px - t * dx) * 1.112;
      if (d > max) { max = d; k = q; }
    }
    if (max > TOLERANCE_M) { garder.add(k); pile.push([i, k], [k, j]); }
  }
  return [...garder].sort((a, b) => a - b);
}

/** Plus grand ensemble de nœuds tous reliés entre eux dans les deux sens (Kosaraju, sans récursion). */
function composantePrincipale(n, troncons) {
  const sortants = Array.from({ length: n }, () => []);
  const entrants = Array.from({ length: n }, () => []);
  for (const t of troncons) {
    sortants[t.de].push(t.a); entrants[t.a].push(t.de);
    if (!(t.code & SENS_UNIQUE)) { sortants[t.a].push(t.de); entrants[t.de].push(t.a); }
  }
  const vu = new Uint8Array(n);
  const ordre = [];
  for (let s = 0; s < n; s++) {
    if (vu[s]) continue;
    vu[s] = 1;
    const pile = [[s, 0]];
    while (pile.length) {
      const haut = pile.at(-1);
      if (haut[1] < sortants[haut[0]].length) {
        const v = sortants[haut[0]][haut[1]++];
        if (!vu[v]) { vu[v] = 1; pile.push([v, 0]); }
      } else { ordre.push(haut[0]); pile.pop(); }
    }
  }
  const groupe = new Int32Array(n).fill(-1);
  const tailles = [];
  for (let i = n - 1; i >= 0; i--) {
    if (groupe[ordre[i]] >= 0) continue;
    const g = tailles.length;
    let taille = 0;
    const pile = [ordre[i]];
    groupe[ordre[i]] = g;
    while (pile.length) {
      const u = pile.pop();
      taille++;
      for (const v of entrants[u]) if (groupe[v] < 0) { groupe[v] = g; pile.push(v); }
    }
    tailles.push(taille);
  }
  const g = tailles.indexOf(Math.max(...tailles));
  return (u) => groupe[u] === g;
}

/** Entrelace latitude et longitude : deux nœuds voisins sur le terrain le restent dans le fichier, qui se compresse mieux. */
function ordreSpatial([la, lo]) {
  let a = la - 4400000;
  let b = lo + 7600000;
  let k = 0;
  let p = 1;
  for (let i = 0; i < 20; i++) { k += ((a & 1) + 2 * (b & 1)) * p; p *= 4; a >>= 1; b >>= 1; }
  return k;
}

/** coords : Map id -> [lat, lon] en 1e-5 degré ; voies : [{ ids, code, sens }] */
export function construire(coords, voies) {
  const usages = new Map();
  for (const v of voies) for (const [i, id] of v.ids.entries()) usages.set(id, (usages.get(id) ?? 0) + (i === 0 || i === v.ids.length - 1 ? 2 : 1));
  const numero = new Map();
  const noeuds = [];
  const num = (id) => { let k = numero.get(id); if (k === undefined) { k = noeuds.length; numero.set(id, k); noeuds.push(coords.get(id)); } return k; };
  const troncons = [];
  for (const v of voies) {
    const ids = v.sens === -1 ? [...v.ids].reverse() : v.ids;
    for (let i = 0; i < ids.length - 1;) {
      let j = i + 1;
      while (j < ids.length - 1 && usages.get(ids[j]) < 2) j++;
      const bout = ids.slice(i, j + 1);
      const pts = bout.map((id) => coords.get(id));
      const gardes = simplifier(pts);
      if (gardes.length === 2 && bout[0] === bout.at(-1)) gardes.splice(1, 0, Math.floor(bout.length / 2));
      for (let g = 0; g < gardes.length - 1; g++) {
        let m = 0;
        for (let q = gardes[g]; q < gardes[g + 1]; q++) m += droite(...pts[q], ...pts[q + 1]);
        const de = num(bout[gardes[g]]);
        const a = num(bout[gardes[g + 1]]);
        if (de !== a) troncons.push({ de, a, m, code: v.code });
      }
      i = j;
    }
  }
  const dedans = composantePrincipale(noeuds.length, troncons);
  const ordre = noeuds.map((p, i) => [ordreSpatial(p), i]).filter(([, i]) => dedans(i)).sort((x, y) => x[0] - y[0]);
  const nouveau = new Int32Array(noeuds.length).fill(-1);
  ordre.forEach(([, i], k) => { nouveau[i] = k; });
  const t2 = troncons.filter((t) => nouveau[t.de] >= 0 && nouveau[t.a] >= 0)
    .map((t) => ({ ...t, de: nouveau[t.de], a: nouveau[t.a] }))
    .sort((x, y) => x.de - y.de || x.a - y.a);
  return { noeuds: ordre.map(([, i]) => noeuds[i]), troncons: t2, ecartes: noeuds.length - ordre.length };
}

async function principal([source, sortie]) {
  const coords = new Map();
  const voies = [];
  const peages = new Set();
  for await (const ligne of createInterface({ input: createReadStream(source), crlfDelay: Infinity })) {
    const champs = ligne.split(' ');
    const champ = (c) => champs.find((x, i) => i > 0 && x[0] === c)?.slice(1);
    if (ligne[0] === 'n') {
      const x = champ('x');
      if (x) coords.set(champs[0].slice(1), [Math.round(Number(champ('y')) * 1e5), Math.round(Number(x) * 1e5)]);
    } else if (ligne[0] === 'w') {
      const t = lireAttributs(champ('T'));
      if (t.toll === 'yes' && t.highway) peages.add(t.name ?? t.ref ?? champs[0]);
      const r = regleVoie(t);
      if (r) voies.push({ ...r, ids: (champ('N') ?? '').split(',').map((s) => s.slice(1).split('x')[0]) });
    }
  }
  // Une voie coupée par le bord de l'extrait perd ses nœuds hors zone.
  for (const v of voies) v.ids = v.ids.filter((id) => coords.has(id));
  const { noeuds, troncons, ecartes } = construire(coords, voies.filter((v) => v.ids.length > 1));
  const gz = gzipSync(encoderReseau(noeuds, troncons), { level: 9 });
  const empreinte = createHash('sha256').update(gz).digest('hex').slice(0, 12);
  mkdirSync(sortie, { recursive: true });
  writeFileSync(join(sortie, 'reseau.bin.gz'), gz);
  writeFileSync(join(sortie, 'reseau.json'), `${JSON.stringify({ date: new Date().toISOString().slice(0, 10), empreinte, octets: gz.length, noeuds: noeuds.length, troncons: troncons.length, source: '© les contributeurs d’OpenStreetMap, licence ODbL 1.0' }, null, 1)}\n`);
  console.log(`${voies.length} voies, ${noeuds.length} nœuds, ${troncons.length} tronçons, ${ecartes} nœuds isolés écartés, ${(gz.length / 1e6).toFixed(2)} Mo.`);
  console.log(`Péages exclus : ${[...peages].join(' ; ') || 'aucun'}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await principal(process.argv.slice(2));
