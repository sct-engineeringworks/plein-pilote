// État de l'appli : données publiques, dépôt privé, réglages (gardés sur l'appareil et synchronisés).
import { reglagesComplets, calculerConseil } from '../moteur/conseil.mjs';
import { local, plusJours } from '../moteur/temps.mjs';
import { chargerPublic, completerAvecRegie } from './donnees.js';
import { collecteAncienne } from '../moteur/regie.mjs';
import { chargerReseau } from './reseau.js';
import { depotPrive } from './github.js';
import { anti_rebond, toast } from './outils.js';

const CLES = {
  reglages: 'pp.reglages', synchro: 'pp.reglages.synchro', jeton: 'pp.jeton', expiration: 'pp.jeton.expiration',
  appareil: 'pp.appareil', pleins: 'pp.pleins', public: 'pp.public.min',
};
const lireLocal = (cle, defaut = null) => { try { const v = localStorage.getItem(cle); return v === null ? defaut : JSON.parse(v); } catch { return defaut; } };
const ecrireLocal = (cle, val) => { try { localStorage.setItem(cle, JSON.stringify(val)); } catch { /* stockage plein ou privé */ } };
const effacerLocal = (cle) => { try { localStorage.removeItem(cle); } catch { /* rien */ } };

export const etat = {
  public: null,
  erreurPublic: null,
  reglages: reglagesComplets(lireLocal(CLES.reglages, {})),
  prive: {
    connecte: false, depot: null, sha: {}, charge: false, erreur: null,
    pleins: lireLocal(CLES.pleins, []), mesures: [], gaswizard: null, caa: null, calibrage: null, journal: null, essais: null, abonnements: [],
  },
  synchro: 'locale',
  position: null,
  reseau: null, // réseau routier ; sans lui, les trajets sont estimés à vol d'oiseau
  conseil: null,
};

const ecouteurs = new Set();
export function ecouter(fn) { ecouteurs.add(fn); return () => ecouteurs.delete(fn); }
function signaler(quoi) {
  recalculer();
  for (const fn of ecouteurs) { try { fn(quoi); } catch (e) { console.error(e); } }
}

export function recalculer() {
  etat.conseil = calculerConseil({
    maintenant: new Date(),
    reglages: etat.reglages,
    stations: etat.public?.stations ?? {},
    prix: etat.public?.prix ?? {},
    recent: etat.public?.recent ?? {},
    collecte: etat.public?.collecte ?? null,
    gaswizard: etat.prive.gaswizard,
    caa: etat.prive.caa,
    mesures: etat.prive.mesures,
    pleins: etat.prive.pleins,
    calibrage: etat.prive.calibrage,
    position: etat.position,
    reseau: etat.reseau,
  });
  return etat.conseil;
}

/* Appareil */
function nomParDefaut() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'PC Windows';
  if (/Mac/.test(ua)) return 'Mac';
  return 'Navigateur';
}
export function appareil() {
  let a = lireLocal(CLES.appareil);
  if (!a?.id) {
    const id = (crypto.randomUUID?.() ?? String(Math.random()).slice(2)).replace(/-/g, '').slice(0, 10);
    a = { id, nom: nomParDefaut() };
    ecrireLocal(CLES.appareil, a);
  }
  return a;
}
export function renommerAppareil(nom) {
  const a = { ...appareil(), nom: nom.trim() || nomParDefaut() };
  ecrireLocal(CLES.appareil, a);
  return a;
}

/* Données publiques */
let lectureRegie = null;
export async function chargerDonneesPubliques() {
  let pub = null;
  try {
    pub = await chargerPublic();
    etat.erreurPublic = null;
  } catch (e) {
    etat.erreurPublic = e.message;
  }
  // Une lecture directe de la Régie plus récente que la collecte reste affichée.
  const directPlusRecent = etat.public?.source === 'regie' && !(pub && Date.parse(pub.collecte) >= Date.parse(etat.public.collecte));
  if (pub && !directPlusRecent) etat.public = pub;
  signaler('public');
  // Secours : prix collectés vieux de plus de 30 minutes (ou introuvables) -> lecture directe, sans bloquer l'affichage.
  if (pub && !collecteAncienne(pub.collecte)) return;
  if (directPlusRecent && !collecteAncienne(etat.public.collecte, Date.now(), 5)) return;
  lectureRegie ??= completerAvecRegie(pub)
    .then((frais) => {
      if (!frais) return;
      etat.public = frais;
      etat.erreurPublic = null;
      signaler('public');
    })
    .catch((e) => console.warn(`Lecture directe de la Régie impossible : ${e.message}`))
    .finally(() => { lectureRegie = null; });
}

/* Réglages */
export function modifierReglages(modifier) {
  const copie = structuredClone(etat.reglages);
  modifier(copie);
  copie.maj = new Date().toISOString();
  etat.reglages = reglagesComplets(copie);
  ecrireLocal(CLES.reglages, etat.reglages);
  signaler('reglages');
  envoyerReglages();
}

