// Fiches communes : station, itinéraire, « J'ai fait le plein ».
import { h, icone, feuille, toast } from '../outils.js';
import { etat, modifierReglages, noterPlein } from '../etat.js';
import { INDICE, NOM_CARBURANT, prixStation } from '../../moteur/conseil.mjs';
import { local, plusJours } from '../../moteur/temps.mjs';
import { distanceKm } from '../../moteur/stations.mjs';
import { derniereVariation } from '../donnees.js';
import { courbe } from '../courbe.js';
import * as F from '../../moteur/format.mjs';

export function nomStation(st) {
  return st?.b || st?.n || 'Station';
}

function heureDeMinute(minute) {
  const d = new Date(minute * 6e4);
  const ici = local(d);
  const auj = local().date;
  return ici.date === auj ? F.heure(ici.heure) : `${F.quand(ici.date, auj)} à ${F.heure(ici.heure)}`;
}

export function ouvrirStation(cle) {
  const st = etat.public?.stations?.[cle];
  if (!st) return null;
  const p = etat.public.prix[cle] ?? [];
  const serie = etat.public.recent?.[cle] ?? [];
  const carb = etat.reglages.carburant;
  const i = INDICE[carb];
  const ferme = !!p[4];
  let f = null;
  const contenu = () => {
    const fav = etat.reglages.favorites.includes(cle);
    const varn = derniereVariation(serie, i);
    const dist = etat.position ? distanceKm(etat.position, { lat: st.la, lon: st.lo }) : null;
    const svg = courbe(serie, i);
    return [
      ferme ? h('div', { class: 'encadre attention' }, icone('alerte'), 'Station signalée fermée par la Régie.') : null,
      h('div', { class: 'grille-2', style: { gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: '12px' } },
        ...['regulier', 'super', 'diesel'].map((c, k) => h('div', { class: 'chiffre', style: c === carb ? { outline: '2px solid var(--primaire)' } : {} },
          h('div', { class: 'val' }, p[k] !== null && p[k] !== undefined ? F.nombre(p[k]) : '—'),
          h('div', { class: 'lib' }, NOM_CARBURANT[c].replace(/^./, (x) => x.toUpperCase()))))),
      h('div', { class: 'meta', style: { marginTop: 0 } },
        varn
          ? h('span', {}, icone(varn.a < varn.de ? 'bas' : 'haut'), `${F.ecart(varn.a - varn.de)}, ${heureDeMinute(varn.minute)}`)
          : h('span', {}, icone('horloge'), 'Aucune variation depuis le début des relevés'),
        dist !== null ? h('span', {}, icone('naviguer'), `${F.km(dist)} de toi`) : null,
        st.t ? null : h('span', {}, icone('info'), 'Hors ARTM : 3 ¢/L de taxe en moins')),
      h('h2', { class: 'section', style: { margin: '18px 0 6px' } }, `${NOM_CARBURANT[carb]} sur 7 jours`),
      svg ?? h('p', { class: 'tres-discret' }, 'La courbe se remplit au fil des relevés.'),
      h('div', { class: 'actions' },
        h('button', {
          class: 'bouton neutre',
          'aria-pressed': String(fav),
          onclick: () => {
            modifierReglages((r) => {
              r.favorites = fav ? r.favorites.filter((x) => x !== cle) : [...r.favorites, cle];
            });
            toast(fav ? 'Retirée de tes favorites.' : 'Ajoutée à tes favorites.');
            f.maj(contenu());
          },
          'aria-label': fav ? 'Retirer des favorites' : 'Ajouter aux favorites',
        }, h('span', { class: fav ? 'etoile' : '' }, icone('etoile', { plein: fav })), 'Favorite'),
        h('button', { class: 'bouton', onclick: () => ouvrirItineraire(st) }, icone('naviguer'), 'Y aller')),
      h('button', { class: 'bouton secondaire plein-largeur', style: { marginTop: '10px' }, onclick: () => { f.fermer(); ouvrirPlein(cle); } }, icone('goutte'), 'J’ai fait le plein ici'),
    ];
  };
  f = feuille({ titre: nomStation(st), sous: `${st.a}, ${st.v}`, contenu });
  return f;
}

export function ouvrirItineraire(st) {
  const dest = `${st.la},${st.lo}`;
  const liens = [
    ['Waze', `https://waze.com/ul?ll=${dest}&navigate=yes`],
    ['Apple Plans', `https://maps.apple.com/?daddr=${dest}&dirflg=d`],
    ['Google Maps', `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`],
  ];
  feuille({
    titre: 'Y aller',
    sous: `${nomStation(st)}, ${st.a}`,
    contenu: h('div', { class: 'liste' }, ...liens.map(([nom, url]) => h('a', { class: 'ligne', href: url, target: '_blank', rel: 'noopener' }, icone('naviguer'), h('span', { class: 'corps titre' }, nom), icone('droite')))),
  });
}

