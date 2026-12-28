// Les trois accueils au choix : carte verte, carte routière, courbe des prix.
import { h, remplacer, icone, toast, feuille } from '../outils.js';
import { etat, reprendreConseils, modifierReglages, definirPosition } from '../etat.js';
import { TUILES } from '../config.js';
import { candidats, routesVers, reglagesComplets, CRENEAU_SOIR, NOM_CARBURANT, SEUILS_DEFAUT } from '../../moteur/conseil.mjs';
import { pointDepart, classerParGain } from '../../moteur/gain.mjs';
import { local, enMinutes } from '../../moteur/temps.mjs';
import * as F from '../../moteur/format.mjs';
import { tendanceDuJour } from '../tendance.js';
import { courbeDuJour } from '../courbe.js';
import { ouvrirStation, ouvrirItineraire, ouvrirPlein, nomStation } from './station.js';

export const grandEcran = window.matchMedia('(min-width: 900px)');
const premiereMaj = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const FIN_SOIR = enMinutes(CRENEAU_SOIR.fin);
const DEBUT_SOIR = enMinutes(CRENEAU_SOIR.debut);

/** Couleur de la barre d'état du téléphone et de la barre d'onglets, selon l'accueil affiché. */
const COULEUR_HAUT = { verte: '#0a4a46', courbe: '#101a3a' };
const metas = [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => [m, m.content]);
export function habiller(nom) {
  document.getElementById('appli').dataset.accueil = nom ?? '';
  for (const [m, origine] of metas) m.content = COULEUR_HAUT[nom] ?? origine;
}

export function creerAccueil(nom, racine) {
  return { verte: accueilVerte, route: accueilRoute, courbe: accueilCourbe }[nom](racine);
}

/* Morceaux communs */

