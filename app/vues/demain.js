// Demain et mesures : prévision GasWizard, prix réaliste CAA-Québec, calendrier des taxes, analyses.
import { h, remplacer, icone } from '../outils.js';
import { etat, ecouter } from '../etat.js';
import { effetPompe, regionCaa, candidats } from '../../moteur/conseil.mjs';
import { local, plusJours } from '../../moteur/temps.mjs';
import * as F from '../../moteur/format.mjs';

const premiereMaj = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const allerReglages = () => { location.hash = 'reglages'; };

function heureLue(iso) {
  if (!iso) return '';
  const l = local(new Date(iso));
  const auj = local().date;
  return l.date === auj ? `aujourd’hui à ${F.heure(l.heure)}` : `${F.quand(l.date, auj)} à ${F.heure(l.heure)}`;
}

function blocGasWizard() {
  const gw = etat.prive.gaswizard;
  const d = gw?.derniere;
  const ici = local();
  if (!etat.prive.connecte) return h('div', { class: 'encadre info' }, icone('info'), h('div', {}, 'Relie l’appli à ton dépôt privé pour voir la prévision. ', h('button', { class: 'lien', onclick: allerReglages }, 'Relier')));
  if (!d) return h('div', { class: 'encadre' }, icone('horloge'), 'Pas encore de lecture de GasWizard : la première arrive avec le programme d’alertes, l’après-midi.');
  const demain = plusJours(ici.date, 1);
  const pourDemain = d.pour === demain;
  const v = d.variation;
  const puce = !Number.isFinite(v) ? null : v === 0 ? h('span', { class: 'puce' }, 'aucun changement') : h('span', { class: `puce ${v > 0 ? 'hausse' : 'baisse'}` }, F.ecart(v));
  const historique = (gw.historique ?? []).slice(-7).reverse();
  return [
    h('div', { class: 'bloc' },
      h('div', { class: 'surtitre tres-discret', style: { fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' } }, pourDemain ? `Demain, ${F.date(d.pour)}` : `Prévision du ${F.date(d.pour)}`),
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', margin: '6px 0' } },
        h('div', { class: 'prix-grand' }, F.nombre(d.regulier), h('small', {}, '¢')), puce),
      h('div', { class: 'petit discret' }, `Moyenne prévue pour Montréal à 0 h 01. Précédente : ${F.prix(d.precedent)}${d.precedent_date ? ` (${F.date(d.precedent_date, { jour: false })})` : ''}.`),
      !pourDemain ? h('div', { class: 'encadre', style: { marginTop: '10px', marginBottom: 0 } }, icone('horloge'), 'La prévision pour demain n’est pas encore publiée.') : null,
      h('div', { class: 'tres-discret', style: { marginTop: '10px' } }, `Lue ${heureLue(d.lu)} sur gaswizard.ca. Seule la variation compte : le niveau de GasWizard peut différer des prix relevés.`),
      gw.etat?.erreur ? h('div', { class: 'encadre erreur', style: { marginTop: '10px', marginBottom: 0 } }, icone('alerte'), `Dernière lecture en échec : ${gw.etat.erreur}`) : null),
    historique.length > 1 ? h('div', { class: 'liste' }, ...historique.map((x) => h('div', { class: 'ligne' },
      h('div', { class: 'corps' }, h('div', { class: 'titre' }, premiereMaj(F.date(x.pour)))),
      h('div', { class: 'fin nombre' }, F.prix(x.regulier), ' ', Number.isFinite(x.variation) ? h('span', { class: `puce ${x.variation > 0 ? 'hausse' : x.variation < 0 ? 'baisse' : ''}` }, x.variation === 0 ? '=' : F.ecart(x.variation)) : null)))) : null,
  ];
}

function blocCaa() {
  const caa = etat.prive.caa?.derniere;
  if (!etat.prive.connecte) return null;
  if (!caa) return h('div', { class: 'encadre' }, icone('horloge'), 'Pas encore de lecture de CAA-Québec.');
  // Régions de tes stations, sinon Montréal et Laval
  const regions = new Set();
  for (const c of candidats({ reglages: etat.reglages, stations: etat.public?.stations ?? {}, prix: etat.public?.prix ?? {} })) {
    const r = regionCaa(c.st);
    if (r) regions.add(r);
  }
  if (!regions.size) { regions.add('Montréal'); regions.add('Laval'); }
  const jour = String(caa.date_modif ?? caa.lu ?? '').slice(0, 10);
  return [
    h('div', { class: 'liste' }, ...[...regions].map((nom) => {
      const cle = Object.keys(caa.regions ?? {}).find((k) => k.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
      const r = cle ? caa.regions[cle] : null;
      if (!r) return h('div', { class: 'ligne' }, h('div', { class: 'corps' }, h('div', { class: 'titre' }, nom), h('div', { class: 'detail' }, 'Pas de données')));
      const ecart = Math.round((r.moyen - r.realiste) * 10) / 10;
      return h('div', { class: 'ligne' },
        h('div', { class: 'corps' }, h('div', { class: 'titre' }, nom), h('div', { class: 'detail' }, `Affiché ${F.prix(r.moyen)} · réaliste ${F.prix(r.realiste)}`)),
        h('div', { class: 'fin' }, h('span', { class: `puce ${ecart >= 5 ? 'hausse' : ecart <= -5 ? 'attention' : 'ok'}` }, F.ecart(ecart))));
    })),
    h('p', { class: 'tres-discret', style: { margin: '0 6px 12px' } }, `Données de CAA-Québec du ${jour ? F.date(jour).replace(/\.$/, '') : '—'}. Au-dessus du prix réaliste de 5 ¢ ou plus : attends si tu peux. En dessous : une remontée est possible.`),
  ];
}

function blocMesures() {
  if (!etat.prive.connecte) return null;
  const ici = local();
  const liste = [...(etat.prive.mesures ?? [])]
    .filter((m) => m.date >= plusJours(ici.date, -45))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!liste.length) return h('div', { class: 'encadre' }, icone('calendrier'), 'Aucune mesure au calendrier. Claude vérifie les annonces le lundi et le jeudi.');
  return h('div', { class: 'liste' }, ...liste.map((m) => {
    const effet = effetPompe(m, etat.reglages.carburant);
    const passee = m.date < ici.date || (m.date === ici.date && ici.minutes >= 1);
    return h('div', { class: 'ligne', style: passee ? { opacity: 0.6 } : {} },
      h('div', { class: 'chiffre', style: { padding: '6px 8px', textAlign: 'center', minWidth: '58px' } },
        h('div', { style: { fontWeight: 800, fontSize: '17px' } }, String(Number(m.date.slice(8, 10)))),
        h('div', { class: 'lib', style: { fontSize: '12px' } }, F.date(m.date, { jour: false }).split(' ')[1] + (m.date.slice(0, 4) !== ici.date.slice(0, 4) ? ` ${m.date.slice(2, 4)}` : ''))),
      h('div', { class: 'corps' },
        h('div', { class: 'titre', style: { whiteSpace: 'normal' } }, m.titre),
        h('div', { class: 'detail', style: { whiteSpace: 'normal' } }, [passee ? 'En vigueur' : premiereMaj(m.statut ?? 'annoncée'), m.detail, m.source ? null : null].filter(Boolean).join(' · '),
          m.source ? [' · ', h('a', { href: m.source, target: '_blank', rel: 'noopener' }, 'source')] : null)),
      h('div', { class: 'fin' }, Number.isFinite(effet) ? h('span', { class: `puce ${effet > 0 ? 'hausse' : 'baisse'}` }, `${F.ecart(effet)}/L`) : null));
  }));
}

function blocAnalyses() {
  const pub = etat.public;
  if (!pub) return null;
  const liste = candidats({ reglages: etat.reglages, stations: pub.stations, prix: pub.prix });
  const prix = liste.map((c) => c.prix);
  const moyenne = prix.length ? prix.reduce((a, b) => a + b, 0) / prix.length : null;
  const min = prix.length ? Math.min(...prix) : null;
  const debut = pub.etat?.premiere_collecte ?? null;
  const jours = debut ? Math.max(1, Math.floor((Date.now() - new Date(debut)) / 864e5) + 1) : 1;
  const calib = etat.prive.calibrage;
  return [
    h('div', { class: 'grille-2', style: { marginBottom: '12px' } },
      h('div', { class: 'chiffre' }, h('div', { class: 'val' }, String(liste.length)), h('div', { class: 'lib' }, 'stations dans tes secteurs')),
      h('div', { class: 'chiffre' }, h('div', { class: 'val' }, moyenne ? F.nombre(moyenne) : '—'), h('div', { class: 'lib' }, 'prix moyen de tes secteurs')),
      h('div', { class: 'chiffre' }, h('div', { class: 'val' }, moyenne ? F.nombre(moyenne - min) : '—'), h('div', { class: 'lib' }, '¢ entre la moyenne et la moins chère')),
      h('div', { class: 'chiffre' }, h('div', { class: 'val' }, String(jours)), h('div', { class: 'lib' }, `jour${jours > 1 ? 's' : ''} de relevés`))),
    calib?.maj
      ? h('div', { class: 'bloc' }, h('div', { style: { fontWeight: 700 } }, `Bilan du ${F.date(calib.maj.slice(0, 10))}`), h('p', { class: 'petit', style: { marginBottom: 0 } }, calib.resume ?? ''))
      : h('div', { class: 'encadre info' }, icone('graphique'), `La baisse du soir à tes stations, le meilleur jour de la semaine et la précision de GasWizard arrivent avec le calibrage, après 4 à 6 semaines de relevés${debut ? ` (vers le ${F.date(plusJours(String(debut).slice(0, 10), 42))})` : ''}.`),
  ];
}

export function creerVueDemain(racine) {
  const contenu = h('div', { class: 'contenu' });
  racine.append(contenu);
  const rendre = () => {
    remplacer(contenu,
      h('header', { class: 'entete' }, h('div', {}, h('h1', {}, 'Demain'), h('div', { class: 'sous' }, 'Prévision, prix réaliste et taxes'))),
      h('h2', { class: 'section' }, 'Prévision GasWizard'), blocGasWizard(),
      etat.prive.connecte ? h('h2', { class: 'section' }, 'Prix réaliste CAA-Québec') : null, blocCaa(),
      etat.prive.connecte ? h('h2', { class: 'section' }, 'Calendrier des taxes') : null, blocMesures(),
      h('h2', { class: 'section' }, 'Analyses'), blocAnalyses());
  };
  ecouter(rendre);
  rendre();
  return { montrer: rendre };
}
