// Données publiques : registre des stations, prix actuels, variations des 7 derniers jours.
import { URL_DONNEES, URL_DONNEES_SECOURS } from './config.js';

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

export async function chargerPublic() {
  const [stations, actuel, recent, etat] = await Promise.all([
    lire('stations.json'),
    lire('actuel.json'),
    lire('recent.json').catch(() => ({ stations: {} })),
    lire('etat.json').catch(() => ({})),
  ]);
  const compte = {};
  for (const st of Object.values(stations.stations ?? {})) if (st.b) compte[st.b] = (compte[st.b] ?? 0) + 1;
  return {
    stations: stations.stations ?? {},
    prix: actuel.stations ?? {},
    recent: recent.stations ?? {},
    collecte: etat.derniere_collecte ?? actuel.collecte ?? null,
    generation: actuel.generation ?? null,
    etat,
    bannieres: Object.entries(compte).sort((a, b) => b[1] - a[1]).map(([nom, n]) => ({ nom, n })),
    charge: new Date().toISOString(),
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
