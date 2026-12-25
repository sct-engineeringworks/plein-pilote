// Écran d'accueil : le conseil du jour.
import { h, remplacer, icone, toast } from '../outils.js';
import { etat, ecouter, reprendreConseils, prochaineNotification, appareil } from '../etat.js';
import { NOM_CARBURANT } from '../../moteur/conseil.mjs';
import { local } from '../../moteur/temps.mjs';
import * as F from '../../moteur/format.mjs';
import { ouvrirStation, ouvrirItineraire, ouvrirPlein, nomStation } from './station.js';
import { permission } from '../notifications.js';

const premiereMaj = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const allerA = (vue) => { location.hash = vue; };

function etapesDemarrage() {
  const r = etat.reglages;
  const aDesStations = r.secteurs.predefinis.length + r.secteurs.cercles.length + r.favorites.length > 0;
  const abonne = etat.prive.abonnements.some((a) => a.id === appareil().id) && permission() === 'granted';
  const etapes = [
    { fait: aDesStations, texte: 'Choisis tes secteurs ou tes stations favorites', bouton: 'Choisir', vue: 'stations' },
    { fait: etat.prive.connecte, texte: 'Relie l’appli à ton dépôt privé (jeton GitHub)', bouton: 'Relier', vue: 'reglages' },
    { fait: abonne, texte: 'Active les notifications sur cet appareil', bouton: 'Activer', vue: 'reglages' },
  ];
  if (etapes.every((e) => e.fait)) return null;
  return h('div', { class: 'bloc' },
    h('div', { style: { fontWeight: 750, fontSize: '17px' } }, 'Pour bien démarrer'),
    h('ol', { class: 'etapes' }, ...etapes.map((e) => h('li', { class: e.fait ? 'fait' : '' },
      h('div', { style: { flex: 1, paddingTop: '2px' } }, e.texte),
      e.fait ? null : h('button', { class: 'bouton petit secondaire', onclick: () => allerA(e.vue) }, e.bouton)))));
}

function carteVerdict(c) {
  const quand = c.verdict === 'pause' ? 'Conseils en pause' : `Calculé à ${F.heure(c.heure)}`;
  return h('section', { class: `verdict ton-${c.verdict}`, 'aria-live': 'polite' },
    h('div', { class: 'quand' }, icone('horloge'), quand, c.regle_statut === 'à vérifier' ? h('span', { class: 'puce verifier', style: { marginLeft: '4px' } }, 'règle à vérifier') : null),
    h('h2', {}, c.titre),
    h('p', { class: 'raison' }, c.raison),
    c.heure_plein ? h('div', { class: 'heure' }, icone('horloge'), c.heure_plein.texte, c.heure_plein.statut === 'à vérifier' ? h('span', { class: 'tres-discret' }, '· à vérifier') : null) : null,
    c.annonce ? h('div', { class: 'annonce' }, icone('calendrier'), c.annonce) : null,
    c.verdict === 'pause' ? h('button', { class: 'lien', style: { marginTop: '10px' }, onclick: () => { reprendreConseils(); toast('Les conseils reprennent dès maintenant.'); } }, 'Reprendre les conseils maintenant') : null);
}

