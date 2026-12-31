// Règles de recommandation, version 1 (voir le cahier de conception).
// Module pur : le même code tourne dans l'appli et dans le programme d'alertes.
import { local, plusJours, ecartJours, enMinutes } from './temps.mjs';
import { distanceKm, normaliser } from './stations.mjs';
import { secteursChoisis, dansSecteur } from './secteurs.mjs';
import { pointDepart, autourDuDepart, classerParGain } from './gain.mjs';
import { trajets, autourParRoute } from './routes.mjs';
import * as F from './format.mjs';

export const TAXES_VENTE = 1.14975; // TPS 5 % + TVQ 9,975 %, appliquées par-dessus les taxes sur l'essence
export const INDICE = { regulier: 0, super: 1, diesel: 2 };
export const NOM_CARBURANT = { regulier: 'régulier', super: 'super', diesel: 'diesel' };

export const REGLAGES_DEFAUT = Object.freeze({
  version: 1,
  heure_conseil: '18:00', // après la prévision de GasWizard (lue vers 17 h 25) et au début du creux du soir
  jours_actifs: [0, 1, 2, 3, 4, 5, 6],
  seulement_si_action: true,
  rappel_soir: true,
  alertes_baisse: true,
  seuil_baisse: 3,
  heures_calmes: { actif: true, debut: '23:00', fin: '07:00' },
  carburant: 'regulier',
  bannieres_exclues: [],
  reservoir_litres: 50,
  consommation: 9,
  pause_jours: 3,
  pause_levee: null,
  accueil: 'verte',
  depart: null,
  secteurs: { predefinis: [], cercles: [] },
  favorites: [],
  appareils: {},
  maj: null,
});

export const SEUILS_DEFAUT = Object.freeze({
  mesure: 3, gaswizard: 2, caa: 5, hausse_passee: 3, detour_dollars: 1, rayon_recherche_km: 12, facteur_route: 1.3, baisse_soir: 2,
});

export const ACCUEILS = Object.freeze(['verte', 'route', 'courbe']);

// Creux de la soirée, mesuré du 13 au 28 décembre 2026 (714 stations à 40 km ou moins de Montréal) :
// à 20 h, environ 7 ¢/L de moins qu'à 7 h, 16 jours sur 16. À revoir avec des relevés hors des Fêtes.
export const CRENEAU_SOIR = Object.freeze({ debut: '18:00', fin: '22:30' });

// Le matin est le moment le plus cher : les prix remontent peu après minuit et ne redescendent qu'au fil du jour.
export const MATIN = Object.freeze({ debut: '00:30', fin: '12:00', ecart: 7 });

export const VERDICTS = Object.freeze({
  plein: 'Fais le plein ce soir',
  attendre: 'Attends demain soir',
  minimum: 'Mets le minimum',
  rien: 'Rien de spécial',
  pause: 'En pause',
});

export const REGLES = Object.freeze({
  pause: { nom: 'Pause après un plein', statut: 'établie' },
  mesure: { nom: 'Mesure fiscale dans les 3 jours', statut: 'établie' },
  gaswizard: { nom: 'Prévision GasWizard pour demain', statut: 'à vérifier' },
  caa: { nom: 'Prix réaliste de CAA-Québec', statut: 'à vérifier' },
  // Aucune règle par jour de la semaine : sur 23 jeudis (prix moyens quotidiens de Montréal, 2023 à 2026),
  // le vendredi a monté d'au moins 2 ¢ 4 fois et baissé d'au moins 2 ¢ 5 fois. Dimanche : retiré en 1.3.1.
  aucune: { nom: 'Aucun signal', statut: 'établie' },
});

const MIN_STATIONS_VARIATION = 3;

const premiereMaj = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const arrondi = (x) => Math.round(x * 10) / 10;
const SANS_RAISON = 'aucune raison d’attendre ni de te presser';