async function ecrireAvecReprise(chemin, donnees, message, fusion = null) {
  const depot = etat.prive.depot;
  try {
    etat.prive.sha[chemin] = await depot.ecrire(chemin, donnees, etat.prive.sha[chemin], message);
  } catch (e) {
    if (e.statut !== 409) throw e;
    const distant = await depot.lire(chemin);
    const aEcrire = fusion ? fusion(distant.donnees) : donnees;
    etat.prive.sha[chemin] = await depot.ecrire(chemin, aEcrire, distant.sha, message);
  }
}

const envoyerReglages = anti_rebond(async () => {
  if (!etat.prive.connecte) return;
  etat.synchro = 'en_cours';
  signaler('synchro');
  try {
    await ecrireAvecReprise('reglages.json', etat.reglages, `Réglages modifiés depuis l’appli (${appareil().nom})`);
    ecrireLocal(CLES.synchro, etat.reglages.maj);
    etat.synchro = 'ok';
  } catch (e) {
    etat.synchro = 'erreur';
    toast(`Réglages gardés sur cet appareil : ${e.message}`);
  }
  signaler('synchro');
}, 1200);

/* Dépôt privé */
export function jetonEnregistre() { return lireLocal(CLES.jeton); }
export function expirationJeton() { return lireLocal(CLES.expiration); }
export function definirExpiration(dateIso) { ecrireLocal(CLES.expiration, dateIso); signaler('jeton'); }

export async function connecter(jeton) {
  const propre = String(jeton ?? '').trim();
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(propre)) throw new Error('Ce texte ne ressemble pas à un jeton GitHub (il commence par github_pat_).');
  const depot = depotPrive(propre);
  const info = await depot.verifier();
  if (!info.ecriture) throw new Error('Ce jeton ne permet pas d’écrire dans le dépôt privé : choisis « Contents : Read and write ».');
  ecrireLocal(CLES.jeton, propre);
  if (info.expiration) ecrireLocal(CLES.expiration, info.expiration);
  etat.prive.depot = depot;
  etat.prive.connecte = true;
  await chargerPrive();
  return info;
}

export function deconnecter() {
  effacerLocal(CLES.jeton);
  effacerLocal(CLES.expiration);
  etat.prive = { ...etat.prive, connecte: false, depot: null, sha: {}, charge: false, mesures: [], gaswizard: null, caa: null, calibrage: null, journal: null, abonnements: [] };
  etat.synchro = 'locale';
  signaler('prive');
}

export async function chargerPrive() {
  const d = etat.prive.depot;
  if (!d) return;
  const fichiers = ['reglages.json', 'pleins.json', 'mesures.json', 'lectures/gaswizard.json', 'lectures/caa.json', 'calibrage.json', 'etat/journal.json', 'abonnements.json', 'etat/essais.json'];
  const res = await Promise.allSettled(fichiers.map((f) => d.lire(f)));
  const val = (i) => (res[i].status === 'fulfilled' ? res[i].value : { donnees: null, sha: undefined });
  const echec = res.find((r) => r.status === 'rejected');
  if (echec && echec.reason?.statut === 401) {
    etat.prive.erreur = 'Jeton refusé ou expiré : crée un nouveau jeton dans les réglages.';
    etat.prive.connecte = false;
    signaler('prive');
    return;
  }
  fichiers.forEach((f, i) => { if (val(i).sha !== undefined) etat.prive.sha[f] = val(i).sha; });

  // Réglages : la version la plus récente l'emporte.
  const distant = val(0).donnees;
  const dejaSynchro = lireLocal(CLES.synchro);
  if (distant && (!etat.reglages.maj || (distant.maj ?? '') > (etat.reglages.maj ?? '') || (dejaSynchro && etat.reglages.maj === dejaSynchro && distant.maj !== dejaSynchro))) {
    etat.reglages = reglagesComplets(distant);
    ecrireLocal(CLES.reglages, etat.reglages);
    ecrireLocal(CLES.synchro, etat.reglages.maj);
    etat.synchro = 'ok';
  } else if (!distant || (etat.reglages.maj ?? '') > (distant.maj ?? '')) {
    if (!etat.reglages.maj) etat.reglages = reglagesComplets({ ...etat.reglages, maj: new Date().toISOString() });
    envoyerReglages();
  } else {
    etat.synchro = 'ok';
  }

  // Pleins : on fusionne ceux notés avant la connexion.
  const pleinsDistants = val(1).donnees?.pleins ?? [];
  const locaux = lireLocal(CLES.pleins, []);
  const ids = new Set(pleinsDistants.map((p) => p.id));
  const aAjouter = locaux.filter((p) => !ids.has(p.id));
  etat.prive.pleins = [...pleinsDistants, ...aAjouter].sort((a, b) => (a.date + (a.heure ?? '')).localeCompare(b.date + (b.heure ?? '')));
  if (aAjouter.length) {
    try { await ecrireAvecReprise('pleins.json', { pleins: etat.prive.pleins }, 'Pleins notés hors connexion'); effacerLocal(CLES.pleins); } catch { /* réessai plus tard */ }
  }

  etat.prive.mesures = val(2).donnees?.mesures ?? [];
  etat.prive.gaswizard = val(3).donnees;
  etat.prive.caa = val(4).donnees;
  etat.prive.calibrage = val(5).donnees;
  etat.prive.journal = val(6).donnees;
  etat.prive.abonnements = val(7).donnees?.abonnements ?? [];
  etat.prive.essais = val(8).donnees;
  etat.prive.charge = true;
  etat.prive.erreur = echec ? echec.reason?.message ?? 'Lecture partielle du dépôt privé.' : null;
  signaler('prive');
}