function carteStation(c) {
  const s = c.station;
  if (!s) {
    return h('div', { class: 'bloc vide' }, icone('carte'), h('div', {}, c.alertes?.at(-1) ?? 'Aucune station à proposer.'),
      h('button', { class: 'bouton secondaire', style: { marginTop: '12px' }, onclick: () => allerA('stations') }, 'Choisir mes secteurs'));
  }
  const st = etat.public.stations[s.cle];
  const lieu = s.lieu?.type === 'secteur' ? `dans ${s.lieu.nom}` : `à ${s.ville}`;
  const [entier, dec] = F.nombre(s.prix).split(',');
  const distance = Number.isFinite(s.distance_km) ? `${F.km(s.distance_km)}${s.origine === 'position' ? ' de toi' : s.origine ? ` du centre de ${s.origine}` : ''}` : null;
  const depuis = s.depuis ? `prix depuis ${F.depuis(s.depuis).replace('il y a ', '')}` : null;
  return h('section', { class: 'bloc station-vedette' },
    h('button', { class: 'lien', style: { padding: 0, width: '100%', textAlign: 'left', color: 'inherit', fontWeight: 'inherit' }, onclick: () => ouvrirStation(s.cle) },
      h('div', { class: 'surtitre' }, `Moins cher ${lieu}`),
      h('div', { class: 'entete-station' },
        h('div', { style: { minWidth: 0 } },
          h('div', { class: 'nom' }, nomStation(st), s.favorite ? h('span', { class: 'etoile', title: 'Favorite' }, ' ★') : null),
          h('div', { class: 'adresse' }, `${s.adresse}, ${s.ville}`)),
        h('div', { class: 'prix-grand', 'aria-label': `${F.prix(s.prix)} le litre` }, `${entier},${dec}`, h('small', {}, '¢')))),
    h('div', { class: 'meta' },
      distance ? h('span', {}, icone('naviguer'), distance) : null,
      depuis ? h('span', {}, icone('horloge'), depuis) : null,
      c.carburant !== 'regulier' ? h('span', {}, icone('goutte'), NOM_CARBURANT[c.carburant]) : null,
      s.artm ? null : h('span', {}, icone('info'), 'hors ARTM')),
    s.detour ? h('div', { class: 'encadre info', style: { marginTop: '12px', marginBottom: 0 } }, icone('info'),
      `Détour rentable : environ ${F.dollars(s.detour.gain_net)} de moins sur ${s.detour.litres} L, essence du détour déduite.`) : null,
    h('div', { class: 'actions' },
      h('button', { class: 'bouton', style: { flex: '0 0 auto', padding: '0 16px' }, onclick: () => ouvrirItineraire(st) }, icone('naviguer'), 'Y aller'),
      h('button', { class: 'bouton secondaire', style: { padding: '0 12px', whiteSpace: 'nowrap' }, onclick: () => ouvrirPlein(s.cle) }, icone('goutte'), 'J’ai fait le plein')));
}

function autresStations(c) {
  if (!c.autres?.length) return null;
  return [
    h('h2', { class: 'section' }, 'Juste après'),
    h('div', { class: 'liste' }, ...c.autres.map((s) => {
      const st = etat.public.stations[s.cle];
      const ecart = s.prix - c.station.prix;
      return h('button', { class: 'ligne', onclick: () => ouvrirStation(s.cle) },
        h('div', { class: 'corps' },
          h('div', { class: 'titre' }, nomStation(st), s.favorite ? h('span', { class: 'etoile' }, ' ★') : null),
          h('div', { class: 'detail' }, `${s.adresse}, ${s.ville}${Number.isFinite(s.distance_km) ? ` · ${F.km(s.distance_km)}` : ''}`)),
        h('div', { class: 'fin' }, h('div', { class: 'nombre', style: { fontWeight: 700 } }, F.prix(s.prix)), h('div', { class: 'tres-discret nombre' }, ecart > 0 ? `+${F.nombre(ecart)} ¢` : 'même prix')));
    })),
  ];
}

const POINT_GW = { hausse: 'attention', baisse: 'ok', stable: 'neutre', en_attente: 'neutre', absent: 'neutre', ancien: 'neutre', erreur: 'erreur' };
const POINT_CAA = { cher: 'attention', bas: 'attention', normal: 'ok', info: 'neutre', absent: 'neutre', ancien: 'neutre', erreur: 'erreur' };