export function reglagesComplets(r) {
  const d = REGLAGES_DEFAUT;
  const src = r && typeof r === 'object' ? r : {};
  const out = { ...d, ...src };
  out.heures_calmes = { ...d.heures_calmes, ...(src.heures_calmes ?? {}) };
  out.secteurs = {
    predefinis: [...new Set(src.secteurs?.predefinis ?? [])],
    cercles: [...(src.secteurs?.cercles ?? [])],
  };
  out.favorites = [...new Set(src.favorites ?? [])];
  out.bannieres_exclues = [...(src.bannieres_exclues ?? [])];
  out.jours_actifs = Array.isArray(src.jours_actifs) ? [...src.jours_actifs] : [...d.jours_actifs];
  out.appareils = { ...(src.appareils ?? {}) };
  if (!(out.carburant in INDICE)) out.carburant = 'regulier';
  if (!ACCUEILS.includes(out.accueil)) out.accueil = d.accueil;
  for (const k of ['reservoir_litres', 'consommation', 'pause_jours', 'seuil_baisse']) {
    if (!Number.isFinite(Number(out[k]))) out[k] = d[k];
    out[k] = Number(out[k]);
  }
  return out;
}

/**
 * Effet d'une mesure à la pompe, en ¢/L, taxes de vente comprises.
 * Une mesure peut préciser sa variation par carburant (variations_taxe), sinon variation_taxe vaut pour tous.
 */
export function effetPompe(m, carburant = 'regulier') {
  if (Number.isFinite(m?.effets_pompe?.[carburant])) return m.effets_pompe[carburant];
  if (Number.isFinite(m?.variations_taxe?.[carburant])) return arrondi(m.variations_taxe[carburant] * TAXES_VENTE);
  if (Number.isFinite(m?.effet_pompe)) return m.effet_pompe;
  if (Number.isFinite(m?.variation_taxe)) return arrondi(m.variation_taxe * TAXES_VENTE);
  return null;
}

/** Prix d'une station pour un carburant ; null si fermée ou sans prix. */
export function prixStation(prix, cle, carburant = 'regulier') {
  const p = prix?.[cle];
  if (!p || p[4]) return null;
  const v = p[INDICE[carburant] ?? 0];
  return Number.isFinite(v) ? v : null;
}

/**
 * Stations à considérer : favorites et stations des secteurs, hors bannières exclues.
 * Avec un point de départ, s'ajoutent celles qui l'entourent : un secteur n'est pas une frontière.
 * Avec le réseau routier, la portée se mesure par la route, ponts compris ; sinon, même rive seulement.
 */
export function candidats({ reglages, stations, prix, depart = null, rayon = SEUILS_DEFAUT.rayon_recherche_km, facteurRoute = SEUILS_DEFAUT.facteur_route, reseau = null }) {
  const r = reglagesComplets(reglages);
  const exclues = new Set(r.bannieres_exclues.map(normaliser));
  const secteurs = secteursChoisis(r);
  const favorites = new Set(r.favorites);
  const autour = (depart && reseau && autourParRoute(reseau, depart, stations, rayon * facteurRoute))
    || new Set(depart ? autourDuDepart(depart, stations, rayon) : []);
  const liste = [];
  for (const [cle, st] of Object.entries(stations ?? {})) {
    const p = prixStation(prix, cle, r.carburant);
    if (p === null) continue;
    if (st.b && exclues.has(normaliser(st.b))) continue;
    const dans = secteurs.filter((s) => dansSecteur(s, st));
    const favorite = favorites.has(cle);
    if (!dans.length && !favorite && !autour.has(cle)) continue;
    liste.push({ cle, st, prix: p, depuis: prix[cle][3] ?? null, favorite, secteurs: dans });
  }
  return liste;
}

/** Trajets par la route vers les stations d'une liste de candidats ; null sans réseau ou hors de sa zone. */
export function routesVers(liste, depart, reseau) {
  if (!depart || !reseau) return null;
  return trajets(reseau, depart, Object.fromEntries(liste.map((c) => [c.cle, c.st])), liste.map((c) => c.cle));
}

const parPrix = (a, b) => a.prix - b.prix || Number(b.favorite) - Number(a.favorite) || (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9) || a.cle.localeCompare(b.cle);

