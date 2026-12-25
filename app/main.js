// Point d'entrée : onglets, routage, démarrage, service worker.
import { h, icone } from './outils.js';
import { etat, demarrer, ecouter, joursAvantExpiration } from './etat.js';
import { creerVueConseil } from './vues/conseil.js';
import { creerVueCarte } from './vues/carte.js';
import { creerVueStations } from './vues/stations.js';
import { creerVueDemain } from './vues/demain.js';
import { creerVueReglages, verifierAbonnement } from './vues/reglages.js';

const ONGLETS = [
  { id: 'conseil', nom: 'Conseil', icone: 'conseil', creer: creerVueConseil },
  { id: 'carte', nom: 'Carte', icone: 'carte', creer: creerVueCarte },
  { id: 'stations', nom: 'Stations', icone: 'etoile', creer: creerVueStations },
  { id: 'demain', nom: 'Demain', icone: 'calendrier', creer: creerVueDemain },
  { id: 'reglages', nom: 'Réglages', icone: 'reglages', creer: creerVueReglages },
];

const zoneVues = document.getElementById('vues');
const nav = document.getElementById('onglets');
const vues = {};
for (const o of ONGLETS) {
  const section = h('section', { class: 'vue', id: `vue-${o.id}`, hidden: true, 'aria-label': o.nom });
  zoneVues.append(section);
  vues[o.id] = { section, vue: o.creer(section) };
  nav.append(h('button', { type: 'button', dataset: { vue: o.id }, onclick: () => { location.hash = o.id; } }, icone(o.icone), h('span', {}, o.nom)));
}

let courante = null;
function afficher() {
  const demande = location.hash.replace('#', '') || new URLSearchParams(location.search).get('vue') || 'conseil';
  const id = vues[demande] ? demande : 'conseil';
  if (id === courante) return;
  if (courante) { vues[courante].section.hidden = true; vues[courante].vue.cacher?.(); }
  courante = id;
  vues[id].section.hidden = false;
  for (const b of nav.children) b.setAttribute('aria-current', b.dataset.vue === id ? 'page' : 'false');
  vues[id].vue.montrer?.();
  vues[id].section.scrollTop = 0;
}
window.addEventListener('hashchange', afficher);
afficher();

// Badge discret sur Réglages quand le jeton expire bientôt.
ecouter(() => {
  const j = joursAvantExpiration();
  const b = nav.querySelector('[data-vue="reglages"]');
  if (b) b.style.color = j !== null && j <= 7 ? 'var(--attendre)' : '';
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { scope: './' }).catch((e) => console.warn('Service worker :', e));
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.vue) location.hash = e.data.vue; });
}

demarrer().then(() => verifierAbonnement()).catch((e) => console.error(e));
window.pleinPilote = etat; // pratique pour le débogage
