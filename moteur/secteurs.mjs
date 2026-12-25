// Secteurs prédéfinis du Grand Montréal et secteurs tracés (cercles).
import { normaliser, distanceKm, CENTRE_MTL } from './stations.mjs';

// Sur l'île et à Laval, le code postal découpe mieux que le nom de ville
// (la Régie écrit « Montréal » pour tous les arrondissements).
export const SECTEURS = [
  { id: 'mtl-centre', nom: 'Centre de Montréal', detail: 'Centre-ville, Plateau, Rosemont, Villeray, Ahuntsic, Côte-des-Neiges', fsa: ['H2', 'H3'] },
  { id: 'mtl-est', nom: 'Est de Montréal', detail: 'Hochelaga, Anjou, Saint-Léonard, Montréal-Nord, Rivière-des-Prairies', fsa: ['H1'] },
  { id: 'mtl-ouest', nom: 'Ouest de Montréal', detail: 'Saint-Laurent, NDG, Sud-Ouest, Verdun, Lachine, LaSalle', fsa: ['H4', 'H8N', 'H8P', 'H8R', 'H8S', 'H8T'] },
  { id: 'ouest-ile', nom: 'Ouest-de-l’Île', detail: 'Dorval, Pointe-Claire, Pierrefonds, Kirkland, Beaconsfield', fsa: ['H8Y', 'H8Z', 'H9'] },
  { id: 'laval', nom: 'Laval', detail: 'Chomedey, Sainte-Rose, Vimont, Duvernay, Laval-des-Rapides', fsa: ['H7'] },
  {
    id: 'rive-sud', nom: 'Rive-Sud', detail: 'Longueuil, Brossard, Saint-Lambert, Boucherville, Saint-Bruno',
    villes: ['Longueuil', 'Brossard', 'Saint-Lambert', 'Boucherville', 'Saint-Bruno-de-Montarville', 'Saint-Hubert', 'Greenfield Park', 'LeMoyne'],
  },
  {
    id: 'rive-sud-ouest', nom: 'Rive-Sud, côté ouest', detail: 'La Prairie, Candiac, Saint-Constant, Châteauguay, Beauharnois',
    villes: ['La Prairie', 'Candiac', 'Delson', 'Saint-Constant', 'Sainte-Catherine', 'Saint-Philippe', 'Saint-Mathieu', 'Châteauguay', 'Mercier', 'Léry', 'Beauharnois', 'Saint-Isidore', 'Kahnawake'],
  },
  {
    id: 'rive-sud-est', nom: 'Rive-Sud, côté est', detail: 'Sainte-Julie, Varennes, Chambly, Beloeil, Mont-Saint-Hilaire',
    villes: ['Sainte-Julie', 'Varennes', 'Saint-Amable', 'Verchères', 'Contrecoeur', 'Calixa-Lavallée', 'Chambly', 'Carignan', 'Saint-Basile-le-Grand', 'Richelieu', 'Saint-Mathias-sur-Richelieu', 'Beloeil', 'Mont-Saint-Hilaire', 'McMasterville', 'Otterburn Park', 'Saint-Mathieu-de-Beloeil', 'Saint-Jean-Baptiste'],
  },
  {
    id: 'rive-nord-est', nom: 'Rive-Nord, côté est', detail: 'Terrebonne, Mascouche, Repentigny, L’Assomption',
    villes: ['Terrebonne', 'Mascouche', 'Repentigny', 'Charlemagne', 'L’Assomption', 'Saint-Sulpice', 'Lachenaie', 'La Plaine', 'Le Gardeur'],
  },
  {
    id: 'rive-nord-ouest', nom: 'Rive-Nord, côté ouest', detail: 'Blainville, Boisbriand, Sainte-Thérèse, Saint-Eustache, Mirabel',
    villes: ['Blainville', 'Boisbriand', 'Sainte-Thérèse', 'Rosemère', 'Lorraine', 'Bois-des-Filion', 'Sainte-Anne-des-Plaines', 'Mirabel', 'Saint-Eustache', 'Deux-Montagnes', 'Sainte-Marthe-sur-le-Lac', 'Pointe-Calumet', 'Saint-Joseph-du-Lac', 'Oka'],
  },
  { id: 'saint-jerome', nom: 'Saint-Jérôme', detail: 'Saint-Jérôme et Bellefeuille', villes: ['Saint-Jérôme', 'Bellefeuille', 'Lafontaine'] },
  {
    id: 'vaudreuil', nom: 'Vaudreuil-Soulanges', detail: 'Vaudreuil-Dorion, L’Île-Perrot, Pincourt, Saint-Lazare, Hudson',
    villes: ['Vaudreuil-Dorion', 'Vaudreuil-sur-le-Lac', 'L’Île-Perrot', 'Notre-Dame-de-l’Île-Perrot', 'Pincourt', 'Terrasse-Vaudreuil', 'L’Île-Cadieux', 'Hudson', 'Saint-Lazare', 'Les Cèdres', 'Pointe-des-Cascades'],
  },
  // Hors du territoire de l'ARTM (3 ¢/L de taxe en moins), par direction depuis le centre-ville.
  { id: 'hors-artm-nord', nom: 'Hors ARTM, nord', detail: 'Saint-Lin, Sainte-Sophie, Prévost, Joliette, Sorel-Tracy', horsArtm: [290, 45] },
  { id: 'hors-artm-est', nom: 'Hors ARTM, est', detail: 'Saint-Hyacinthe, Marieville, Saint-Césaire, Granby', horsArtm: [45, 120] },
  { id: 'hors-artm-sud', nom: 'Hors ARTM, sud', detail: 'Saint-Jean-sur-Richelieu, Saint-Rémi, Napierville', horsArtm: [120, 220] },
  { id: 'hors-artm-ouest', nom: 'Hors ARTM, ouest', detail: 'Salaberry-de-Valleyfield, Coteau-du-Lac, Rigaud, Lachute', horsArtm: [220, 290] },
];