/** Nom du lieu à afficher pour une station : secteur tracé, sinon secteur prédéfini, sinon ville. */
export function lieuDe(c) {
  const cercle = c.secteurs?.find((s) => Number.isFinite(s.rayon_km));
  if (cercle) return { type: 'secteur', nom: cercle.nom };
  if (c.secteurs?.length) return { type: 'secteur', nom: c.secteurs[0].nom };
  return { type: 'ville', nom: c.st?.v ?? '' };
}

function versStation(c, extra = {}) {
  if (!c) return null;
  return {
    cle: c.cle, nom: c.st.n, banniere: c.st.b, adresse: c.st.a, ville: c.st.v,
    lat: c.st.la, lon: c.st.lo, artm: !!c.st.t, prix: c.prix, depuis: c.depuis,
    favorite: c.favorite, distance_km: c.distance_km ?? null, origine: c.origine ?? null,
    lieu: lieuDe(c), ...extra,
  };
}

/**
 * Choix de la station. Avec un point de départ (position ou secteur tracé), la meilleure est celle
 * au plus grand gain net ; la plus proche reste conseillée si s'éloigner rapporte 1 $ ou moins.
 * Sans point de départ, la moins chère.
 */
export function choisirStation(liste, { position = null, reglages, seuils = SEUILS_DEFAUT, reseau = null } = {}) {
  if (!liste?.length) return { station: null, autres: [] };
  const r = reglagesComplets(reglages);
  const depart = pointDepart(r, position);
  if (!depart) {
    const tri = [...liste].sort(parPrix);
    return { station: versStation(tri[0]), autres: tri.slice(1, 4).map((c) => versStation(c)) };
  }
  const { reference, liste: tri } = classerParGain(liste, depart, { litres: r.reservoir_litres, consommation: r.consommation, facteurRoute: seuils.facteur_route, routes: routesVers(liste, depart, reseau) });
  const origine = depart.type === 'position' ? 'position' : depart.nom;
  const rendre = (c) => versStation({ ...c, origine }, {
    gain: { ...c.gain, reference: { cle: reference.cle, nom: reference.st.b || reference.st.n, prix: reference.prix, distance_km: reference.distance_km } },
  });
  const meilleur = tri[0].gain.net > seuils.detour_dollars ? tri[0] : reference;
  return { station: rendre(meilleur), autres: tri.filter((c) => c !== meilleur).slice(0, 3).map(rendre) };
}

/** Station la moins chère de chaque secteur choisi. */
export function meilleuresParSecteur(liste, reglages) {
  const r = reglagesComplets(reglages);
  return secteursChoisis(r).map((s) => {
    const dans = liste.filter((c) => c.secteurs.some((x) => x.id === s.id)).sort(parPrix);
    return { secteur: { id: s.id, nom: s.nom, cercle: Number.isFinite(s.rayon_km) }, station: versStation(dans[0]), nombre: dans.length };
  });
}

/** Prochaine mesure fiscale (non annulée), avec le nombre de jours avant son entrée en vigueur. */
export function prochaineMesure(mesures, ici, carburant = 'regulier') {
  const liste = (Array.isArray(mesures) ? mesures : mesures?.mesures ?? [])
    .filter((m) => m && m.date && m.statut !== 'annulée' && effetPompe(m, carburant) !== null)
    .filter((m) => m.date > ici.date || (m.date === ici.date && ici.minutes < enMinutes(m.heure ?? '00:01')))
    .sort((a, b) => a.date.localeCompare(b.date));
  const m = liste[0];
  return m ? { ...m, effet: effetPompe(m, carburant), jours: ecartJours(ici.date, m.date), heure: m.heure ?? '00:01' } : null;
}

