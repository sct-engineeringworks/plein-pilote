// Distances par la route, calculées sur l'appareil à partir d'un réseau routier compact (OpenStreetMap).
// Le point de départ ne sort jamais de l'appareil : aucun service d'itinéraires n'est appelé. Module pur.
//
// Format du réseau (après décompression), entiers en varint :
//   « PPR1 », nombre de nœuds, nombre de tronçons,
//   nœuds : écarts de latitude et de longitude en 1e-5 degré (zigzag), dans un ordre spatial,
//   puis, nœud par nœud, le nombre de tronçons qui en partent, et pour chacun :
//   écart vers le nœud d'arrivée (zigzag), longueur moins ligne droite en mètres (zigzag), code (vitesse / 5 | drapeaux).
import { distanceKm } from './stations.mjs';

export const SENS_UNIQUE = 32;
export const SANS_ACCES = 64; // autoroutes et bretelles : aucune adresse n'y donne
const MAGIE = [0x50, 0x50, 0x52, 0x31];
const PAS_GRILLE = 1000; // 0,01 degré, en 1e-5 degré
const ECART_MAX_M = 1500; // plus loin d'une rue, le point est hors du réseau
const RAD = Math.PI / 180;

/** Ligne droite en mètres entre deux points en 1e-5 degré (projection locale, assez juste pour un tronçon). */
export function droite(la1, lo1, la2, lo2) {
  const y = (la2 - la1) * 1.1119493;
  const x = (lo2 - lo1) * 1.1119493 * Math.cos(((la1 + la2) / 2) * 1e-5 * RAD);
  return Math.hypot(x, y);
}

/** noeuds : [[lat, lon]] en 1e-5 degré ; troncons : [{ de, a, m, code }] triés par « de ». */
export function encoderReseau(noeuds, troncons) {
  const s = [...MAGIE];
  const nat = (v) => { while (v > 127) { s.push((v & 127) | 128); v >>>= 7; } s.push(v); };
  const rel = (v) => nat(v < 0 ? -2 * v - 1 : 2 * v);
  nat(noeuds.length);
  nat(troncons.length);
  let la = 0;
  let lo = 0;
  for (const p of noeuds) { rel(p[0] - la); la = p[0]; }
  for (const p of noeuds) { rel(p[1] - lo); lo = p[1]; }
  let i = 0;
  for (let n = 0; n < noeuds.length; n++) {
    const debut = i;
    while (i < troncons.length && troncons[i].de === n) i++;
    nat(i - debut);
    for (let k = debut; k < i; k++) {
      const t = troncons[k];
      rel(t.a - n);
      rel(Math.round(t.m - droite(...noeuds[n], ...noeuds[t.a])));
      s.push(t.code);
    }
  }
  if (i !== troncons.length) throw new Error('Tronçons mal triés.');
  return Uint8Array.from(s);
}

export function lireReseau(octets) {
  let i = 4;
  if (MAGIE.some((b, k) => octets[k] !== b)) throw new Error('Réseau routier illisible.');
  const nat = () => { let v = 0; let d = 0; let b; do { b = octets[i++]; v |= (b & 127) << d; d += 7; } while (b & 128); return v; };
  const rel = () => { const v = nat(); return v & 1 ? -((v + 1) / 2) : v / 2; };
  const n = nat();
  const m = nat();
  const lat = new Int32Array(n);
  const lon = new Int32Array(n);
  for (let k = 0, v = 0; k < n; k++) lat[k] = v += rel();
  for (let k = 0, v = 0; k < n; k++) lon[k] = v += rel();
  const de = new Int32Array(m);
  const a = new Int32Array(m);
  const metres = new Float32Array(m);
  const code = new Uint8Array(m);
  for (let u = 0, e = 0; u < n; u++) {
    for (let k = nat(); k > 0; k--, e++) {
      const v = u + rel();
      de[e] = u;
      a[e] = v;
      metres[e] = Math.max(1, droite(lat[u], lon[u], lat[v], lon[v]) + rel());
      code[e] = octets[i++];
    }
  }
  if (i !== octets.length) throw new Error('Réseau routier incomplet.');
  // Tronçons voisins de chaque nœud, dans les deux sens.
  const debut = new Int32Array(n + 1);
  for (let e = 0; e < m; e++) { debut[de[e] + 1]++; debut[a[e] + 1]++; }
  for (let k = 0; k < n; k++) debut[k + 1] += debut[k];
  const pos = debut.slice(0, n);
  const voisins = new Int32Array(2 * m);
  for (let e = 0; e < m; e++) { voisins[pos[de[e]]++] = e; voisins[pos[a[e]]++] = e; }
  return { n, m, lat, lon, de, a, metres, code, debut, voisins, grille: indexer({ m, lat, lon, de, a, code }), memoire: null };
}

