// Lecture et normalisation du fichier des stations de la Régie de l'énergie.
export const SOURCE_REGIE = 'https://regieessencequebec.ca/stations.geojson.gz';
export const CENTRE_MTL = { lat: 45.5017, lon: -73.5673 };
export const RAYON_ZONE_KM = 70;
export const CARBURANTS = ['regulier', 'super', 'diesel'];
const TYPES = { 'régulier': 'regulier', 'regulier': 'regulier', 'super': 'super', 'diesel': 'diesel' };

export function normaliser(texte) {
  return String(texte ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Distance à vol d'oiseau, en km. */
export function distanceKm(a, b) {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Identifiant stable d'une station : le fichier de la Régie n'en fournit pas. */
export function cleStation(adresse, codePostal) {
  const texte = `${normaliser(adresse)}|${String(codePostal ?? '').replace(/\s+/g, '').toUpperCase()}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < texte.length; i++) {
    h ^= texte.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(7, '0');
}

export function villeDe(adresse) {
  const morceaux = String(adresse ?? '').split(',');
  return morceaux.length > 1 ? morceaux.at(-1).trim() : '';
}

const PETITS_MOTS = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'sur', 'en', 'aux', 'au', 'et', 'l', 'd']);
/** « SAINT-JEAN-SUR-RICHELIEU » -> « Saint-Jean-sur-Richelieu » ; retire « (ville & paroisse) ». */
export function joliNom(nom) {
  let s = String(nom ?? '').replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  if (s && s === s.toUpperCase() && /\p{Lu}/u.test(s)) {
    s = s.toLowerCase().replace(/\p{L}+/gu, (mot, i, tout) => {
      const apresApostrophe = i > 0 && /['’]/.test(tout[i - 1]);
      if (i > 0 && !apresApostrophe && PETITS_MOTS.has(mot)) return mot;
      return mot[0].toUpperCase() + mot.slice(1);
    });
  }
  return s;
}

/** Partie de l'adresse avant la ville. */
export function rueDe(adresse) {
  const morceaux = String(adresse ?? '').split(',');
  return (morceaux.length > 1 ? morceaux.slice(0, -1).join(',') : morceaux[0]).trim();
}

/** « 159.4¢ » -> 159.4 ; null si absent ou invraisemblable. */
export function lirePrix(texte) {
  if (texte === null || texte === undefined) return null;
  const n = Number.parseFloat(String(texte).replace(',', '.').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n >= 50 && n <= 400 ? Math.round(n * 10) / 10 : null;
}

// Territoire de l'ARTM (taxe de 3 ¢/L), d'après Revenu Québec, plus les noms
// d'arrondissements ou de secteurs qu'on retrouve dans certaines adresses.
const ARTM = [
  "Baie-D'Urfé", 'Beaconsfield', 'Beauharnois', 'Belœil', 'Blainville', 'Boisbriand', 'Bois-des-Filion',
  'Boucherville', 'Brossard', 'Calixa-Lavallée', 'Candiac', 'Carignan', 'Chambly', 'Charlemagne', 'Châteauguay',
  'Contrecoeur', 'Côte-Saint-Luc', 'Delson', 'Deux-Montagnes', 'Dollard-Des Ormeaux', 'Dorval', 'Hampstead',
  'Hudson', 'Kahnawake', 'Kirkland', "L'Assomption", "L'Île-Cadieux", "L'Île-Dorval", "L'Île-Perrot", 'La Prairie',
  'Laval', 'Léry', 'Les Cèdres', 'Longueuil', 'Lorraine', 'Mascouche', 'McMasterville', 'Mercier', 'Mirabel',
  'Montréal', 'Montréal-Est', 'Montréal-Ouest', 'Mont-Royal', 'Mont-Saint-Hilaire', "Notre-Dame-de-l'Île-Perrot",
  'Oka', 'Otterburn Park', 'Pincourt', 'Pointe-Calumet', 'Pointe-Claire', 'Pointe-des-Cascades', 'Repentigny',
  'Richelieu', 'Rosemère', 'Saint-Amable', 'Saint-Basile-le-Grand', 'Saint-Bruno-de-Montarville', 'Saint-Constant',
  'Sainte-Anne-de-Bellevue', 'Sainte-Anne-des-Plaines', 'Sainte-Catherine', 'Sainte-Julie', 'Sainte-Marthe-sur-le-Lac',
  'Sainte-Thérèse', 'Saint-Eustache', 'Saint-Isidore', 'Saint-Jean-Baptiste', 'Saint-Jérôme', 'Saint-Joseph-du-Lac',
  'Saint-Lambert', 'Saint-Lazare', 'Saint-Mathias-sur-Richelieu', 'Saint-Mathieu', 'Saint-Mathieu-de-Belœil',
  'Saint-Philippe', 'Saint-Sulpice', 'Senneville', 'Terrasse-Vaudreuil', 'Terrebonne', 'Varennes', 'Vaudreuil-Dorion',
  'Vaudreuil-sur-le-Lac', 'Verchères', 'Westmount',
  // Arrondissements et anciens noms
  'Anjou', 'Lachine', 'LaSalle', 'Montréal-Nord', 'Pierrefonds', 'Roxboro', 'Saint-Laurent', 'Saint-Léonard', 'Verdun',
  'Rivière-des-Prairies', 'Pointe-aux-Trembles', 'Dollard-des-Ormeaux', 'Île-Bizard', "L'Île-Bizard", 'Outremont',
  'Saint-Hubert', 'Greenfield Park', 'LeMoyne', 'Chomedey', 'Sainte-Rose', 'Vimont', 'Auteuil', 'Fabreville',
  'Duvernay', 'Pont-Viau', 'Laval-des-Rapides', 'Sainte-Dorothée', 'Saint-François', 'Saint-Vincent-de-Paul',
  'Lachenaie', 'La Plaine', 'Le Gardeur', 'Mont-Saint-Hilaire', 'Beloeil', 'Saint-Mathieu-de-Beloeil',
];
const ARTM_NORM = new Set(ARTM.map(normaliser));
const REGIONS_ARTM = new Set(['montreal', 'laval']);

export function estArtm(ville, region) {
  return REGIONS_ARTM.has(normaliser(region)) || ARTM_NORM.has(normaliser(ville));
}

/** Transforme une entité GeoJSON de la Régie en station normalisée. */
export function lireStation(f) {
  const p = f?.properties ?? {};
  const [lon, lat] = f?.geometry?.coordinates ?? [];
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) return null;
  const prix = { regulier: null, super: null, diesel: null };
  for (const x of p.Prices ?? []) {
    const type = TYPES[normaliser(x?.GasType)];
    if (type && x?.IsAvailable !== false) prix[type] = lirePrix(x?.Price);
  }
  const ville = joliNom(villeDe(p.Address));
  const banniere = String(p.brand ?? '').trim();
  return {
    cle: cleStation(p.Address, p.PostalCode),
    nom: String(p.Name ?? '').trim(),
    banniere: !banniere || /^aucun/i.test(banniere) ? '' : banniere,
    adresse: rueDe(p.Address),
    ville,
    cp: String(p.PostalCode ?? '').trim().toUpperCase(),
    region: String(p.Region ?? '').trim(),
    lat: Math.round(lat * 1e5) / 1e5,
    lon: Math.round(lon * 1e5) / 1e5,
    statut: String(p.Status ?? '').trim(),
    artm: estArtm(ville, p.Region),
    prix,
  };
}

export function dansZone(station, centre = CENTRE_MTL, rayon = RAYON_ZONE_KM) {
  return distanceKm(centre, station) <= rayon;
}
