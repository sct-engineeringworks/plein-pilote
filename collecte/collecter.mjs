// Collecte des prix de la Régie de l'énergie pour le Grand Montréal élargi.
// N'enregistre que les variations ; écrit les fichiers lus par l'appli.
import { readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { SOURCE_REGIE, lireStation, dansZone } from '../moteur/stations.mjs';
import { local, plusJours } from '../moteur/temps.mjs';

const UA = 'PleinPilote/1.0 (collecte personnelle de prix de l essence)';
const DOSSIER = new URL('../donnees/', import.meta.url);
const JOURS_RECENTS = 7;

const fichier = (rel) => new URL(rel, DOSSIER);
function lireJson(rel, defaut) {
  try { return JSON.parse(readFileSync(fichier(rel), 'utf8')); } catch { return defaut; }
}
function ecrire(rel, texte) {
  mkdirSync(new URL('.', fichier(rel)), { recursive: true });
  writeFileSync(fichier(rel), texte);
}
// Une entrée par ligne : des différences git lisibles et petites.
function jsonParLigne(entete, dico) {
  const lignes = Object.keys(dico).sort().map((k) => `${JSON.stringify(k)}:${JSON.stringify(dico[k])}`);
  const tete = Object.entries(entete).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)},`).join('\n');
  return `{\n${tete}\n"stations":{\n${lignes.join(',\n')}\n}}\n`;
}
const fmtPrix = (x) => (x === null || x === undefined ? '' : x.toFixed(1));

async function telecharger(etag) {
  const entetes = { 'User-Agent': UA, 'Accept-Encoding': 'gzip' };
  if (etag) entetes['If-None-Match'] = etag;
  const rep = await fetch(SOURCE_REGIE, { headers: entetes });
  if (rep.status === 304) return { inchange: true };
  if (!rep.ok) throw new Error(`Régie : HTTP ${rep.status}`);
  let octets = Buffer.from(await rep.arrayBuffer());
  if (octets[0] === 0x1f && octets[1] === 0x8b) octets = gunzipSync(octets);
  const geo = JSON.parse(octets.toString('utf8'));
  if (geo?.type !== 'FeatureCollection' || !Array.isArray(geo.features) || geo.features.length < 500) {
    throw new Error(`Régie : format inattendu (${geo?.type}, ${geo?.features?.length} entités)`);
  }
  return { geo, etag: rep.headers.get('etag'), modifie: rep.headers.get('last-modified') };
}

async function principal() {
  const debut = Date.now();
  const maintenant = new Date();
  const ici = local(maintenant);
  const etat = lireJson('etat.json', {});
  const res = await telecharger(etat.etag);
  etat.derniere_collecte = maintenant.toISOString();
  if (res.inchange) {
    etat.dernier_resultat = 'inchangé';
    ecrire('etat.json', JSON.stringify(etat, null, 1) + '\n');
    console.log('Fichier de la Régie inchangé.');
    return;
  }

  const toutes = res.geo.features.map(lireStation).filter(Boolean);
  const zone = toutes.filter((s) => dansZone(s));
  const generation = res.geo.metadata?.generated_at ?? res.geo.metadata?.generatedAt ?? res.modifie ?? null;

  // Registre des stations (métadonnées stables)
  const registre = lireJson('stations.json', { stations: {} }).stations ?? {};
  let registreModifie = false;
  for (const s of zone) {
    const meta = { n: s.nom, b: s.banniere, a: s.adresse, v: s.ville, cp: s.cp, r: s.region, la: s.lat, lo: s.lon, t: s.artm ? 1 : 0 };
    if (JSON.stringify(registre[s.cle]) !== JSON.stringify(meta)) { registre[s.cle] = meta; registreModifie = true; }
  }
  if (registreModifie || !existsSync(fichier('stations.json'))) {
    ecrire('stations.json', jsonParLigne({ source: 'Régie de l’énergie du Québec', maj: maintenant.toISOString() }, registre));
  }

  // Prix actuels et variations
  const avant = lireJson('actuel.json', { stations: {} }).stations ?? {};
  const apres = {};
  const variations = [];
  for (const s of zone) {
    const p = [s.prix.regulier, s.prix.super, s.prix.diesel];
    const ferme = /ferm/i.test(s.statut) ? 1 : 0;
    const prec = avant[s.cle];
    const change = !prec || prec[0] !== p[0] || prec[1] !== p[1] || prec[2] !== p[2] || (prec[4] ?? 0) !== ferme;
    apres[s.cle] = [...p, change ? maintenant.toISOString() : prec[3], ferme];
    if (change) variations.push({ s, p, ferme, nouvelle: !prec });
  }

  // Historique du jour : un état de départ, puis les variations
  const cheminJour = `historique/${ici.annee}/${ici.mois}/${ici.date}.csv`;
  if (!existsSync(fichier(cheminJour))) {
    const lignes = zone.map((s) => [ici.heure, s.cle, fmtPrix(s.prix.regulier), fmtPrix(s.prix.super), fmtPrix(s.prix.diesel), 'depart'].join(','));
    ecrire(cheminJour, `heure,cle,regulier,super,diesel,motif\n${lignes.join('\n')}\n`);
  } else if (variations.length) {
    const lignes = variations.map(({ s, p, ferme }) => [ici.heure, s.cle, ...p.map(fmtPrix), ferme ? 'fermee' : 'variation'].join(','));
    appendFileSync(fichier(cheminJour), `${lignes.join('\n')}\n`);
  }

  if (variations.length || !existsSync(fichier('actuel.json'))) {
    ecrire('actuel.json', jsonParLigne({ source: 'Régie de l’énergie du Québec', generation, collecte: maintenant.toISOString() }, apres));
  }

  // Sept derniers jours de variations, pour les courbes de l'appli
  const recent = lireJson('recent.json', { stations: {} }).stations ?? {};
  const limite = Date.parse(`${plusJours(ici.date, -JOURS_RECENTS)}T00:00:00Z`) / 6e4;
  const minute = Math.round(maintenant.getTime() / 6e4);
  for (const { s, p } of variations) (recent[s.cle] ??= []).push([minute, ...p]);
  for (const cle of Object.keys(recent)) {
    if (!apres[cle]) { delete recent[cle]; continue; }
    const serie = recent[cle];
    const garde = serie.filter((x) => x[0] >= limite);
    const avantFenetre = serie.filter((x) => x[0] < limite).at(-1);
    recent[cle] = avantFenetre ? [avantFenetre, ...garde] : garde;
  }
  if (variations.length || !existsSync(fichier('recent.json'))) {
    ecrire('recent.json', jsonParLigne({ unite: 'minutes depuis 1970 (UTC), prix en ¢/L : régulier, super, diesel' }, recent));
  }

  etat.premiere_collecte ??= maintenant.toISOString();
  Object.assign(etat, {
    dernier_resultat: 'ok', generation, etag: res.etag,
    stations_quebec: toutes.length, stations_zone: zone.length, variations: variations.length,
    duree_ms: Date.now() - debut,
  });
  ecrire('etat.json', JSON.stringify(etat, null, 1) + '\n');
  console.log(`Régie générée ${generation} · ${toutes.length} stations au Québec, ${zone.length} dans la zone · ${variations.length} variations.`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `variations=${variations.length}\nheure=${ici.date} ${ici.heure}\n`);
  if (!etat.metadonnees_vues) {
    console.log('Métadonnées du fichier :', JSON.stringify(res.geo.metadata));
    etat.metadonnees_vues = true;
    ecrire('etat.json', JSON.stringify(etat, null, 1) + '\n');
  }
}

principal().catch((e) => {
  console.error(`Échec de la collecte : ${e.message}`);
  process.exitCode = 1;
});
