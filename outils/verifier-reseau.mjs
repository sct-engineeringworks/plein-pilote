// Compare les distances du réseau compact à celles d'OSRM, entre des stations-service (données publiques seulement).
// Usage : node outils/verifier-reseau.mjs [routes/reseau.bin.gz] [nombre de départs]. Échoue si l'écart est trop grand.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { lireReseau, trajets, accrocher } from '../moteur/routes.mjs';
import { distanceKm } from '../moteur/stations.mjs';

const [fichier = 'routes/reseau.bin.gz', departs = '12'] = process.argv.slice(2);
let t0 = performance.now();
const r = lireReseau(new Uint8Array(gunzipSync(readFileSync(fichier))));
console.log(`Lecture : ${Math.round(performance.now() - t0)} ms, ${r.n} nœuds, ${r.m} tronçons.`);
const stations = JSON.parse(readFileSync('donnees/stations.json', 'utf8')).stations;
const cles = Object.keys(stations).sort();
const pt = (c) => ({ lat: stations[c].la, lon: stations[c].lo });

const loin = cles.filter((c) => { const a = accrocher(r, pt(c)); return !a || a.ecart > 150; });
console.log(`${loin.length} station(s) sur ${cles.length} à plus de 150 m d'une rue du réseau.`);
if (loin.length > cles.length * 0.03) throw new Error('Trop de stations hors du réseau.');

const N = Number(departs);
const ecarts = [];
const ecartsVol = [];
for (let i = 0; i < N; i++) {
  const c0 = cles[Math.floor(((i + 0.5) * cles.length) / N)];
  const autour = cles.filter((c) => c !== c0 && distanceKm(pt(c0), pt(c)) <= 12);
  const cibles = autour.filter((_, k) => k % Math.ceil(autour.length / 25) === 0);
  if (!cibles.length) continue;
  t0 = performance.now();
  const t = trajets(r, pt(c0), stations, cibles);
  const ms = performance.now() - t0;
  const coords = [c0, ...cibles].map((c) => `${stations[c].lo},${stations[c].la}`).join(';');
  const rep = await fetch(`https://router.project-osrm.org/table/v1/driving/${coords}?sources=0&annotations=distance`, { headers: { 'User-Agent': 'verification-reseau/1.0' }, signal: AbortSignal.timeout(30000) });
  if (!rep.ok) { console.log(`OSRM : HTTP ${rep.status}`); continue; }
  const d = (await rep.json()).distances[0].slice(1);
  let absents = 0;
  cibles.forEach((c, k) => {
    if (!t.has(c)) { absents++; return; }
    if (!(d[k] > 500)) return;
    const vrai = d[k] / 1000;
    const vol = distanceKm(pt(c0), pt(c)) * 1.3;
    ecarts.push({ de: c0, a: c, vrai, nous: t.get(c).aller, e: t.get(c).aller - vrai });
    ecartsVol.push(vol - vrai);
  });
  console.log(`${stations[c0].v} : ${cibles.length} cibles, ${Math.round(ms)} ms${absents ? `, ${absents} sans trajet` : ''}`);
  await new Promise((f) => setTimeout(f, 1200));
}
if (!ecarts.length) throw new Error('Aucune comparaison possible avec OSRM.');
const q = (l, p) => l.map(Math.abs).sort((a, b) => a - b)[Math.floor((l.length - 1) * p)].toFixed(2);
const nous = ecarts.map((x) => x.e);
console.log(`${ecarts.length} trajets comparés à OSRM (écart absolu en km)`);
console.log(`  réseau compact        : médiane ${q(nous, 0.5)}, 90 % sous ${q(nous, 0.9)}, maximum ${q(nous, 1)}, biais ${(nous.reduce((a, b) => a + b, 0) / nous.length).toFixed(2)}`);
console.log(`  vol d'oiseau x 1,3    : médiane ${q(ecartsVol, 0.5)}, 90 % sous ${q(ecartsVol, 0.9)}, maximum ${q(ecartsVol, 1)}`);
for (const x of ecarts.sort((a, b) => Math.abs(b.e) - Math.abs(a.e)).slice(0, 8)) console.log(`  ${stations[x.de].a}, ${stations[x.de].v} -> ${stations[x.a].a}, ${stations[x.a].v} : OSRM ${x.vrai.toFixed(1)}, nous ${x.nous.toFixed(1)}`);
if (Number(q(nous, 0.5)) > 0.4 || Number(q(nous, 0.9)) > 2) throw new Error('Écart trop grand avec OSRM.');