export function ouvrirPlein(cleDefaut = null) {
  const carb = etat.reglages.carburant;
  const stations = etat.public?.stations ?? {};
  const conseil = etat.conseil;
  const choix = new Map();
  const ajouter = (cle, groupe) => { if (cle && stations[cle] && !choix.has(cle)) choix.set(cle, groupe); };
  ajouter(cleDefaut, 'Choisie');
  ajouter(conseil?.station?.cle, 'Conseillée');
  for (const c of etat.reglages.favorites) ajouter(c, 'Favorites');
  for (const s of conseil?.par_secteur ?? []) ajouter(s.station?.cle, 'Moins chères de tes secteurs');
  for (const s of conseil?.autres ?? []) ajouter(s.cle, conseil.depart ? 'Meilleurs gains nets' : 'Moins chères de tes secteurs');
  if (etat.position) {
    Object.entries(stations)
      .map(([cle, st]) => [cle, distanceKm(etat.position, { lat: st.la, lon: st.lo })])
      .sort((a, b) => a[1] - b[1]).slice(0, 8).forEach(([cle]) => ajouter(cle, 'Près de toi'));
  }
  const ici = local();
  const selStation = h('select', { class: 'saisie', 'aria-label': 'Station' });
  const groupes = {};
  for (const [cle, groupe] of choix) {
    groupes[groupe] ??= h('optgroup', { label: groupe });
    groupes[groupe].append(h('option', { value: cle }, `${nomStation(stations[cle])} · ${stations[cle].a}, ${stations[cle].v}`));
  }
  Object.values(groupes).forEach((g) => selStation.append(g));
  selStation.append(h('option', { value: '' }, 'Autre station (non listée)'));
  const champPrix = h('input', { class: 'saisie', type: 'number', inputmode: 'decimal', step: '0.1', min: '50', max: '400', placeholder: 'Prix payé en ¢/L' });
  const champLitres = h('input', { class: 'saisie', type: 'number', inputmode: 'decimal', step: '0.1', min: '1', max: '200', placeholder: 'Litres (facultatif)' });
  const champDate = h('input', { class: 'saisie', type: 'date', value: ici.date, max: ici.date });
  const majPrix = () => {
    const p = prixStation(etat.public?.prix, selStation.value, carb);
    champPrix.value = p ?? '';
  };
  selStation.addEventListener('change', majPrix);
  majPrix();
  const pause = etat.reglages.pause_jours;
  const f = feuille({
    titre: 'J’ai fait le plein',
    sous: pause > 0 ? `Les conseils se mettent en pause ${pause} jour${pause > 1 ? 's' : ''}, sauf mesure exceptionnelle.` : 'Le plein est noté pour le suivi des économies.',
    contenu: h('div', { style: { display: 'grid', gap: '10px' } },
      h('label', { class: 'tres-discret' }, 'Station'), selStation,
      h('div', { class: 'grille-2' },
        h('div', {}, h('label', { class: 'tres-discret' }, `Prix (${NOM_CARBURANT[carb]})`), champPrix),
        h('div', {}, h('label', { class: 'tres-discret' }, 'Litres'), champLitres)),
      h('label', { class: 'tres-discret' }, 'Date'), champDate,
      h('button', {
        class: 'bouton plein-largeur', style: { marginTop: '6px' },
        onclick: async (e) => {
          const prix = Number.parseFloat(String(champPrix.value).replace(',', '.'));
          if (!Number.isFinite(prix) || prix < 50 || prix > 400) { toast('Indique le prix payé, en cents par litre (ex. : 146,9).'); return; }
          const litres = Number.parseFloat(String(champLitres.value).replace(',', '.'));
          e.currentTarget.disabled = true;
          const cle = selStation.value || null;
          const st = cle ? stations[cle] : null;
          try {
            await noterPlein({
              date: champDate.value || ici.date,
              heure: champDate.value === ici.date ? ici.heure : null,
              cle,
              station: st ? `${nomStation(st)}, ${st.a}, ${st.v}` : null,
              carburant: carb,
              prix: Math.round(prix * 10) / 10,
              litres: Number.isFinite(litres) ? Math.round(litres * 10) / 10 : null,
              verdict: conseil?.verdict ?? null,
            });
            f.fermer();
            const reprise = plusJours(champDate.value || ici.date, pause);
            toast(pause > 0 && reprise > ici.date ? `Plein noté. Conseils en pause jusqu’au ${F.date(plusJours(reprise, -1))} inclus.` : 'Plein noté.');
          } catch (err) {
            e.currentTarget.disabled = false;
            toast(`Plein non enregistré : ${err.message}`);
          }
        },
      }, icone('coche'), 'Noter ce plein')),
  });
  return f;
}