function pourquoi(c) {
  const m = c.signaux.mesure;
  const signal = (nom, point, texte) => h('div', { class: 'signal' }, h('span', { class: `point ${point}` }), h('div', {}, h('div', { class: 'nom-signal' }, nom), h('div', { class: 'texte-signal' }, texte)));
  const ici = local();
  return [
    h('h2', { class: 'section' }, 'Pourquoi ce conseil'),
    h('div', { class: 'liste' },
      signal('Règle appliquée', c.regle_statut === 'établie' ? 'ok' : 'attention', `${c.regle_nom}${c.regle_statut === 'à vérifier' ? ' (à vérifier avec tes relevés)' : ''}.`),
      signal('Mesure fiscale', m && m.jours <= 3 ? 'attention' : 'neutre', m
        ? `${premiereMaj(F.quand(m.date, ici.date))} (${F.date(m.date, { jour: false })}) : ${m.titre}, ${F.ecart(m.effet)}/L.`
        : etat.prive.connecte ? 'Aucune mesure annoncée.' : 'Relie le dépôt privé pour suivre les mesures.'),
      signal('Prévision GasWizard', POINT_GW[c.signaux.gaswizard.etat] ?? 'neutre', etat.prive.connecte || c.signaux.gaswizard.etat !== 'absent' ? c.signaux.gaswizard.texte : 'Relie le dépôt privé pour lire la prévision.'),
      signal('Prix réaliste CAA-Québec', POINT_CAA[c.signaux.caa.etat] ?? 'neutre', etat.prive.connecte || c.signaux.caa.etat !== 'absent' ? c.signaux.caa.texte : 'Relie le dépôt privé pour lire la CAA.'),
      signal('Jour de la semaine', [0, 4].includes(c.signaux.jour.jour) ? 'attention' : 'neutre', `${premiereMaj(c.signaux.jour.nom)}${[0, 4].includes(c.signaux.jour.jour) ? ' : soir à surveiller.' : '.'}`),
      signal('Prix des stations', c.sources.regie.etat === 'ok' ? 'ok' : 'erreur', c.sources.regie.texte)),
  ];
}

function ligneNotification() {
  const abonne = etat.prive.abonnements.some((a) => a.id === appareil().id && a.actif !== false) && permission() === 'granted';
  if (!abonne) return null;
  const p = prochaineNotification();
  const ici = local();
  return h('p', { class: 'tres-discret', style: { textAlign: 'center', marginTop: '16px' } }, icone('cloche'),
    p ? ` Prochain conseil ${F.quand(p.date, ici.date)} à ${F.heure(p.heure)}${etat.reglages.seulement_si_action ? ', s’il y a quelque chose à faire' : ''}.` : ' Aucun jour actif pour le conseil.');
}

export function creerVueConseil(racine) {
  const contenu = h('div', { class: 'contenu' });
  racine.append(contenu);
  const rendre = () => {
    const c = etat.conseil;
    const ici = local();
    const entete = h('header', { class: 'entete' },
      h('div', {}, h('h1', {}, 'Aujourd’hui'), h('div', { class: 'sous' }, `${premiereMaj(F.date(ici.date))} · ${NOM_CARBURANT[etat.reglages.carburant]}`)),
      etat.synchro === 'en_cours' ? h('span', { class: 'roue', title: 'Enregistrement…' }) : null);
    if (!etat.public) {
      remplacer(contenu, entete, etat.erreurPublic
        ? h('div', { class: 'encadre erreur' }, icone('alerte'), h('div', {}, h('strong', {}, 'Prix indisponibles. '), etat.erreurPublic, h('br'), h('button', { class: 'lien', onclick: () => location.reload() }, 'Réessayer')))
        : h('div', { class: 'chargement' }, h('span', { class: 'roue' }), 'Lecture des prix…'));
      return;
    }
    remplacer(contenu,
      entete,
      etapesDemarrage(),
      etat.prive.erreur ? h('div', { class: 'encadre attention' }, icone('alerte'), etat.prive.erreur) : null,
      carteVerdict(c),
      ...(c.alertes ?? []).filter((a) => !/Choisis tes secteurs|Aucune station/.test(a)).map((a) => h('div', { class: 'encadre attention' }, icone('alerte'), a)),
      carteStation(c),
      autresStations(c),
      pourquoi(c),
      ligneNotification(),
      h('p', { class: 'pied' }, 'Prix : Régie de l’énergie du Québec. Prévisions : GasWizard. Prix réaliste : CAA-Québec.'));
  };
  ecouter(rendre);
  rendre();
  return { montrer: rendre };
}
