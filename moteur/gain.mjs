// Gain net d'une station : économie à la pompe moins l'essence du trajet en plus.
// Tout est comparé à la station la plus proche du point de départ. Module pur.
import { distanceKm, normaliser } from './stations.mjs';

/** Point de départ : la position si elle est connue, sinon le secteur tracé choisi (le premier par défaut). */
export function pointDepart(reglages, position = null) {
  if (Number.isFinite(position?.lat) && Number.isFinite(position?.lon)) return { type: 'position', id: 'position', nom: 'Ma position', lat: position.lat, lon: position.lon };
  const cercles = (reglages?.secteurs?.cercles ?? []).filter((c) => Number.isFinite(c?.lat) && Number.isFinite(c?.lon) && Number.isFinite(c?.rayon_km));
  const c = cercles.find((x) => x.id === reglages?.depart) ?? cercles[0];
  return c ? { type: 'secteur', id: c.id, nom: c.nom, lat: c.lat, lon: c.lon } : null;
}

// Les régions de la Régie sont séparées par des cours d'eau : la distance à vol d'oiseau y trompe.
const RIVES = { montreal: 'montreal', laval: 'laval', laurentides: 'nord', lanaudiere: 'nord', monteregie: 'sud', estrie: 'sud' };
export const riveDe = (st) => RIVES[normaliser(st?.r)] ?? null;

/** Rive du point de départ, d'après la station la plus proche. */
export function riveDepart(depart, stations) {
  let min = Infinity;
  let rive = null;
  for (const st of Object.values(stations ?? {})) {
    const d = distanceKm(depart, { lat: st.la, lon: st.lo });
    if (d < min) { min = d; rive = riveDe(st); }
  }
  return rive;
}

/** Clés des stations à portée du départ, sans traverser l'eau. */
export function autourDuDepart(depart, stations, rayon) {
  const rive = riveDepart(depart, stations);
  return Object.keys(stations ?? {}).filter((cle) => {
    const st = stations[cle];
    return riveDe(st) === rive && distanceKm(depart, { lat: st.la, lon: st.lo }) <= rayon;
  });
}

const sou = (x) => Math.round(x * 100) / 100;

/**
 * Ajoute à chaque station sa distance et son gain net, puis trie du plus grand gain au plus petit.
 * liste : [{ cle, st, prix, … }] ; rend { reference, liste }.
 * routes : Map clé -> { aller, retour } en km (voir routes.mjs). Sans elle, ou pour une station absente,
 * le trajet est estimé : ligne droite × facteurRoute.
 */
export function classerParGain(liste, depart, { litres, consommation, facteurRoute = 1.3, routes = null }) {
  const avec = liste.map((c) => {
    const vol = distanceKm(depart, { lat: c.st.la, lon: c.st.lo });
    const t = routes?.get(c.cle);
    if (t) return { ...c, distance_km: t.aller, boucle_km: t.aller + t.retour, par_route: true };
    // Avec des routes pour les autres, la distance estimée doit rester comparable.
    return { ...c, distance_km: routes ? vol * facteurRoute : vol, boucle_km: 2 * vol * facteurRoute, par_route: false };
  });
  if (!avec.length) return { reference: null, liste: [] };
  const reference = avec.reduce((a, b) => (b.boucle_km < a.boucle_km || (b.boucle_km === a.boucle_km && b.prix < a.prix) ? b : a));
  for (const c of avec) {
    const km = c.boucle_km - reference.boucle_km;
    const trajet = ((km * consommation) / 100) * (c.prix / 100);
    const brut = ((reference.prix - c.prix) / 100) * litres;
    c.gain = { net: sou(brut - trajet), brut: sou(brut), trajet: sou(trajet), km: Math.round(km * 10) / 10, par_route: c.par_route && reference.par_route, litres };
  }
  avec.sort((a, b) => b.gain.net - a.gain.net || a.distance_km - b.distance_km || a.cle.localeCompare(b.cle));
  return { reference, liste: avec };
}
