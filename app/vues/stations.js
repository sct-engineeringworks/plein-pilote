// Mes stations et secteurs : favorites, secteurs prédéfinis et tracés.
import { h, remplacer, icone, feuille, toast, interrupteur } from '../outils.js';
import { etat, ecouter, modifierReglages } from '../etat.js';
import { INDICE, prixStation, NOM_CARBURANT } from '../../moteur/conseil.mjs';
import { SECTEURS, stationsDuSecteur } from '../../moteur/secteurs.mjs';
import { local } from '../../moteur/temps.mjs';
import * as F from '../../moteur/format.mjs';
import { variationDuJour } from '../donnees.js';
import { ouvrirStation, nomStation } from './station.js';
import { actionsCarte } from './carte.js';

const GROUPES = [
  ['Île de Montréal', ['mtl-centre', 'mtl-est', 'mtl-ouest', 'ouest-ile']],
  ['Couronne nord', ['laval', 'rive-nord-est', 'rive-nord-ouest', 'saint-jerome']],
  ['Couronne sud et ouest', ['rive-sud', 'rive-sud-ouest', 'rive-sud-est', 'vaudreuil']],
  ['Hors ARTM (3 ¢/L de taxe en moins)', ['hors-artm-nord', 'hors-artm-est', 'hors-artm-sud', 'hors-artm-ouest']],
];

function puceVariation(v) {
  if (v === null || v === undefined) return null;
  if (v === 0) return h('span', { class: 'puce' }, 'stable');
  return h('span', { class: `puce ${v < 0 ? 'baisse' : 'hausse'}` }, F.ecart(v));
}

function ouvrirChoixSecteurs() {
  const f = feuille({
    titre: 'Secteurs prédéfinis',
    sous: 'Coche ceux où tu fais le plein. Le conseil cherche la station la moins chère dans tous tes secteurs.',
    contenu: () => contenu(),
  });
  function contenu() {
    const choisis = new Set(etat.reglages.secteurs.predefinis);
    return GROUPES.map(([nom, ids]) => [
      h('h2', { class: 'section', style: { marginTop: '14px' } }, nom),
      h('div', { class: 'liste' }, ...ids.map((id) => {
        const s = SECTEURS.find((x) => x.id === id);
        const n = etat.public ? stationsDuSecteur(s, etat.public.stations).length : null;
        return h('div', { class: 'champ' },
          h('div', { class: 'etiquette' }, s.nom, h('span', { class: 'aide' }, `${s.detail}${n !== null ? ` · ${n} stations` : ''}`)),
          interrupteur(choisis.has(id), (oui) => {
            modifierReglages((r) => { r.secteurs.predefinis = oui ? [...r.secteurs.predefinis, id] : r.secteurs.predefinis.filter((x) => x !== id); });
          }, s.nom));
      })),
    ]);
  }
  return f;
}

function renommerSecteur(cercle) {
  const champ = h('input', { class: 'saisie', value: cercle.nom, maxlength: 30, 'aria-label': 'Nom du secteur' });
  const rayon = h('input', { class: 'curseur', type: 'range', min: 1, max: 15, step: 0.5, value: cercle.rayon_km, 'aria-label': 'Rayon' });
  const lib = h('div', { class: 'petit discret' }, `Rayon : ${F.km(cercle.rayon_km)}`);
  rayon.addEventListener('input', () => { lib.textContent = `Rayon : ${F.km(Number(rayon.value))}`; });
  const f = feuille({
    titre: 'Modifier le secteur',
    contenu: h('div', { style: { display: 'grid', gap: '10px' } }, champ, lib, rayon,
      h('div', { class: 'actions' },
        h('button', { class: 'bouton danger', onclick: () => {
          modifierReglages((r) => { r.secteurs.cercles = r.secteurs.cercles.filter((c) => c.id !== cercle.id); });
          f.fermer(); toast(`Secteur « ${cercle.nom} » supprimé.`);
        } }, icone('poubelle'), 'Supprimer'),
        h('button', { class: 'bouton', onclick: () => {
          modifierReglages((r) => { const c = r.secteurs.cercles.find((x) => x.id === cercle.id); if (c) { c.nom = champ.value.trim() || c.nom; c.rayon_km = Number(rayon.value); } });
          f.fermer();
        } }, icone('coche'), 'Enregistrer'))),
  });
}

