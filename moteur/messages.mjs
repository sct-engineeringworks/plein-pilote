// Textes des notifications, communs à l'appli (aperçu) et au programme d'alertes.
import * as F from './format.mjs';
import { plusJours } from './temps.mjs';

const premiereMaj = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function notifConseil(c) {
  const corps = [c.raison, c.phrase_station].filter(Boolean).join(' ');
  return { type: 'conseil', titre: c.titre, corps, tag: `conseil-${c.date}` };
}

export function notifMiseAJour(c, avant) {
  const memeVerdict = avant?.verdict === c.verdict;
  const v = c.signaux?.gaswizard?.variation;
  let corps;
  if (memeVerdict && Number.isFinite(v) && c.regle === 'gaswizard') {
    corps = `La ${v > 0 ? 'hausse' : 'baisse'} prévue passe à ${F.cents(v)}. ${c.verdict === 'plein' ? 'Fais le plein ce soir.' : 'Attends demain soir, puis fais le plein.'}`;
  } else {
    corps = `${c.titre}. ${c.raison}`;
  }
  return { type: 'mise_a_jour', titre: 'Mise à jour', corps: [corps, c.phrase_station].filter(Boolean).join(' '), tag: `conseil-${c.date}` };
}

export function notifRappelSoir(c) {
  const s = c.station;
  const lieu = s?.lieu?.type === 'secteur' ? `dans ${s.lieu.nom}` : s?.ville ? `à ${s.ville}` : '';
  const corps = s?.gain ? c.phrase_station : s
    ? `La moins chère de tes secteurs est maintenant à ${F.prix(s.prix)}, ${lieu}${Number.isFinite(s.distance_km) ? ` (${F.km(s.distance_km)})` : ''}.`
    : 'Fais le plein avant minuit.';
  return { type: 'rappel_soir', titre: 'C’est le moment', corps, tag: `rappel-${c.date}` };
}

export function notifBaisse({ station, avant, apres }) {
  const nom = station.b ? `${station.b}, ${station.a}` : `${station.n}, ${station.a}`;
  return {
    type: 'baisse_soiree',
    titre: 'Baisse à ta station',
    corps: `${nom} vient de passer à ${F.prix(apres)} (${F.ecart(apres - avant)}).`,
    tag: 'baisse-soiree',
  };
}

export function notifMesure(m, aujourdhui, { veille = false } = {}) {
  const quand = `${premiereMaj(F.quand(m.date, aujourdhui))} à ${F.heure(m.heure ?? '00:01')}`;
  const effet = Number.isFinite(m.effet) ? ` d’environ ${F.cents(m.effet)}/L` : '';
  const conseil = m.effet < 0 ? ' D’ici là, mets juste le minimum.' : m.effet > 0 ? ` Fais le plein ${veille ? 'ce soir' : `le ${F.date(plusJours(m.date, -1))} au soir`}.` : '';
  return {
    type: veille ? 'mesure_veille' : 'mesure',
    titre: veille ? 'Mesure exceptionnelle demain' : 'Mesure exceptionnelle',
    corps: `${quand}, ${m.resume ?? m.titre}${effet}.${conseil}`,
    tag: `mesure-${m.id}`,
  };
}

const NOMS_SOURCES = { regie: 'Les prix de la Régie', gaswizard: 'GasWizard', caa: 'CAA-Québec' };
export function notifProbleme(source) {
  const corps = {
    regie: 'Les prix des stations ne sont plus relevés depuis plus de 3 heures : le conseil utilise les derniers prix connus.',
    gaswizard: 'GasWizard est illisible aujourd’hui : le conseil repose sur la CAA et les prix des stations.',
    caa: 'CAA-Québec est illisible aujourd’hui : le conseil repose sur GasWizard et les prix des stations.',
  }[source] ?? `${NOMS_SOURCES[source] ?? source} ne répond plus.`;
  return { type: 'probleme', titre: 'Problème de données', corps, tag: `probleme-${source}` };
}

export function notifEssai(nomAppareil) {
  return { type: 'essai', titre: 'Plein Pilote', corps: `Les notifications fonctionnent sur ${nomAppareil || 'cet appareil'}.`, tag: 'essai' };
}

export function notifJeton(expiration, jours) {
  const quand = jours < 0 ? 'a expiré' : jours === 0 ? 'expire aujourd’hui' : jours === 1 ? 'expire demain' : `expire le ${F.date(expiration)}`;
  return {
    type: 'jeton',
    titre: 'Jeton GitHub à renouveler',
    corps: `Le jeton qui relie l’appli à ton dépôt privé ${quand}. Crée-en un nouveau dans Réglages : les alertes continuent en attendant.`,
    tag: 'jeton',
  };
}
