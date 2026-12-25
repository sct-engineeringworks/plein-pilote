// Données publiques : registre des stations, prix actuels, variations des 7 derniers jours.
import { URL_DONNEES, URL_DONNEES_SECOURS } from './config.js';
import { SOURCE_REGIE } from '../moteur/stations.mjs';
import { collecteAncienne, prixDepuisRegie, completerRecent } from '../moteur/regie.mjs';

async function lire(nom) {
  let derniereErreur;
  for (const base of [URL_DONNEES, URL_DONNEES_SECOURS]) {
    try {
      const rep = await fetch(base + nom, { cache: 'no-cache' });
      if (rep.ok) return await rep.json();
      derniereErreur = new Error(`${nom} : HTTP ${rep.status}`);
    } catch (e) {
      derniereErreur = e;
    }
  }
  throw derniereErreur ?? new Error(`Lecture impossible : ${nom}`);
}

function bannieres(stations) {
  const compte = {};
  for (const st of Object.values(stations)) if (st.b) compte[st.b] = (compte[st.b] ?? 0) + 1;
  return Object.entries(compte).sort((a, b) => b[1] - a[1]).map(([nom, n]) => ({ nom, n }));
}

export async function chargerPublic() {
  const [stations, actuel, recent, etat] = await Promise.all([
    lire('stations.json'),
    lire('actuel.json'),
    lire('recent.json').catch(() => ({ stations: {} })),
    lire('etat.json').catch(() => ({})),
  ]);
  return {
    stations: stations.stations ?? {},
    prix: actuel.stations ?? {},
    recent: recent.stations ?? {},
    collecte: etat.derniere_collecte ?? actuel.collecte ?? null,
    generation: actuel.generation ?? null,
    etat,
    bannieres: bannieres(stations.stations ?? {}),
    charge: new Date().toISOString(),
    source: 'collecte',
  };
}

/** Le fichier de la Régie, décompressé dans le navigateur (le serveur l'envoie tel quel, en .gz). */
async function lireRegie() {
  const controle = new AbortController();
  const minuterie = setTimeout(() => controle.abort(), 20000);
  try {
    const rep = await fetch(SOURCE_REGIE, { cache: 'no-store', signal: controle.signal });
    if (!rep.ok) throw new Error(`Régie : HTTP ${rep.status}`);
    let octets = new Uint8Array(await rep.arrayBuffer());
    if (octets[0] === 0x1f && octets[1] === 0x8b) {
      const flux = new Blob([octets]).stream().pipeThrough(new DecompressionStream('gzip'));
      octets = new Uint8Array(await new Response(flux).arrayBuffer());
    }
    return JSON.parse(new TextDecoder().decode(octets));
  } finally {
    clearTimeout(minuterie);
  }
}

/**
 * Secours : si les prix collectés ont plus de 30 minutes, lit la Régie directement et renvoie des données à jour.
 * Renvoie null quand ce n'est pas nécessaire ou pas possible ; l'appli garde alors les données collectées.
 */
export async function completerAvecRegie(pub, maintenant = new Date()) {
  const base = pub ?? { stations: {}, prix: {}, recent: {}, collecte: null, etat: {}, generation: null };
  if (!collecteAncienne(base.collecte, maintenant)) return null;
  if (typeof DecompressionStream === 'undefined') return null;
  const geo = await lireRegie();
  const r = prixDepuisRegie(geo, { avant: base.prix, registre: base.stations });
  const stations = Object.keys(r.nouvelles).length ? { ...base.stations, ...r.nouvelles } : base.stations;
  return {
    ...base,
    stations,
    prix: r.prix,
    recent: completerRecent(base.recent, r.prix, Math.floor(maintenant.getTime() / 6e4)),
    collecte: maintenant.toISOString(),
    collecte_publique: base.collecte,
    generation: r.generation ?? base.generation,
    bannieres: bannieres(stations),
    charge: maintenant.toISOString(),
    source: 'regie',
  };
}

// Séries : [[minute UTC, régulier, super, diesel], ...]
export function prixA(serie, minute, indice) {
  let v = null;
  for (const p of serie ?? []) {
    if (p[0] > minute) break;
    if (p[indice + 1] !== null && p[indice + 1] !== undefined) v = p[indice + 1];
  }
  return v;
}

/** Variation depuis minuit (heure de Montréal) ; null si la série commence après minuit. */
export function variationDuJour(serie, indice, minutesDepuisMinuit, maintenant = Date.now()) {
  if (!serie?.length) return null;
  const minuit = Math.floor(maintenant / 6e4) - minutesDepuisMinuit;
  if (serie[0][0] > minuit) return null;
  const avant = prixA(serie, minuit, indice);
  const apres = prixA(serie, Math.floor(maintenant / 6e4), indice);
  return avant === null || apres === null ? null : Math.round((apres - avant) * 10) / 10;
}

/** Dernier changement de prix pour un carburant : { de, a, minute }. */
export function derniereVariation(serie, indice) {
  let prec = null;
  let res = null;
  for (const p of serie ?? []) {
    const v = p[indice + 1];
    if (v === null || v === undefined) continue;
    if (prec !== null && v !== prec) res = { de: prec, a: v, minute: p[0] };
    prec = v;
  }
  return res;
}
