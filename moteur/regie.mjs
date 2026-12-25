// Lecture directe du fichier de la Régie, en secours quand les prix collectés datent trop.
// Sert à l'appli (navigateur) et au programme d'alertes (Node). La collecte reste la source normale :
// elle seule tient l'historique des relevés.
import { lireStation, dansZone } from './stations.mjs';

/** Au-delà de cet âge, les prix collectés sont jugés trop vieux et on lit la Régie directement. */
export const AGE_MAX_COLLECTE_MIN = 30;

/** Vrai si les prix collectés datent de plus de `ageMax` minutes, ou d'une date inconnue. */
export function collecteAncienne(collecte, maintenant = Date.now(), ageMax = AGE_MAX_COLLECTE_MIN) {
  const t = Date.parse(collecte ?? '');
  return !Number.isFinite(t) || new Date(maintenant).getTime() - t > ageMax * 6e4;
}

/** Fiche d'une station pour le registre, au format de donnees/stations.json. */
export function ficheStation(s) {
  return { n: s.nom, b: s.banniere, a: s.adresse, v: s.ville, cp: s.cp, r: s.region, la: s.lat, lo: s.lon, t: s.artm ? 1 : 0 };
}

/**
 * Prix actuels tirés du GeoJSON de la Régie, au format de donnees/actuel.json : cle -> [régulier, super, diesel, depuis, fermée].
 * « depuis » reste celui du dernier relevé quand le prix n'a pas bougé. Sinon il devient inconnu (null) :
 * le prix a changé à un moment quelconque depuis ce relevé.
 * Renvoie aussi les stations absentes du registre (nouvelles) et le nombre de prix qui ont changé.
 */
export function prixDepuisRegie(geo, { avant = {}, registre = {} } = {}) {
  if (geo?.type !== 'FeatureCollection' || !Array.isArray(geo.features) || geo.features.length < 500) {
    throw new Error(`format inattendu (${geo?.type}, ${geo?.features?.length} entités)`);
  }
  const prix = {};
  const nouvelles = {};
  let variations = 0;
  for (const f of geo.features) {
    const s = lireStation(f);
    if (!s || !dansZone(s)) continue;
    const p = [s.prix.regulier, s.prix.super, s.prix.diesel];
    const ferme = /ferm/i.test(s.statut) ? 1 : 0;
    const prec = avant[s.cle];
    const change = !prec || prec[0] !== p[0] || prec[1] !== p[1] || prec[2] !== p[2] || (prec[4] ?? 0) !== ferme;
    if (change) variations += 1;
    prix[s.cle] = [...p, change ? null : prec[3] ?? null, ferme];
    if (!registre[s.cle]) nouvelles[s.cle] = ficheStation(s);
  }
  if (Object.keys(prix).length < 100) throw new Error(`trop peu de stations dans la zone (${Object.keys(prix).length})`);
  const generation = geo.metadata?.generated_at ?? geo.metadata?.generatedAt ?? null;
  return { prix, nouvelles, variations, generation };
}

/** Ajoute aux séries des 7 derniers jours un point à `minute` pour chaque station dont le prix a changé. */
export function completerRecent(recent, prix, minute) {
  const res = { ...recent };
  for (const [cle, p] of Object.entries(prix)) {
    const serie = res[cle] ?? [];
    const der = serie.at(-1);
    if (!der || der[1] !== p[0] || der[2] !== p[1] || der[3] !== p[2]) res[cle] = [...serie, [minute, p[0], p[1], p[2]]];
  }
  return res;
}