/** Tronçons accessibles, rangés par case de 0,01 degré. */
function indexer({ m, lat, lon, de, a, code }) {
  const cases = new Map();
  const c = (v) => Math.floor(v / PAS_GRILLE);
  for (let e = 0; e < m; e++) {
    if (code[e] & SANS_ACCES) continue;
    const u = de[e];
    const v = a[e];
    for (let y = c(Math.min(lat[u], lat[v])); y <= c(Math.max(lat[u], lat[v])); y++) {
      for (let x = c(Math.min(lon[u], lon[v])); x <= c(Math.max(lon[u], lon[v])); x++) {
        const k = y * 100000 + x;
        const liste = cases.get(k);
        if (liste) liste.push(e); else cases.set(k, [e]);
      }
    }
  }
  return cases;
}

/** Point du réseau le plus proche : { e, t } où t va de 0 (nœud « de ») à 1 (nœud « a ») ; null hors du réseau. */
export function accrocher(r, { lat, lon }) {
  const la = lat * 1e5;
  const lo = lon * 1e5;
  const ky = 1.1119493;
  const kx = ky * Math.cos(lat * RAD);
  const cy = Math.floor(la / PAS_GRILLE);
  const cx = Math.floor(lo / PAS_GRILLE);
  let mieux = null;
  for (let rayon = 0; rayon <= 3; rayon++) {
    // Tout ce qui est à moins de « rayon - 1 » cases a été vu : on s'arrête dès qu'on ne peut plus faire mieux.
    if (mieux && mieux.ecart < (rayon - 1) * PAS_GRILLE * kx) break;
    for (let y = cy - rayon; y <= cy + rayon; y++) {
      for (let x = cx - rayon; x <= cx + rayon; x++) {
        if (Math.max(Math.abs(y - cy), Math.abs(x - cx)) !== rayon) continue;
        for (const e of r.grille.get(y * 100000 + x) ?? []) {
          const u = r.de[e];
          const v = r.a[e];
          const ux = (r.lon[u] - lo) * kx;
          const uy = (r.lat[u] - la) * ky;
          const dx = (r.lon[v] - lo) * kx - ux;
          const dy = (r.lat[v] - la) * ky - uy;
          const t = Math.min(1, Math.max(0, -(ux * dx + uy * dy) / (dx * dx + dy * dy || 1)));
          const ecart = Math.hypot(ux + t * dx, uy + t * dy);
          if (!mieux || ecart < mieux.ecart) mieux = { e, t, ecart };
        }
      }
    }
  }
  return mieux && mieux.ecart <= ECART_MAX_M ? mieux : null;
}

const vitesse = (code) => (code & 31) * 5;

/**
 * Trajet le plus rapide entre un point et chaque cible (Dijkstra sur la durée) ; rend les mètres parcourus.
 * retour = true : des cibles vers le point, en respectant les sens uniques.
 */