function choisirDepart() {
  const cercles = etat.reglages.secteurs.cercles;
  const actuel = etat.conseil?.depart?.id;
  let f = null;
  const ligne = (nom, id, ic, action) => h('button', { class: 'ligne', 'aria-pressed': String(id === actuel), onclick: action }, icone(ic), h('span', { class: 'corps titre' }, nom), id === actuel ? icone('coche') : null);
  const localiser = () => {
    if (!('geolocation' in navigator)) { toast('La localisation n’est pas disponible sur cet appareil.'); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => { definirPosition({ lat: pos.coords.latitude, lon: pos.coords.longitude, precision: Math.round(pos.coords.accuracy) }); f.fermer(); },
      (e) => toast(e.code === 1 ? 'Accès à ta position refusé. Autorise-le dans les réglages de l’appareil.' : 'Position introuvable pour l’instant.', 5000),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  };
  f = feuille({
    titre: 'Point de départ',
    sous: 'Les distances et ton gain net se calculent à partir d’ici.',
    contenu: h('div', { class: 'liste' },
      ...cercles.map((c) => ligne(c.nom, c.id, 'maison', () => {
        if (etat.position) definirPosition(null);
        if (etat.reglages.depart !== c.id) modifierReglages((r) => { r.depart = c.id; });
        f.fermer();
      })),
      ligne('Ma position actuelle', 'position', 'viser', localiser)),
  });
}

function boutonDepart(c) {
  return h('button', { class: 'pastille', onclick: choisirDepart, 'aria-label': `Point de départ : ${c.depart?.nom ?? 'aucun'}. Changer` },
    icone(c.depart?.type === 'position' ? 'viser' : 'maison'), h('span', {}, c.depart?.nom ?? 'Point de départ'), icone('chevron'));
}

const dateDuJour = () => premiereMaj(F.date(local().date));
const detailStation = (s, c) => [Number.isFinite(s.distance_km) ? `à ${F.km(s.distance_km)}` : `à ${s.ville}`, F.prix(s.prix), c.carburant !== 'regulier' ? NOM_CARBURANT[c.carburant] : null].filter(Boolean).join(', ');
const nom = (s) => nomStation(etat.public.stations[s.cle]);

/** Gain net en grand ; le prix, quand il n'y a rien à gagner ou pas de point de départ. */
function grandChiffre(s) {
  const net = s.gain?.net ?? 0;
  return h('div', { class: 'grand-chiffre' },
    h('strong', {}, net > 0 ? F.dollars(net) : F.prix(s.prix)),
    h('span', {}, net > 0 ? `net pour ${F.nombre(s.gain.litres, 0)} L` : 'le litre'));
}

function explicationGain(s) {
  const g = s.gain;
  if (!g) return 'Trace un secteur ou choisis ta position pour voir ton gain net.';
  if (s.cle === g.reference.cle) return 'C’est la station la plus proche : aller plus loin ne rapporterait pas plus de 1 $.';
  return `${F.dollars(g.brut)} à la pompe, moins ${F.dollars(g.trajet)} de trajet en plus (${F.km(g.km)} aller-retour${g.par_route ? '' : ', estimés'}), par rapport à la station la plus proche (${g.reference.nom}, ${F.prix(g.reference.prix)}).`;
}

function boutons(s) {
  return h('div', { class: 'actions' },
    h('button', { class: 'bouton b-aller', onclick: () => ouvrirItineraire(etat.public.stations[s.cle]) }, icone('naviguer'), 'Y aller'),
    h('button', { class: 'bouton b-plein', onclick: () => ouvrirPlein(s.cle) }, 'Plein fait'));
}

function carteMeilleure(c, { explication = true } = {}) {
  const s = c.station;
  if (!s) {
    return h('div', { class: 'meilleure' }, h('div', {}, c.alertes?.at(-1) ?? 'Aucune station à proposer.'),
      h('div', { class: 'actions' }, h('button', { class: 'bouton b-aller', onclick: () => { location.hash = 'stations'; } }, 'Choisir mes secteurs')));
  }
  return h('section', { class: 'meilleure', 'aria-label': 'Station conseillée' },
    h('button', { class: 'meilleure-tete', onclick: () => ouvrirStation(s.cle) },
      h('div', { class: 'qui' }, h('div', { class: 'nom' }, nom(s), s.favorite ? ' ★' : ''), h('div', { class: 'detail' }, detailStation(s, c)), h('div', { class: 'detail' }, `${s.adresse}, ${s.ville}`)),
      grandChiffre(s)),
    explication ? h('p', { class: 'explication' }, explicationGain(s)) : null,
    boutons(s));
}

function lignesSuivantes(c) {
  if (!c.autres?.length) return null;
  return h('section', { class: 'suivantes' },
    h('div', { class: 'titre-suivantes' }, h('h2', {}, c.depart ? 'Ensuite, par gain net' : 'Juste après'), c.depart ? h('button', { class: 'lien', onclick: ouvrirComparer }, 'Comparer') : null),
    ...c.autres.map((s) => h('button', { class: 'ligne', onclick: () => ouvrirStation(s.cle) },
      h('div', { class: 'corps' }, h('div', { class: 'titre' }, nom(s), s.favorite ? ' ★' : ''), h('div', { class: 'detail' }, `${s.adresse}, ${s.ville}`)),
      h('div', { class: 'fin nombre' }, h('div', { class: 'net' }, s.gain ? F.dollars(s.gain.net) : F.prix(s.prix)),
        s.gain ? h('div', { class: 'detail' }, `${F.prix(s.prix)}, ${F.km(s.distance_km)}`) : null))));
}

function classement(litres) {
  const r = reglagesComplets(etat.reglages);
  const seuils = { ...SEUILS_DEFAUT, ...(etat.prive.calibrage?.seuils ?? {}) };
  const depart = pointDepart(r, etat.position);
  if (!depart) return null;
  const liste = candidats({ reglages: r, stations: etat.public.stations, prix: etat.public.prix, depart, rayon: seuils.rayon_recherche_km, facteurRoute: seuils.facteur_route, reseau: etat.reseau });
  return { depart, ...classerParGain(liste, depart, { litres, consommation: r.consommation, facteurRoute: seuils.facteur_route, routes: routesVers(liste, depart, etat.reseau) }) };
}

function ouvrirComparer() {
  const plein = etat.reglages.reservoir_litres;
  const choix = [...new Set([20, 30, 40, plein])].sort((a, b) => a - b);
  let litres = plein;
  let f = null;
  const contenu = () => {
    const { reference, liste } = classement(litres);
    const max = Math.max(liste[0].gain.net, 0.01);
    return [
      h('div', { class: 'etiquette-litres' }, 'Combien de litres dois-tu mettre ?'),
      h('div', { class: 'choix-litres' }, ...choix.map((l) => h('button', { type: 'button', 'aria-pressed': String(l === litres), onclick: () => { litres = l; f.maj(contenu()); } }, `${F.nombre(l, 0)} L`))),
      h('p', { class: 'petit discret' }, `Gain net par rapport à la station la plus proche (${nomStation(reference.st)}, ${F.prix(reference.prix)}, à ${F.km(reference.distance_km)}). ${reference.par_route ? 'Le trajet suit les vraies rues par le chemin le plus rapide, aller-retour, sans les ponts à péage ni la circulation du moment.' : 'Le trajet est estimé à partir de la distance à vol d’oiseau.'}`),
      ...liste.slice(0, 8).map((s) => h('button', { class: 'comparee', onclick: () => ouvrirStation(s.cle) },
        h('span', { class: 'rang' }, h('b', {}, nomStation(s.st)), h('b', { class: 'nombre' }, F.dollars(s.gain.net))),
        h('span', { class: 'barre' }, h('span', { style: { width: `${Math.max(2, Math.round((s.gain.net / max) * 100))}%` } })),
        h('span', { class: 'rang petit discret' }, h('span', {}, `${F.prix(s.prix)}, à ${F.km(s.distance_km)}, ${s.st.v}`), h('span', {}, `trajet ${F.dollars(s.gain.trajet)}`)))),
    ];
  };
  f = feuille({ titre: 'Comparer', sous: 'Les meilleures stations, trajet déduit', contenu });
}

const phraseMatin = (t) => {
  const e = t?.matin ? Math.round(t.maintenant * 10) / 10 - Math.round(t.matin * 10) / 10 : 0;
  return Math.abs(e) >= 0.5 ? `Autour de ton point de départ, l’essence coûte en moyenne ${F.cents(e)} de ${e < 0 ? 'moins' : 'plus'} que ce matin.` : null;
};

const annonces = (c) => [
  c.annonce ? h('div', { class: 'annonce' }, icone('calendrier'), c.annonce) : null,
  c.verdict === 'pause' ? h('button', { class: 'pastille', onclick: () => { reprendreConseils(); toast('Les conseils reprennent dès maintenant.'); } }, 'Reprendre les conseils maintenant') : null,
];

function blocCourbe(t) {
  if (!t) return h('p', { class: 'note' }, 'La courbe de la journée arrive dès qu’il y a assez de relevés autour de toi.');
  return h('div', { class: 'bloc-courbe' },
    h('div', { class: 'reperes' },
      t.matin ? h('span', {}, h('b', {}, F.prix(t.matin)), ' ce matin') : h('span'),
      h('span', {}, h('b', { class: 'actuel' }, F.prix(t.maintenant)), ' maintenant')),
    courbeDuJour(t, grandEcran.matches ? { largeur: 620, hauteur: 260 } : { largeur: 350, hauteur: 165 }),
    h('p', { class: 'note' }, `Prix moyen ${t.rayon ? `à ${t.rayon} km ou moins` : 'de tes secteurs'}. Bande : creux du soir, à confirmer.${t.suite.length ? ' Pointillé : tendance des 2 derniers jours.' : ''}`));
}

const tendance = () => tendanceDuJour(etat.public, etat.reglages, etat.position);

/* A. Carte verte */
function accueilVerte(racine) {
  return {
    rendre(c, { avis, bas }) {
      const t = tendance();
      const minutes = local().minutes;
      const titre = c.verdict === 'plein' && minutes < FIN_SOIR ? `${c.titre}, avant ${F.heure(CRENEAU_SOIR.fin)}` : c.titre;
      const sous = ['jour', 'aucune'].includes(c.regle) ? phraseMatin(t) ?? c.raison : c.raison;
      remplacer(racine,
        h('div', { class: 'panneau-principal' }, h('div', { class: 'dedans' },
          h('div', { class: 'haut-accueil' }, h('span', {}, dateDuJour()), boutonDepart(c)),
          h('h1', {}, titre), h('p', { class: 'sous-titre' }, sous), ...annonces(c),
          carteMeilleure(c))),
        h('div', { class: 'panneau-suite' }, ...avis,
          grandEcran.matches ? blocCourbe(t) : null, lignesSuivantes(c), ...bas));
    },
  };
}

/* C. Courbe des prix */
function momentDuJour(c) {
  const minutes = local().minutes;
  if (c.verdict !== 'plein') return { titre: c.titre, sous: c.raison };
  if (minutes < DEBUT_SOIR) return { titre: c.titre, sous: `${c.raison} Le creux habituel va de ${F.heure(CRENEAU_SOIR.debut)} à ${F.heure(CRENEAU_SOIR.fin)}.` };
  if (minutes < FIN_SOIR) {
    const reste = FIN_SOIR - minutes;
    const duree = reste >= 60 ? `${Math.floor(reste / 60)} h${reste % 60 ? ` ${String(reste % 60).padStart(2, '0')}` : ''}` : `${reste} min`;
    return { titre: 'C’est le bon moment', sous: `${c.regle === 'jour' ? '' : `${c.raison} `}Il reste environ ${duree} avant la remontée habituelle des prix.` };
  }
  return { titre: c.titre, sous: `${c.raison} Les prix remontent souvent après ${F.heure(CRENEAU_SOIR.fin)}.` };
}

function accueilCourbe(racine) {
  return {
    rendre(c, { avis, bas }) {
      const m = momentDuJour(c);
      const large = grandEcran.matches;
      remplacer(racine,
        h('div', { class: 'panneau-principal' },
          h('div', { class: 'haut-accueil' }, h('span', {}, `${large ? dateDuJour() : F.date(local().date, { jour: false })}, ${F.heure(local().heure)}`), boutonDepart(c)),
          h('h1', {}, m.titre), h('p', { class: 'sous-titre' }, m.sous), ...annonces(c),
          blocCourbe(tendance())),
        h('div', { class: 'panneau-suite' }, ...avis,
          carteMeilleure(c, { explication: large }),
          large ? lignesSuivantes(c) : c.depart && c.autres?.length ? h('button', { class: 'vers-comparer', onclick: ouvrirComparer }, 'Comparer les autres stations', icone('droite')) : lignesSuivantes(c),
          ...bas));
    },
  };
}

/* B. Carte routière */
const MAX_PASTILLES = 10;
function accueilRoute(racine) {
  const fond = h('div', { class: 'route-carte', role: 'application', 'aria-label': 'Carte des meilleures stations' });
  const haut = h('div', { class: 'route-haut' });
  const volet = h('div', { class: 'route-volet' });
  racine.append(fond, haut, volet);
  let carte = null;
  let couche = null;
  let cadre = null; // point de départ et stations déjà cadrés : on ne bouge pas la carte sous le doigt

  function dessiner(c) {
    if (!racine.isConnected || racine.hidden || !fond.clientHeight) return;
    if (!carte) {
      carte = L.map(fond, { zoomControl: false, minZoom: 8, maxZoom: 18, zoomSnap: 0.25 }).setView([45.5, -73.6], 11);
      L.tileLayer(TUILES.url, { maxZoom: 19, attribution: TUILES.attribution }).addTo(carte);
      carte.attributionControl.setPrefix('').setPosition('topleft');
      couche = L.layerGroup().addTo(carte);
      carte.on('zoomend', () => { if (couche.getLayers().length) dessiner(etat.conseil); });
    }
    carte.invalidateSize();
    couche.clearLayers();
    const rang = classement(etat.reglages.reservoir_litres);
    const liste = rang
      ? rang.liste.slice(0, MAX_PASTILLES).map((s) => ({ cle: s.cle, st: s.st, texte: F.dollars(s.gain.net) }))
      : [c.station, ...c.autres].filter(Boolean).map((s) => ({ cle: s.cle, st: etat.public.stations[s.cle], texte: F.prix(s.prix) }));
    if (c.station && rang && !liste.some((x) => x.cle === c.station.cle)) liste.push({ cle: c.station.cle, st: etat.public.stations[c.station.cle], texte: F.prix(c.station.prix) });
    cadrer(c, liste);
    const poses = [];
    liste.sort((a, b) => Number(b.cle === c.station?.cle) - Number(a.cle === c.station?.cle));
    for (const x of liste) {
      const vedette = x.cle === c.station?.cle;
      // Deux pastilles ne se superposent pas : la moins avantageuse devient un point, à toucher ou à agrandir.
      const p = carte.latLngToContainerPoint([x.st.la, x.st.lo]);
      const cache = poses.some((q) => Math.abs(p.x - q.x) < (q.vedette ? 78 : 66) && p.y - q.y < (q.vedette ? 34 : 32) && q.y - p.y < (q.vedette ? 44 : 32));
      if (!cache) poses.push({ x: p.x, y: p.y, vedette });
      const el = cache ? h('div', { class: 'point-gain' }) : h('div', { class: `pastille-gain${vedette ? ' vedette' : ''}` }, vedette && rang && c.station.gain?.net === 0 ? F.prix(c.station.prix) : x.texte);
      L.marker([x.st.la, x.st.lo], { icon: L.divIcon({ className: 'sans-fond', html: el, iconSize: [0, 0] }), title: nomStation(x.st), alt: `${nomStation(x.st)}, ${x.texte}`, riseOnHover: true, zIndexOffset: vedette ? 1000 : 0 })
        .on('click', () => ouvrirStation(x.cle)).addTo(couche);
    }
    if (c.depart) {
      L.marker([c.depart.lat, c.depart.lon], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'sans-fond', html: '<div class="point-moi" style="transform:translate(-50%,-50%)"></div>', iconSize: [0, 0] }) }).addTo(couche);
    }
  }

  function cadrer(c, liste) {
    const signature = JSON.stringify([c.depart?.id, c.depart?.lat, c.station?.cle, grandEcran.matches]);
    if (signature !== cadre && liste.length) {
      cadre = signature;
      const pts = liste.map((x) => [x.st.la, x.st.lo]);
      if (c.depart) pts.push([c.depart.lat, c.depart.lon]);
      if (c.station) pts.push([c.station.lat, c.station.lon]);
      carte.fitBounds(pts, { paddingTopLeft: [44, 120], paddingBottomRight: [44, 44], maxZoom: 14, animate: false });
    }
  }

  return {
    rendre(c, { avis, bas }) {
      const minutes = local().minutes;
      const moment = c.verdict !== 'plein' ? `Conseil calculé à ${F.heure(c.heure)}`
        : minutes < DEBUT_SOIR ? `Bon moment de ${F.heure(CRENEAU_SOIR.debut)} à ${F.heure(CRENEAU_SOIR.fin)}`
          : minutes < FIN_SOIR ? `Bon moment jusqu’à ${F.heure(CRENEAU_SOIR.fin)}` : 'Les prix remontent souvent à cette heure';
      remplacer(haut, boutonDepart(c), c.depart ? h('button', { class: 'pastille', onclick: ouvrirComparer, 'aria-label': 'Comparer selon les litres' }, `${F.nombre(etat.reglages.reservoir_litres, 0)} L`) : null);
      const y = volet.scrollTop;
      remplacer(volet, ...avis,
        h('div', { class: 'moment' }, icone('horloge'), moment),
        h('h1', {}, c.titre), h('p', { class: 'sous-titre' }, c.raison), ...annonces(c),
        carteMeilleure(c),
        c.depart ? h('p', { class: 'note' }, 'Chaque pastille montre ton gain net, pas le prix affiché.') : null,
        lignesSuivantes(c), ...bas);
      volet.scrollTop = y;
      dessiner(c);
    },
    montrer() { requestAnimationFrame(() => dessiner(etat.conseil)); },
  };
}
