// Carte des stations : prix en couleur, « Autour de moi », recherche, secteurs tracés.
import { h, remplacer, icone, toast, segments, anti_rebond } from '../outils.js';
import { etat, ecouter, modifierReglages, definirPosition } from '../etat.js';
import { TUILES, NOMINATIM } from '../config.js';
import { INDICE, prixStation } from '../../moteur/conseil.mjs';
import { secteursChoisis, stationsDuSecteur, secteurPredefini } from '../../moteur/secteurs.mjs';
import { distanceKm, normaliser, CENTRE_MTL } from '../../moteur/stations.mjs';
import * as F from '../../moteur/format.mjs';
import { ouvrirStation, nomStation } from './station.js';

const COULEURS = ['#15803d', '#65a30d', '#ca8a04', '#ea580c', '#dc2626'];
const GRIS = '#94a3b8';
const couleurPrimaire = () => getComputedStyle(document.documentElement).getPropertyValue('--primaire').trim() || '#0f766e';

/** Enveloppe convexe (chaîne monotone d'Andrew) de points [lat, lon]. */
function enveloppe(points) {
  const p = [...points].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  if (p.length < 3) return p;
  const croix = (o, a, b) => (a[1] - o[1]) * (b[0] - o[0]) - (a[0] - o[0]) * (b[1] - o[1]);
  const bas = [];
  for (const q of p) { while (bas.length >= 2 && croix(bas.at(-2), bas.at(-1), q) <= 0) bas.pop(); bas.push(q); }
  const haut = [];
  for (const q of [...p].reverse()) { while (haut.length >= 2 && croix(haut.at(-2), haut.at(-1), q) <= 0) haut.pop(); haut.push(q); }
  return [...bas.slice(0, -1), ...haut.slice(0, -1)];
}

// Actions demandées par les autres écrans (tracer un secteur, montrer une station…).
export const actionsCarte = { demande: null };