function parcourir(r, origine, cibles, retour) {
  const { n, de, a, metres, code, debut, voisins } = r;
  const duree = new Float64Array(n).fill(Infinity);
  const km = new Float32Array(n);
  const fait = new Uint8Array(n);
  const resultats = new Array(cibles.length).fill(null);

  // Tas binaire (durée, nœud)
  let cap = 1024;
  let td = new Float64Array(cap);
  let tn = new Int32Array(cap);
  let taille = 0;
  const pousser = (d, u) => {
    if (taille === cap) {
      cap *= 2;
      const d2 = new Float64Array(cap); d2.set(td); td = d2;
      const n2 = new Int32Array(cap); n2.set(tn); tn = n2;
    }
    let i = taille++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (td[p] <= d) break;
      td[i] = td[p]; tn[i] = tn[p]; i = p;
    }
    td[i] = d; tn[i] = u;
  };
  const retirer = () => {
    const u = tn[0];
    const d = td[--taille];
    const x = tn[taille];
    let i = 0;
    for (;;) {
      let f = 2 * i + 1;
      if (f >= taille) break;
      if (f + 1 < taille && td[f + 1] < td[f]) f++;
      if (td[f] >= d) break;
      td[i] = td[f]; tn[i] = tn[f]; i = f;
    }
    td[i] = d; tn[i] = x;
    return u;
  };

  // Bouts d'un tronçon par où l'on sort du point (partir) ou par où l'on y arrive : [nœud, mètres]
  const bouts = (p, partir) => {
    const L = metres[p.e];
    const versA = [a[p.e], (1 - p.t) * L];
    const versDe = [de[p.e], p.t * L];
    if (!(code[p.e] & SENS_UNIQUE)) return [versA, versDe];
    return partir ? [versA] : [versDe];
  };
  const atteindre = (u, d, metresParcourus) => {
    if (d < duree[u]) { duree[u] = d; km[u] = metresParcourus; pousser(d, u); }
  };

  const vo = vitesse(code[origine.e]);
  for (const [u, x] of bouts(origine, !retour)) atteindre(u, x / vo, x);

  const attente = new Set();
  const arrivees = cibles.map((p, i) => { if (!p) return null; const b = bouts(p, retour); for (const [u] of b) attente.add(u); return b; });
  while (taille && attente.size) {
    const u = retirer();
    if (fait[u]) continue;
    fait[u] = 1;
    attente.delete(u);
    for (let i = debut[u]; i < debut[u + 1]; i++) {
      const e = voisins[i];
      const sortant = de[e] === u;
      if ((code[e] & SENS_UNIQUE) && sortant === retour) continue;
      const v = sortant ? a[e] : de[e];
      if (!fait[v]) atteindre(v, duree[u] + metres[e] / vitesse(code[e]), km[u] + metres[e]);
    }
  }
  for (let i = 0; i < cibles.length; i++) {
    const p = cibles[i];
    if (!p) continue;
    let d = Infinity;
    const vp = vitesse(code[p.e]);
    for (const [u, x] of arrivees[i]) {
      if (fait[u] && duree[u] + x / vp < d) { d = duree[u] + x / vp; resultats[i] = km[u] + x; }
    }
    // Même tronçon : tout droit, si le sens le permet.
    if (p.e === origine.e) {
      const avance = retour ? origine.t - p.t : p.t - origine.t;
      if (!(code[p.e] & SENS_UNIQUE) || avance >= 0) resultats[i] = Math.abs(avance) * metres[p.e];
    }
  }
  return resultats;
}

/**
 * Trajets entre le départ et des stations : Map clé -> { aller, retour } en km.
 * Une station inaccessible est absente ; null si le départ est hors du réseau. Le dernier départ est gardé en mémoire.
 */
export function trajets(r, depart, stations, cles) {
  if (!r || !depart) return null;
  const id = `${depart.lat},${depart.lon}`;
  if (r.memoire?.id !== id) r.memoire = { id, origine: accrocher(r, depart), vus: new Map() };
  const { origine, vus } = r.memoire;
  if (!origine) return null;
  const position = (st) => `${st.la},${st.lo}`;
  const manquantes = cles.filter((c) => vus.get(c)?.position !== position(stations[c]));
  if (manquantes.length) {
    const points = manquantes.map((c) => accrocher(r, { lat: stations[c].la, lon: stations[c].lo }));
    const aller = parcourir(r, origine, points, false);
    const retour = parcourir(r, origine, points, true);
    manquantes.forEach((c, i) => {
      const ok = aller[i] !== null && retour[i] !== null;
      vus.set(c, { position: position(stations[c]), trajet: ok ? { aller: aller[i] / 1000, retour: retour[i] / 1000 } : null });
    });
  }
  const res = new Map();
  for (const c of cles) { const t = vus.get(c).trajet; if (t) res.set(c, t); }
  return res;
}

/** Stations à portée du départ par la route, ponts compris : Set de clés ; null si le départ est hors du réseau. */
export function autourParRoute(r, depart, stations, kmMax) {
  const proches = Object.keys(stations ?? {}).filter((c) => distanceKm(depart, { lat: stations[c].la, lon: stations[c].lo }) <= kmMax);
  const t = trajets(r, depart, stations, proches);
  return t && new Set(proches.filter((c) => t.has(c) && t.get(c).aller <= kmMax));
}