/* Pleins */
export async function noterPlein(plein) {
  const complet = { id: `p${Date.now().toString(36)}`, ...plein };
  etat.prive.pleins = [...etat.prive.pleins, complet];
  if (etat.reglages.pause_levee) modifierReglages((r) => { r.pause_levee = null; });
  signaler('pleins');
  if (etat.prive.connecte) {
    await ecrireAvecReprise('pleins.json', { pleins: etat.prive.pleins }, `Plein noté depuis l’appli (${appareil().nom})`,
      (distant) => ({ pleins: [...(distant?.pleins ?? []).filter((p) => p.id !== complet.id), complet] }));
  } else {
    ecrireLocal(CLES.pleins, etat.prive.pleins);
  }
  return complet;
}

export function reprendreConseils() {
  modifierReglages((r) => { r.pause_levee = local().date; });
}

/* Notifications */
export async function enregistrerAbonnement(abonnement, actif = true) {
  const d = etat.prive.depot;
  const a = appareil();
  const { donnees, sha } = await d.lire('abonnements.json');
  const liste = (donnees?.abonnements ?? []).filter((x) => x.id !== a.id && x.endpoint !== abonnement?.endpoint);
  const ancien = (donnees?.abonnements ?? []).find((x) => x.id === a.id);
  if (abonnement) {
    liste.push({ id: a.id, nom: a.nom, endpoint: abonnement.endpoint, keys: abonnement.keys, ajoute: ancien?.ajoute ?? new Date().toISOString(), vu: new Date().toISOString(), actif });
  }
  etat.prive.sha['abonnements.json'] = await d.ecrire('abonnements.json', { abonnements: liste }, sha, abonnement ? `Notifications : ${a.nom}` : `Notifications retirées : ${a.nom}`);
  etat.prive.abonnements = liste;
  signaler('abonnements');
}

export async function modifierAbonnement(id, changement) {
  const d = etat.prive.depot;
  const { donnees, sha } = await d.lire('abonnements.json');
  const liste = (donnees?.abonnements ?? []).map((x) => (x.id === id ? { ...x, ...changement } : x)).filter((x) => !x.supprime);
  etat.prive.sha['abonnements.json'] = await d.ecrire('abonnements.json', { abonnements: liste }, sha, 'Appareils de notification modifiés');
  etat.prive.abonnements = liste;
  signaler('abonnements');
}

export async function envoyerEssai() {
  await etat.prive.depot.declencher('essai-notification', { appareil: appareil().id });
}

/* Position */
export function definirPosition(position) {
  etat.position = position;
  signaler('position');
}

/* Démarrage et rafraîchissement */
let dernierRafraichissement = 0;
export async function rafraichir({ prive = true } = {}) {
  dernierRafraichissement = Date.now();
  await chargerDonneesPubliques();
  if (prive && etat.prive.connecte) await chargerPrive().catch(() => {});
}

export async function demarrer() {
  recalculer();
  const jeton = lireLocal(CLES.jeton);
  if (jeton) {
    etat.prive.depot = depotPrive(jeton);
    etat.prive.connecte = true;
  }
  await rafraichir();
  chargerReseau()
    .then((r) => { if (r) { etat.reseau = r; signaler('reseau'); } })
    .catch((e) => console.warn(`Réseau routier indisponible, trajets estimés : ${e.message}`));
  setInterval(() => { if (document.visibilityState === 'visible') rafraichir(); }, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - dernierRafraichissement > 2 * 60 * 1000) rafraichir();
  });
  setInterval(() => signaler('horloge'), 60 * 1000);
}

export function joursAvantExpiration() {
  const exp = expirationJeton();
  if (!exp) return null;
  return Math.floor((new Date(exp) - new Date()) / 864e5);
}

export function prochaineNotification() {
  const r = etat.reglages;
  const ici = local();
  for (let k = 0; k < 8; k++) {
    const date = plusJours(ici.date, k);
    const jour = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (!r.jours_actifs.includes(jour)) continue;
    const [h, m] = r.heure_conseil.split(':').map(Number);
    if (k === 0 && ici.minutes >= h * 60 + m) continue;
    return { date, heure: r.heure_conseil };
  }
  return null;
}