/** Pause après « J'ai fait le plein ». */
export function etatPause(pleins, reglages, ici) {
  const r = reglagesComplets(reglages);
  const dernier = (Array.isArray(pleins) ? pleins : pleins?.pleins ?? []).map((p) => p?.date).filter(Boolean).sort().at(-1);
  if (!dernier || !(r.pause_jours > 0)) return null;
  if (r.pause_levee && r.pause_levee >= dernier) return null;
  const reprise = plusJours(dernier, r.pause_jours);
  return ici.date < reprise ? { depuis: dernier, reprise } : null;
}

/** Signal GasWizard : variation prévue pour demain. */
export function signalGasWizard(lecture, ici, carburant = 'regulier', seuils = SEUILS_DEFAUT) {
  const d = lecture?.derniere;
  const demain = plusJours(ici.date, 1);
  const enPanne = lecture?.etat?.erreur && lecture?.etat?.echecs_depuis;
  if (!d) return { etat: enPanne ? 'erreur' : 'absent', texte: enPanne ? 'GasWizard est illisible pour l’instant.' : 'Pas encore de lecture de GasWizard.' };
  if (d.pour === demain) {
    const v = carburant === 'regulier' ? d.variation : d.variations?.[carburant] ?? d.variation;
    if (!Number.isFinite(v)) return { etat: 'absent', texte: 'Variation de GasWizard illisible.' };
    const base = { variation: v, prevu: carburant === 'regulier' ? d.regulier : d[carburant] ?? null, pour: d.pour };
    if (v >= seuils.gaswizard) return { ...base, etat: 'hausse', texte: `GasWizard prévoit une hausse de ${F.cents(v)} demain.` };
    if (v <= -seuils.gaswizard) return { ...base, etat: 'baisse', texte: `GasWizard prévoit une baisse de ${F.cents(v)} demain.` };
    return { ...base, etat: 'stable', texte: v === 0 ? 'GasWizard ne prévoit aucun changement demain.' : `GasWizard prévoit ${F.ecart(v)} demain, trop peu pour agir.` };
  }
  if (enPanne) return { etat: 'erreur', texte: 'GasWizard est illisible pour l’instant.' };
  if (d.pour === ici.date) return { etat: 'en_attente', texte: 'La prévision de GasWizard pour demain n’est pas encore publiée.' };
  return { etat: 'ancien', texte: `Dernière prévision de GasWizard : ${F.date(d.pour)}.` };
}

/** Région CAA-Québec d'une station, d'après la région de la Régie. */
export function regionCaa(station) {
  const r = normaliser(station?.r ?? station?.region ?? '');
  return { montreal: 'Montréal', laval: 'Laval', monteregie: 'Montérégie', laurentides: 'Laurentides', lanaudiere: 'Lanaudière', estrie: 'Estrie' }[r] ?? null;
}

/** Signal CAA-Québec : écart entre le prix moyen affiché et le prix réaliste. */
export function signalCaa(lecture, region, ici, carburant = 'regulier', seuils = SEUILS_DEFAUT) {
  const d = lecture?.derniere;
  if (!d) return { etat: lecture?.etat?.erreur ? 'erreur' : 'absent', texte: 'Pas encore de lecture de CAA-Québec.' };
  const jour = String(d.date_modif ?? d.lu ?? '').slice(0, 10);
  if (jour && ecartJours(jour, ici.date) > 4) return { etat: 'ancien', texte: `Données de CAA-Québec du ${F.date(jour, { jour: false })}, trop anciennes pour conclure.` };
  if (!region) return { etat: 'absent', texte: 'Région CAA-Québec inconnue pour tes stations.' };
  const cle = Object.keys(d.regions ?? {}).find((k) => normaliser(k) === normaliser(region));
  const reg = cle ? d.regions[cle] : null;
  if (!reg || !Number.isFinite(reg.moyen) || !Number.isFinite(reg.realiste)) return { etat: 'absent', texte: `Pas de données de CAA-Québec pour ${region}.` };
  const ecart = arrondi(reg.moyen - reg.realiste);
  const base = { region, moyen: reg.moyen, realiste: reg.realiste, ecart, jour };
  if (carburant !== 'regulier') return { ...base, etat: 'info', texte: `Le prix réaliste de CAA-Québec ne vaut que pour le régulier.` };
  if (ecart >= seuils.caa) return { ...base, etat: 'cher', texte: `À ${region}, le prix moyen affiché (${F.prix(reg.moyen)}) dépasse de ${F.cents(ecart)} le prix réaliste de CAA-Québec (${F.prix(reg.realiste)}).` };
  if (ecart <= -seuils.caa) return { ...base, etat: 'bas', texte: `À ${region}, le prix moyen affiché (${F.prix(reg.moyen)}) est ${F.cents(ecart)} sous le prix réaliste de CAA-Québec (${F.prix(reg.realiste)}) : une remontée est possible.` };
  return { ...base, etat: 'normal', texte: `À ${region}, le prix moyen affiché (${F.prix(reg.moyen)}) est proche du prix réaliste de CAA-Québec (${F.prix(reg.realiste)}).` };
}