export function creerVueStations(racine) {
  const contenu = h('div', { class: 'contenu' });
  racine.append(contenu);
  const rendre = () => {
    const r = etat.reglages;
    const carb = r.carburant;
    const ici = local();
    const entete = h('header', { class: 'entete' }, h('div', {}, h('h1', {}, 'Mes stations'), h('div', { class: 'sous' }, `Prix du ${NOM_CARBURANT[carb]}`)));
    if (!etat.public) { remplacer(contenu, entete, h('div', { class: 'chargement' }, h('span', { class: 'roue' }), 'Lecture des prix…')); return; }

    // Favorites
    const favorites = r.favorites.filter((cle) => etat.public.stations[cle]);
    const blocFavorites = favorites.length
      ? h('div', { class: 'liste' }, ...favorites
        .map((cle) => ({ cle, st: etat.public.stations[cle], p: prixStation(etat.public.prix, cle, carb) }))
        .sort((a, b) => (a.p ?? 999) - (b.p ?? 999))
        .map(({ cle, st, p }) => h('button', { class: 'ligne', onclick: () => ouvrirStation(cle) },
          h('span', { class: 'etoile icone-ligne' }, icone('etoile', { plein: true })),
          h('div', { class: 'corps' }, h('div', { class: 'titre' }, nomStation(st)), h('div', { class: 'detail' }, `${st.a}, ${st.v}`)),
          h('div', { class: 'fin' }, h('div', { class: 'nombre', style: { fontWeight: 750 } }, F.prix(p)), puceVariation(variationDuJour(etat.public.recent?.[cle], INDICE[carb], ici.minutes))))))
      : h('div', { class: 'bloc vide' }, icone('etoile'), h('div', {}, 'Aucune favorite pour l’instant.'), h('div', { class: 'tres-discret' }, 'Touche une station sur la carte, puis « Ajouter aux favorites ».'));

    // Secteurs, avec leur station la moins chère
    const parSecteur = etat.conseil?.par_secteur ?? [];
    const blocSecteurs = parSecteur.length
      ? h('div', { class: 'liste' }, ...parSecteur.map(({ secteur, station, nombre }) => {
        const cercle = r.secteurs.cercles.find((c) => c.id === secteur.id);
        return h('div', { class: 'ligne' },
          h('span', { class: 'icone-ligne' }, icone(cercle ? 'cercle' : 'carte')),
          h('button', { class: 'corps lien', style: { textAlign: 'left', color: 'inherit', padding: 0, fontWeight: 'inherit' }, onclick: () => { actionsCarte.demande = { type: 'secteur', id: secteur.id }; location.hash = 'carte'; } },
            h('div', { class: 'titre' }, secteur.nom),
            h('div', { class: 'detail' }, station ? `${nomStation(etat.public.stations[station.cle])}, ${station.adresse} · ${nombre} stations` : 'Aucun prix dans ce secteur')),
          h('div', { class: 'fin nombre', style: { fontWeight: 750 } }, station ? F.prix(station.prix) : '—'),
          h('button', {
            class: 'fermer', style: { border: 0, background: 'var(--carte-2)', width: '32px', height: '32px', borderRadius: '50%', flexShrink: 0, color: 'var(--texte-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' },
            'aria-label': cercle ? `Modifier ${secteur.nom}` : `Retirer ${secteur.nom}`,
            onclick: () => {
              if (cercle) { renommerSecteur(cercle); return; }
              modifierReglages((x) => { x.secteurs.predefinis = x.secteurs.predefinis.filter((id) => id !== secteur.id); });
              toast(`« ${secteur.nom} » retiré.`);
            },
          }, icone(cercle ? 'crayon' : 'fermer')));
      }))
      : h('div', { class: 'bloc vide' }, icone('carte'), h('div', {}, 'Aucun secteur choisi.'), h('div', { class: 'tres-discret' }, 'Ajoute un secteur prédéfini ou trace le tien autour de chez toi.'));

    remplacer(contenu,
      entete,
      h('h2', { class: 'section' }, 'Favorites'),
      blocFavorites,
      h('h2', { class: 'section' }, 'Secteurs'),
      blocSecteurs,
      h('div', { class: 'actions', style: { flexDirection: 'column' } },
        h('button', { class: 'bouton secondaire', onclick: ouvrirChoixSecteurs }, icone('plus'), 'Ajouter des secteurs prédéfinis'),
        h('button', { class: 'bouton neutre', onclick: () => { actionsCarte.demande = { type: 'tracer' }; location.hash = 'carte'; } }, icone('cercle'), 'Tracer mon secteur sur la carte')),
      r.bannieres_exclues.length ? h('p', { class: 'tres-discret', style: { margin: '16px 6px' } }, `Bannières exclues : ${r.bannieres_exclues.join(', ')}. Modifiable dans les réglages.`) : null);
  };
  ecouter(rendre);
  rendre();
  return { montrer: rendre };
}
