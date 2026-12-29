// Écran d'accueil : le conseil du jour, présenté selon l'accueil choisi dans Réglages.
import { h, remplacer, icone } from '../outils.js';
import { etat, ecouter, prochaineNotification, appareil } from '../etat.js';
import { local } from '../../moteur/temps.mjs';
import * as F from '../../moteur/format.mjs';
import { CRENEAU_SOIR } from '../../moteur/conseil.mjs';
import { creerAccueil, habiller, grandEcran } from './accueils.js';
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

const POINT_GW = { hausse: 'attention', baisse: 'ok', stable: 'neutre', en_attente: 'neutre', absent: 'neutre', ancien: 'neutre', erreur: 'erreur' };
const POINT_CAA = { cher: 'attention', bas: 'attention', normal: 'ok', info: 'neutre', absent: 'neutre', ancien: 'neutre', erreur: 'erreur' };

function pourquoi(c) {
  const m = c.signaux.mesure;
  const signal = (nom, point, texte) => h('div', { class: 'signal' }, h('span', { class: `point ${point}` }), h('div', {}, h('div', { class: 'nom-signal' }, nom), h('div', { class: 'texte-signal' }, texte)));
  const ici = local();
  return [
    h('div', { class: 'signaux' },
      signal('Règle appliquée', c.regle_statut === 'établie' ? 'ok' : 'attention', `${c.regle_nom}${c.regle_statut === 'à vérifier' ? ' (à vérifier avec tes relevés)' : ''}.`),
      signal('Mesure fiscale', m && m.jours <= 3 ? 'attention' : 'neutre', m
        ? `${premiereMaj(F.quand(m.date, ici.date))} (${F.date(m.date, { jour: false })}) : ${m.titre}, ${F.ecart(m.effet)}/L.`
        : etat.prive.connecte ? 'Aucune mesure annoncée.' : 'Relie le dépôt privé pour suivre les mesures.'),
      signal('Prévision GasWizard', POINT_GW[c.signaux.gaswizard.etat] ?? 'neutre', etat.prive.connecte || c.signaux.gaswizard.etat !== 'absent' ? c.signaux.gaswizard.texte : 'Relie le dépôt privé pour lire la prévision.'),
      signal('Prix réaliste CAA-Québec', POINT_CAA[c.signaux.caa.etat] ?? 'neutre', etat.prive.connecte || c.signaux.caa.etat !== 'absent' ? c.signaux.caa.texte : 'Relie le dépôt privé pour lire la CAA.'),
      signal('Jour de la semaine', c.signaux.jour.jour === 4 ? 'attention' : 'neutre', `${premiereMaj(c.signaux.jour.nom)}${c.signaux.jour.jour === 4 ? ' : soir à surveiller.' : '.'}`),
      c.conseil_matin ? signal('Heure du plein (mesurée)', 'ok', `Creux habituel de ${F.heure(CRENEAU_SOIR.debut)} à ${F.heure(CRENEAU_SOIR.fin)}. ${c.conseil_matin}`) : null,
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

/** Avertissements communs aux trois accueils : dépôt privé, données. */
function avis(c) {
  return [
    etat.prive.erreur ? h('div', { class: 'encadre attention' }, icone('alerte'), etat.prive.erreur) : null,
    c.avis_matin ? h('div', { class: 'encadre info' }, icone('horloge'), c.avis_matin) : null,
    ...(c.alertes ?? []).filter((a) => !/Choisis tes secteurs|Aucune station/.test(a)).map((a) => h('div', { class: 'encadre attention' }, icone('alerte'), a)),
  ].filter(Boolean);
}

let pourquoiOuvert = false;
function basDePage(c) {
  const details = h('details', { class: 'pourquoi', open: pourquoiOuvert, ontoggle: (e) => { pourquoiOuvert = e.target.open; } },
    h('summary', {}, 'Pourquoi ce conseil', icone('chevron')),
    pourquoi(c));
  return [etapesDemarrage(), details, ligneNotification(), h('p', { class: 'pied' }, 'Prix : Régie de l’énergie du Québec. Prévisions : GasWizard. Prix réaliste : CAA-Québec. Rues : © OpenStreetMap.')];
}

export function creerVueConseil(racine) {
  let accueil = null;
  let nom = null;
  let visible = false;
  const attente = h('div', { class: 'contenu' });
  const rendre = () => {
    if (!etat.public) {
      nom = null;
      racine.className = 'vue';
      remplacer(attente,
        h('header', { class: 'entete' }, h('div', {}, h('h1', {}, 'Aujourd’hui'))),
        etat.erreurPublic
          ? h('div', { class: 'encadre erreur' }, icone('alerte'), h('div', {}, h('strong', {}, 'Prix indisponibles. '), etat.erreurPublic, h('br'), h('button', { class: 'lien', onclick: () => location.reload() }, 'Réessayer')))
          : h('div', { class: 'chargement' }, h('span', { class: 'roue' }), 'Lecture des prix…'));
      racine.replaceChildren(attente);
      return;
    }
    if (nom !== etat.reglages.accueil) {
      nom = etat.reglages.accueil;
      racine.className = `vue accueil accueil-${nom}`;
      racine.replaceChildren();
      racine.scrollTop = 0;
      accueil = creerAccueil(nom, racine);
      if (visible) habiller(nom);
    }
    accueil.rendre(etat.conseil, { avis: avis(etat.conseil), bas: basDePage(etat.conseil) });
  };
  ecouter(rendre);
  grandEcran.addEventListener('change', rendre);
  rendre();
  return {
    montrer() { visible = true; rendre(); habiller(nom); accueil?.montrer?.(); },
    cacher() { visible = false; habiller(null); },
  };
}