/**
 * Variation moyenne depuis la veille à la même heure, en ¢/L, sur les mêmes stations ; null sans assez de relevés.
 * recent : { cle: [[minute UTC, régulier, super, diesel], …] }, une entrée par changement de prix.
 */
export function variationDepuisHier(liste, recent, maintenant, carburant = 'regulier') {
  const hier = Math.floor(new Date(maintenant).getTime() / 6e4) - 1440;
  const i = (INDICE[carburant] ?? 0) + 1;
  const ecarts = [];
  for (const c of liste ?? []) {
    const avant = (recent?.[c.cle] ?? []).filter((p) => p[0] <= hier && Number.isFinite(p[i])).at(-1);
    if (avant) ecarts.push(c.prix - avant[i]);
  }
  return ecarts.length >= MIN_STATIONS_VARIATION ? arrondi(ecarts.reduce((a, b) => a + b, 0) / ecarts.length) : null;
}

/** Âge des prix de la Régie. */
export function etatRegie(collecte, maintenant) {
  if (!collecte) return { etat: 'absent', age_min: null, texte: 'Prix des stations indisponibles.' };
  const age = Math.round((new Date(maintenant) - new Date(collecte)) / 6e4);
  if (age > 180) return { etat: 'ancien', age_min: age, texte: `Les prix des stations n’ont pas été relevés depuis ${Math.floor(age / 60)} h.` };
  return { etat: 'ok', age_min: age, texte: `Prix des stations relevés ${F.depuis(collecte, maintenant)}.` };
}

/** Phrase sur la station conseillée, comme dans la notification. */
export function phraseStation(station, carburant = 'regulier') {
  if (!station) return '';
  if (station.gain) {
    const net = station.gain.net > 0 ? `, environ ${F.dollars(station.gain.net)} de gain net sur ${F.nombre(station.gain.litres, 0)} L` : '';
    return `Meilleur choix : ${station.banniere || station.nom}${station.ville ? ` à ${station.ville}` : ''}, ${F.prix(station.prix)}${carburant === 'regulier' ? '' : ` (${NOM_CARBURANT[carburant]})`}, à ${F.km(station.distance_km)}${net}.`;
  }
  const lieu = station.lieu?.type === 'secteur' ? `dans ${station.lieu.nom}` : station.ville ? `à ${station.ville}` : '';
  const dist = Number.isFinite(station.distance_km) ? `, à ${F.km(station.distance_km)}` : '';
  const carb = carburant === 'regulier' ? '' : ` (${NOM_CARBURANT[carburant]})`;
  return `Moins cher ${lieu}${carb} : ${F.prix(station.prix)}${dist}.`.replace(/\s+:/, ' :');
}

/**
 * Conseil du jour.
 * entree : { maintenant, reglages, stations, prix, collecte, gaswizard, caa, mesures, pleins, calibrage, position, reseau, recent }
 * recent : changements de prix des derniers jours ; sans eux, la hausse déjà passée n'est pas signalée.
 * reseau : réseau routier lu par routes.mjs ; sans lui, les trajets sont estimés à vol d'oiseau.
 */