export function creerVueCarte(racine) {
  racine.classList.add('vue-carte');
  const divCarte = h('div', { id: 'carte', role: 'application', 'aria-label': 'Carte des stations' });
  const champ = h('input', { type: 'search', placeholder: 'Adresse, ville ou code postal', enterkeyhint: 'search', autocomplete: 'off', 'aria-label': 'Chercher une adresse' });
  const resultats = h('div', { class: 'resultats', hidden: true });
  const formulaire = h('form', { class: 'recherche', role: 'search', onsubmit: (e) => { e.preventDefault(); chercher(champ.value); } }, icone('chercher'), champ);
  const zoneCarburant = h('div');
  const haut = h('div', { class: 'carte-haut' }, formulaire, resultats, h('div', { class: 'carte-outils' }, zoneCarburant));
  const btnMoi = h('button', { class: 'icone-bouton', 'aria-label': 'Autour de moi', title: 'Autour de moi', onclick: () => localiser() }, icone('viser'));
  const btnSecteurs = h('button', { class: 'icone-bouton actif', 'aria-label': 'Afficher mes secteurs', title: 'Mes secteurs', 'aria-pressed': 'true', onclick: () => basculerSecteurs() }, icone('calques'));
  const cote = h('div', { class: 'carte-cote' }, btnMoi, btnSecteurs);
  const bas = h('div', { class: 'carte-bas' });
  racine.append(divCarte, haut, cote, bas);

  let carte = null;
  let couchePoints; let coucheEtiquettes; let coucheSecteurs; let coucheMoi; let coucheTrace; let coucheRecherche;
  const marqueurs = new Map();
  let seuils = [];
  let bornes = null;
  let afficherSecteurs = true;
  let autour = null;
  let trace = null;
  let visible = false;
  let cadre = false;

  const exclues = () => new Set(etat.reglages.bannieres_exclues.map(normaliser));
  const couleur = (p) => { let i = 0; while (i < seuils.length && p > seuils[i]) i++; return COULEURS[i]; };

  function init() {
    carte = L.map(divCarte, { zoomControl: false, preferCanvas: true, renderer: L.canvas({ padding: 0.4, tolerance: 10 }), minZoom: 8, maxZoom: 18, zoomSnap: 0.5 })
      .setView([CENTRE_MTL.lat, CENTRE_MTL.lon - 0.05], 11);
    L.tileLayer(TUILES.url, { maxZoom: 19, attribution: TUILES.attribution }).addTo(carte);
    carte.attributionControl.setPrefix('');
    coucheSecteurs = L.layerGroup().addTo(carte);
    couchePoints = L.layerGroup().addTo(carte);
    coucheEtiquettes = L.layerGroup().addTo(carte);
    coucheRecherche = L.layerGroup().addTo(carte);
    coucheMoi = L.layerGroup().addTo(carte);
    coucheTrace = L.layerGroup().addTo(carte);
    carte.on('moveend', anti_rebond(majVue, 100));
    carte.on('click', (e) => { if (trace) { trace.lat = e.latlng.lat; trace.lon = e.latlng.lng; dessinerTrace(); rendrePanneau(); } });
    carte.on('zoomend', () => {
      const r = carte.getZoom() >= 13 ? 8 : carte.getZoom() >= 11 ? 6 : 4.5;
      for (const m of marqueurs.values()) m.setRadius(r);
    });
  }

  function dessinerPoints() {
    couchePoints.clearLayers();
    marqueurs.clear();
    if (!etat.public) return;
    const carb = etat.reglages.carburant;
    const ex = exclues();
    const r = carte.getZoom() >= 13 ? 8 : carte.getZoom() >= 11 ? 6 : 4.5;
    for (const [cle, st] of Object.entries(etat.public.stations)) {
      const p = prixStation(etat.public.prix, cle, carb);
      if (p === null) continue;
      const m = L.circleMarker([st.la, st.lo], { radius: r, color: '#ffffff', weight: 1.5, fillColor: GRIS, fillOpacity: 0.95 });
      m.cle = cle;
      m.prix = p;
      m.exclue = !!(st.b && ex.has(normaliser(st.b)));
      m.on('click', () => ouvrirStation(cle));
      m.addTo(couchePoints);
      marqueurs.set(cle, m);
    }
  }

  function majVue() {
    if (!carte || !etat.public) return;
    const b = carte.getBounds().pad(0.05);
    const visibles = [...marqueurs.values()].filter((m) => !m.exclue && b.contains(m.getLatLng()));
    const base = visibles.length >= 8 ? visibles : [...marqueurs.values()].filter((m) => !m.exclue);
    const tri = base.map((m) => m.prix).sort((a, b2) => a - b2);
    seuils = tri.length ? [0.2, 0.4, 0.6, 0.8].map((q) => tri[Math.floor(q * (tri.length - 1))]) : [];
    bornes = tri.length ? [tri[0], tri.at(-1)] : null;
    for (const m of marqueurs.values()) m.setStyle({ fillColor: m.exclue ? GRIS : couleur(m.prix), fillOpacity: m.exclue ? 0.5 : 0.95 });
    // Étiquettes de prix : stations visibles au zoom de quartier, et favorites.
    coucheEtiquettes.clearLayers();
    const favorites = new Set(etat.reglages.favorites);
    const aEtiqueter = carte.getZoom() >= 13 ? visibles.sort((a, b2) => a.prix - b2.prix).slice(0, 90) : [];
    for (const cle of favorites) { const m = marqueurs.get(cle); if (m && !aEtiqueter.includes(m) && b.contains(m.getLatLng())) aEtiqueter.push(m); }
    for (const m of aEtiqueter) {
      const fav = favorites.has(m.cle);
      const icon = L.divIcon({ className: 'sans-fond', html: `<div class="etiquette-prix${fav ? ' favorite' : ''}" style="--c:${m.exclue ? GRIS : couleur(m.prix)}">${F.nombre(m.prix)}</div>`, iconSize: [0, 0] });
      L.marker(m.getLatLng(), { icon, keyboard: false, riseOnHover: true, zIndexOffset: fav ? 500 : 0 }).on('click', () => ouvrirStation(m.cle)).addTo(coucheEtiquettes);
    }
    rendrePanneau();
  }

  function dessinerSecteurs() {
    coucheSecteurs.clearLayers();
    if (!afficherSecteurs || !etat.public) return;
    const c = couleurPrimaire();
    for (const s of secteursChoisis(etat.reglages)) {
      if (Number.isFinite(s.rayon_km)) {
        L.circle([s.lat, s.lon], { radius: s.rayon_km * 1000, color: c, weight: 2, dashArray: '6 6', fillColor: c, fillOpacity: 0.06, interactive: false })
          .bindTooltip(s.nom, { permanent: true, direction: 'center', className: 'etiquette-secteur', opacity: 0.85 }).addTo(coucheSecteurs);
      } else {
        const pts = stationsDuSecteur(s, etat.public.stations).map((k) => [etat.public.stations[k].la, etat.public.stations[k].lo]);
        if (pts.length >= 3) L.polygon(enveloppe(pts), { color: c, weight: 1.5, dashArray: '4 6', fillColor: c, fillOpacity: 0.05, interactive: false }).addTo(coucheSecteurs);
      }
    }
  }

  function cadrerSur(cles, cercles = []) {
    const pts = cles.map((k) => etat.public.stations[k]).filter(Boolean).map((st) => [st.la, st.lo]);
    let b = pts.length ? L.latLngBounds(pts) : null;
    for (const c of cercles) {
      const cb = L.circle([c.lat, c.lon], { radius: c.rayon_km * 1000 }).addTo(carte);
      const cbBounds = cb.getBounds();
      cb.remove();
      b = b ? b.extend(cbBounds) : cbBounds;
    }
    if (b) carte.fitBounds(b, { paddingTopLeft: [16, 150], paddingBottomRight: [16, 120], maxZoom: 14 });
  }

  function cadrerInitial() {
    if (cadre || !etat.public) return;
    cadre = true;
    const choisis = secteursChoisis(etat.reglages);
    const cles = [...etat.reglages.favorites];
    for (const s of choisis.filter((x) => !Number.isFinite(x.rayon_km))) cles.push(...stationsDuSecteur(s, etat.public.stations));
    const cercles = choisis.filter((x) => Number.isFinite(x.rayon_km));
    if (cles.length || cercles.length) cadrerSur(cles, cercles);
  }

  function basculerSecteurs() {
    afficherSecteurs = !afficherSecteurs;
    btnSecteurs.classList.toggle('actif', afficherSecteurs);
    btnSecteurs.setAttribute('aria-pressed', String(afficherSecteurs));
    dessinerSecteurs();
  }

  /* Autour de moi */
  function dessinerMoi() {
    coucheMoi.clearLayers();
    if (!etat.position) return;
    const ll = [etat.position.lat, etat.position.lon];
    L.marker(ll, { icon: L.divIcon({ className: 'sans-fond', html: '<div class="point-moi" style="transform:translate(-50%,-50%)"></div>', iconSize: [0, 0] }), keyboard: false, interactive: false }).addTo(coucheMoi);
    if (autour) {
      const c = couleurPrimaire();
      L.circle(ll, { radius: autour.rayon * 1000, color: c, weight: 2, fillColor: c, fillOpacity: 0.05, interactive: false }).addTo(coucheMoi);
    }
  }

  function localiser() {
    if (!('geolocation' in navigator)) { toast('La localisation n’est pas disponible sur cet appareil.'); return; }
    btnMoi.classList.add('actif');
    navigator.geolocation.getCurrentPosition((pos) => {
      const p = { lat: pos.coords.latitude, lon: pos.coords.longitude, precision: Math.round(pos.coords.accuracy) };
      if (distanceKm(CENTRE_MTL, p) > 120) toast('Tu sembles hors du Grand Montréal : peu de stations autour de toi.');
      autour = { rayon: autour?.rayon ?? 5 };
      definirPosition(p);
      dessinerMoi();
      const cercle = L.circle([p.lat, p.lon], { radius: autour.rayon * 1000 });
      cercle.addTo(carte);
      carte.fitBounds(cercle.getBounds(), { paddingTopLeft: [16, 150], paddingBottomRight: [16, 260] });
      cercle.remove();
      rendrePanneau();
    }, (err) => {
      btnMoi.classList.remove('actif');
      toast(err.code === 1
        ? 'Accès à ta position refusé. Sur iPhone : Réglages > Confidentialité > Service de localisation > Safari (ou Plein Pilote).'
        : 'Position introuvable pour l’instant. Réessaie dehors ou plus tard.', 6000);
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }

  function quitterAutour() {
    autour = null;
    btnMoi.classList.remove('actif');
    dessinerMoi();
    rendrePanneau();
  }

  /* Tracer un secteur */
  function demarrerTrace() {
    const c = carte.getCenter();
    const noms = etat.reglages.secteurs.cercles.map((x) => x.nom);
    const nom = !noms.includes('Maison') ? 'Maison' : !noms.includes('Travail') ? 'Travail' : `Secteur ${noms.length + 1}`;
    trace = { lat: etat.position?.lat ?? c.lat, lon: etat.position?.lon ?? c.lng, rayon: 3, nom };
    autour = null;
    dessinerMoi();
    dessinerTrace();
    rendrePanneau();
  }

  function dessinerTrace() {
    coucheTrace.clearLayers();
    if (!trace) return;
    const c = couleurPrimaire();
    const cercle = L.circle([trace.lat, trace.lon], { radius: trace.rayon * 1000, color: c, weight: 2.5, fillColor: c, fillOpacity: 0.1, interactive: false }).addTo(coucheTrace);
    const centre = L.marker([trace.lat, trace.lon], { draggable: true, icon: L.divIcon({ className: 'sans-fond', html: '<div class="point-moi" style="background:var(--primaire);transform:translate(-50%,-50%)"></div>', iconSize: [0, 0] }) }).addTo(coucheTrace);
    centre.on('drag', (e) => { const ll = e.target.getLatLng(); cercle.setLatLng(ll); });
    centre.on('dragend', (e) => { const ll = e.target.getLatLng(); trace.lat = ll.lat; trace.lon = ll.lng; rendrePanneau(); });
  }

  function enregistrerTrace() {
    const nom = trace.nom.trim() || 'Mon secteur';
    modifierReglages((r) => {
      r.secteurs.cercles.push({ id: `c${Date.now().toString(36)}`, nom, lat: Math.round(trace.lat * 1e5) / 1e5, lon: Math.round(trace.lon * 1e5) / 1e5, rayon_km: trace.rayon });
    });
    toast(`Secteur « ${nom} » ajouté.`);
    trace = null;
    dessinerTrace();
    rendrePanneau();
  }

  /* Panneau du bas */
  function legende() {
    if (!bornes) return null;
    return h('div', { class: 'legende' }, h('span', {}, F.nombre(bornes[0])), h('span', { class: 'degrade' }), h('span', {}, F.nombre(bornes[1])), h('span', { class: 'tres-discret' }, '¢/L'));
  }

  function rendrePanneau() {
    if (trace) {
      const dansCercle = Object.values(etat.public?.stations ?? {}).filter((st) => distanceKm(trace, { lat: st.la, lon: st.lo }) <= trace.rayon).length;
      const nom = h('input', { class: 'saisie', value: trace.nom, maxlength: 30, 'aria-label': 'Nom du secteur', oninput: (e) => { trace.nom = e.target.value; } });
      const curseur = h('input', { class: 'curseur', type: 'range', min: 1, max: 15, step: 0.5, value: trace.rayon, 'aria-label': 'Rayon',
        oninput: (e) => { trace.rayon = Number(e.target.value); dessinerTrace(); libRayon.textContent = `Rayon : ${F.km(trace.rayon)}`; } ,
        onchange: () => rendrePanneau() });
      const libRayon = h('div', { class: 'petit discret' }, `Rayon : ${F.km(trace.rayon)}`);
      remplacer(bas, h('div', { class: 'panneau mode-trace' },
        h('div', { style: { fontWeight: 750, fontSize: '17px' } }, 'Nouveau secteur'),
        h('div', { class: 'petit discret' }, `Touche la carte ou déplace le point pour placer le centre. ${dansCercle} station${dansCercle > 1 ? 's' : ''} dans le cercle.`),
        nom, libRayon, curseur,
        h('div', { class: 'actions', style: { marginTop: '4px' } },
          h('button', { class: 'bouton neutre', onclick: () => { trace = null; dessinerTrace(); rendrePanneau(); } }, 'Annuler'),
          h('button', { class: 'bouton', onclick: enregistrerTrace }, icone('coche'), 'Enregistrer'))));
      return;
    }
    if (autour && etat.position && etat.public) {
      const carb = etat.reglages.carburant;
      const ex = exclues();
      const liste = Object.entries(etat.public.stations)
        .map(([cle, st]) => ({ cle, st, p: prixStation(etat.public.prix, cle, carb), d: distanceKm(etat.position, { lat: st.la, lon: st.lo }) }))
        .filter((x) => x.p !== null && x.d <= autour.rayon && !(x.st.b && ex.has(normaliser(x.st.b))))
        .sort((a, b) => a.p - b.p || a.d - b.d);
      const curseur = h('input', { class: 'curseur', type: 'range', min: 2, max: 20, step: 1, value: autour.rayon, 'aria-label': 'Rayon',
        onchange: (e) => { autour.rayon = Number(e.target.value); dessinerMoi(); rendrePanneau(); },
        oninput: (e) => { lib.textContent = `Rayon : ${e.target.value} km`; } });
      const lib = h('span', { class: 'petit discret' }, `Rayon : ${autour.rayon} km`);
      remplacer(bas, legende(), h('div', { class: 'panneau' },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
          h('div', {}, h('div', { style: { fontWeight: 750, fontSize: '17px' } }, 'Autour de moi'), lib),
          h('button', { class: 'fermer', style: { border: 0, background: 'var(--carte-2)', width: '32px', height: '32px', borderRadius: '50%' }, 'aria-label': 'Fermer', onclick: quitterAutour }, icone('fermer'))),
        curseur,
        liste.length
          ? h('div', { style: { marginTop: '6px' } }, ...liste.slice(0, 4).map((x) => h('button', { class: 'ligne', style: { padding: '9px 0' }, onclick: () => ouvrirStation(x.cle) },
            h('div', { class: 'corps' }, h('div', { class: 'titre' }, nomStation(x.st)), h('div', { class: 'detail' }, `${x.st.a} · ${F.km(x.d)}`)),
            h('div', { class: 'fin nombre', style: { fontWeight: 750 } }, F.prix(x.p)))),
          h('div', { class: 'tres-discret', style: { paddingTop: '4px' } }, `${liste.length} station${liste.length > 1 ? 's' : ''} dans ce rayon.`))
          : h('p', { class: 'tres-discret' }, 'Aucune station avec un prix dans ce rayon.')));
      return;
    }
    remplacer(bas, legende());
  }

  /* Recherche d'adresse (OpenStreetMap Nominatim, à la demande seulement) */
  async function chercher(q) {
    const texte = q.trim();
    if (texte.length < 3) return;
    remplacer(resultats, h('div', { class: 'chargement', style: { padding: '14px' } }, h('span', { class: 'roue' }), 'Recherche…'));
    resultats.hidden = false;
    try {
      const url = `${NOMINATIM}?format=jsonv2&countrycodes=ca&limit=6&accept-language=fr&viewbox=-74.7,46.2,-72.5,44.9&bounded=1&q=${encodeURIComponent(texte)}`;
      const rep = await fetch(url, { headers: { Accept: 'application/json' } });
      const liste = rep.ok ? await rep.json() : [];
      if (!liste.length) { remplacer(resultats, h('div', { class: 'ligne' }, h('span', { class: 'discret' }, 'Aucun résultat dans le Grand Montréal.'))); return; }
      remplacer(resultats, ...liste.map((r) => h('button', { class: 'ligne', onclick: () => {
        resultats.hidden = true;
        champ.blur();
        coucheRecherche.clearLayers();
        const ll = [Number(r.lat), Number(r.lon)];
        L.circleMarker(ll, { radius: 9, color: '#ffffff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).bindTooltip(r.display_name.split(',')[0]).addTo(coucheRecherche);
        carte.setView(ll, 14);
      } }, icone('chercher'), h('div', { class: 'corps' }, h('div', { class: 'titre' }, r.display_name.split(',')[0]), h('div', { class: 'detail' }, r.display_name.split(',').slice(1, 4).join(','))))));
    } catch {
      remplacer(resultats, h('div', { class: 'ligne' }, h('span', { class: 'discret' }, 'Recherche indisponible pour l’instant.')));
    }
  }
  champ.addEventListener('input', () => { if (!champ.value) { resultats.hidden = true; coucheRecherche?.clearLayers(); } });

  function rendreCarburant() {
    remplacer(zoneCarburant, segments([['regulier', 'Régulier'], ['super', 'Super'], ['diesel', 'Diesel']], etat.reglages.carburant,
      (v) => modifierReglages((r) => { r.carburant = v; }), 'Carburant'));
  }

  function toutRedessiner() {
    if (!carte) return;
    dessinerPoints();
    dessinerSecteurs();
    majVue();
    cadrerInitial();
  }

  function traiterDemande() {
    const d = actionsCarte.demande;
    actionsCarte.demande = null;
    if (!d || !etat.public) return;
    if (d.type === 'tracer') demarrerTrace();
    if (d.type === 'secteur') {
      const s = secteurPredefini(d.id) ?? etat.reglages.secteurs.cercles.find((c) => c.id === d.id);
      if (s) Number.isFinite(s.rayon_km) ? cadrerSur([], [s]) : cadrerSur(stationsDuSecteur(s, etat.public.stations));
    }
    if (d.type === 'station') {
      const st = etat.public.stations[d.cle];
      if (st) { carte.setView([st.la, st.lo], 15); ouvrirStation(d.cle); }
    }
  }

  ecouter((quoi) => {
    if (!carte) return;
    if (quoi === 'public' || quoi === 'reglages') { rendreCarburant(); if (visible) toutRedessiner(); }
    if (quoi === 'position') dessinerMoi();
  });

  rendreCarburant();
  return {
    montrer() {
      visible = true;
      if (!carte) init();
      requestAnimationFrame(() => {
        carte.invalidateSize();
        toutRedessiner();
        traiterDemande();
      });
    },
    cacher() { visible = false; },
  };
}