const PAR_ID = new Map(SECTEURS.map((s) => [s.id, s]));
const VILLES = new Map(SECTEURS.filter((s) => s.villes).map((s) => [s.id, new Set(s.villes.map(normaliser))]));

export function secteurPredefini(id) {
  return PAR_ID.get(id) ?? null;
}

/** Cap en degrés (0 = nord, 90 = est) du centre-ville vers un point. */
export function cap(depuis, vers) {
  const r = Math.PI / 180;
  const y = Math.sin((vers.lon - depuis.lon) * r) * Math.cos(vers.lat * r);
  const x = Math.cos(depuis.lat * r) * Math.sin(vers.lat * r) - Math.sin(depuis.lat * r) * Math.cos(vers.lat * r) * Math.cos((vers.lon - depuis.lon) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}

function dansAngle(angle, [debut, fin]) {
  return debut <= fin ? angle >= debut && angle < fin : angle >= debut || angle < fin;
}

/**
 * Une station (format du registre : v, cp, t, la, lo) est-elle dans le secteur ?
 * Un secteur tracé a la forme { id, nom, lat, lon, rayon_km }.
 */
export function dansSecteur(secteur, st) {
  if (!secteur || !st) return false;
  if (Number.isFinite(secteur.rayon_km)) return distanceKm(secteur, { lat: st.la, lon: st.lo }) <= secteur.rayon_km;
  if (secteur.fsa) return secteur.fsa.some((p) => String(st.cp ?? '').toUpperCase().startsWith(p));
  if (secteur.villes) return VILLES.get(secteur.id)?.has(normaliser(st.v)) ?? false;
  if (secteur.horsArtm) return !st.t && dansAngle(cap(CENTRE_MTL, { lat: st.la, lon: st.lo }), secteur.horsArtm);
  return false;
}

/** Les secteurs choisis dans les réglages, prédéfinis puis tracés. */
export function secteursChoisis(reglages) {
  const s = reglages?.secteurs ?? {};
  const predefinis = (s.predefinis ?? []).map(secteurPredefini).filter(Boolean);
  const cercles = (s.cercles ?? []).filter((c) => Number.isFinite(c?.lat) && Number.isFinite(c?.lon) && Number.isFinite(c?.rayon_km));
  return [...predefinis, ...cercles];
}

/** Clés des stations d'un secteur. */
export function stationsDuSecteur(secteur, registre) {
  return Object.keys(registre).filter((cle) => dansSecteur(secteur, registre[cle]));
}

/** Centre d'un secteur : celui du cercle, ou la moyenne de ses stations. */
export function centreSecteur(secteur, registre) {
  if (Number.isFinite(secteur?.rayon_km)) return { lat: secteur.lat, lon: secteur.lon };
  const cles = stationsDuSecteur(secteur, registre);
  if (!cles.length) return null;
  const s = cles.reduce((a, k) => ({ lat: a.lat + registre[k].la, lon: a.lon + registre[k].lo }), { lat: 0, lon: 0 });
  return { lat: s.lat / cles.length, lon: s.lon / cles.length };
}