export function calculerConseil(entree) {
  const maintenant = entree.maintenant ? new Date(entree.maintenant) : new Date();
  const ici = local(maintenant);
  const r = reglagesComplets(entree.reglages);
  const seuils = { ...SEUILS_DEFAUT, ...(entree.calibrage?.seuils ?? {}) };
  const regles = entree.calibrage?.regles ?? {};
  const active = (id) => regles[id] !== 'desactivee';

  const depart = pointDepart(r, entree.position ?? null);
  const liste = candidats({ reglages: r, stations: entree.stations, prix: entree.prix, depart, rayon: seuils.rayon_recherche_km, facteurRoute: seuils.facteur_route, reseau: entree.reseau ?? null });
  const { station, autres } = choisirStation(liste, { position: entree.position ?? null, reglages: r, seuils, reseau: entree.reseau ?? null });
  const parSecteur = meilleuresParSecteur(liste, r);
  const regie = etatRegie(entree.collecte, maintenant);

  const mesure = prochaineMesure(entree.mesures, ici, r.carburant);
  const mesureProche = mesure && mesure.jours <= 3 && Math.abs(mesure.effet) >= seuils.mesure ? mesure : null;
  const pause = etatPause(entree.pleins, r, ici);
  const gw = signalGasWizard(entree.gaswizard, ici, r.carburant, seuils);
  const regionStation = station ? regionCaa(entree.stations?.[station.cle]) : regionCaa(Object.values(entree.stations ?? {})[0]);
  const caa = signalCaa(entree.caa, regionStation, ici, r.carburant, seuils);

  const depuisHier = regie.etat === 'ok' ? variationDepuisHier(liste, entree.recent, maintenant, r.carburant) : null;
  const hausse = depuisHier !== null && depuisHier >= seuils.hausse_passee ? depuisHier : null;

  let verdict = 'rien';
  let regle = 'aucune';
  let raison;
  let titre = null;
  let annonce = null;

  if (pause && !mesureProche) {
    verdict = 'pause';
    regle = 'pause';
    raison = `Tu as fait le plein ${F.quand(pause.depuis, ici.date)}. Les conseils reprennent ${F.quand(pause.reprise, ici.date) === 'demain' ? 'demain' : `le ${F.date(pause.reprise)}`}, sauf mesure exceptionnelle.`;
  } else if (mesureProche && mesureProche.effet < 0) {
    verdict = 'minimum';
    regle = 'mesure';
    raison = `${premiereMaj(F.quand(mesure.date, ici.date))} à ${F.heure(mesure.heure)}, ${mesure.resume ?? 'la taxe baisse'} d’environ ${F.cents(mesure.effet)}/L. D’ici là, mets juste le minimum.`;
  } else if (mesureProche && mesureProche.effet > 0 && mesure.jours <= 1) {
    verdict = 'plein';
    regle = 'mesure';
    raison = `${premiereMaj(F.quand(mesure.date, ici.date))} à ${F.heure(mesure.heure)}, ${mesure.resume ?? 'la taxe augmente'} d’environ ${F.cents(mesure.effet)}/L.`;
  } else if (active('gaswizard') && gw.etat === 'hausse') {
    verdict = 'plein';
    regle = 'gaswizard';
    raison = `Hausse de ${F.cents(gw.variation)} prévue demain (GasWizard). Ça vaut la peine même s’il te reste de l’essence.`;
  } else if (active('gaswizard') && gw.etat === 'baisse') {
    verdict = 'attendre';
    regle = 'gaswizard';
    raison = `Baisse de ${F.cents(gw.variation)} prévue demain (GasWizard). Fais le plein demain soir, sans attendre plus longtemps.`;
  } else if (active('caa') && caa.etat === 'cher') {
    verdict = 'attendre';
    titre = 'Attends si tu peux';
    regle = 'caa';
    raison = `Les prix affichés dépassent de ${F.cents(caa.ecart)} le prix réaliste de CAA-Québec : attends si ton réservoir le permet.`;
  } else {
    // Sur 962 jours de prix à Montréal, attendre sans signal revient à pile ou face, et une hausse de 3 ¢ ou plus
    // n'était effacée cinq jours ouvrables plus tard que 21 % du temps.
    raison = gw.etat === 'stable' ? `Prix stables prévus demain : ${SANS_RAISON}.`
      : gw.etat === 'en_attente' ? `Pas encore de prévision pour demain. Pour l’instant, ${SANS_RAISON}.`
        : gw.etat === 'erreur' ? `GasWizard est illisible. Sans autre signal, ${SANS_RAISON}.`
          : `Aucun signal net aujourd’hui : ${SANS_RAISON}.`;
    if (hausse !== null) raison = `${gw.etat === 'stable' ? 'Prix stables prévus demain. ' : ''}La hausse d’environ ${F.cents(hausse)} depuis hier est faite : attendre ne la fait généralement pas redescendre.`;
  }

  if (mesure && mesure.effet > 0 && Math.abs(mesure.effet) >= seuils.mesure && mesure.jours >= 2 && mesure.jours <= 7) {
    annonce = `${premiereMaj(mesure.resume ?? 'la taxe augmente')} d’environ ${F.cents(mesure.effet)}/L le ${F.date(mesure.date)} : fais le plein le ${F.date(plusJours(mesure.date, -1))} au soir.`;
  } else if (mesure && mesure.effet < 0 && Math.abs(mesure.effet) >= seuils.mesure && mesure.jours >= 4 && mesure.jours <= 7) {
    annonce = `${premiereMaj(mesure.resume ?? 'la taxe baisse')} d’environ ${F.cents(mesure.effet)}/L le ${F.date(mesure.date)}.`;
  }

  const statutHeure = regles.heure_soir === 'desactivee' ? null : 'mesurée';
  const heurePlein = verdict === 'plein'
    ? (statutHeure ? { texte: `Le soir, entre ${F.heure(CRENEAU_SOIR.debut)} et ${F.heure(CRENEAU_SOIR.fin)}`, statut: statutHeure } : { texte: 'Ce soir, avant minuit', statut: 'établie' })
    : null;

  const conseilMatin = statutHeure ? `Évite le matin, environ ${F.nombre(MATIN.ecart, 0)} ¢/L plus cher que le soir.` : null;
  const matin = ici.minutes >= enMinutes(MATIN.debut) && ici.minutes < enMinutes(MATIN.fin);
  const avisMatin = matin && verdict !== 'pause' ? conseilMatin : null;

  const alertes = [];
  if (regie.etat !== 'ok') alertes.push(regie.texte);
  if (gw.etat === 'erreur') alertes.push('GasWizard est illisible : le conseil repose sur les autres signaux.');
  if (!station && liste.length === 0) alertes.push(r.secteurs.predefinis.length + r.secteurs.cercles.length + r.favorites.length
    ? `Aucune station avec un prix du ${NOM_CARBURANT[r.carburant]} dans tes secteurs.`
    : 'Choisis tes secteurs ou tes stations favorites pour recevoir une station conseillée.');

  return {
    calcule: maintenant.toISOString(),
    date: ici.date,
    heure: ici.heure,
    verdict,
    titre: titre ?? VERDICTS[verdict],
    raison,
    regle,
    regle_nom: REGLES[regle].nom,
    regle_statut: REGLES[regle].statut,
    annonce,
    heure_plein: heurePlein,
    conseil_matin: conseilMatin,
    avis_matin: avisMatin,
    depart,
    station,
    phrase_station: phraseStation(station, r.carburant),
    autres,
    par_secteur: parSecteur,
    carburant: r.carburant,
    signaux: { mesure, gaswizard: gw, caa, depuis_hier: depuisHier, jour: { jour: ici.jour, nom: F.JOURS[ici.jour] } },
    sources: { regie, gaswizard: gw.etat, caa: caa.etat },
    pause,
    alertes,
  };
}

/** Ce conseil mérite-t-il une notification quand l'option « seulement s'il y a quelque chose à faire » est active ? */
export function estAction(conseil) {
  return ['plein', 'attendre', 'minimum'].includes(conseil?.verdict);
}
