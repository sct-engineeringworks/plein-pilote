// Réglages : dépôt privé, notifications, conseil, alertes, carburant, véhicule.
import { h, remplacer, icone, toast, interrupteur, segments, estIos, estInstallee } from '../outils.js';
import {
  etat, ecouter, modifierReglages, connecter, deconnecter, jetonEnregistre, expirationJeton, definirExpiration,
  appareil, renommerAppareil, enregistrerAbonnement, modifierAbonnement, envoyerEssai, rafraichir, joursAvantExpiration,
} from '../etat.js';
import { pushPossible, permission, demanderEtAbonner, abonnementActuel, desabonner } from '../notifications.js';
import { URL_JETON, VERSION, DEPOT } from '../config.js';
import { local, plusJours } from '../../moteur/temps.mjs';
import * as F from '../../moteur/format.mjs';

const HEURES = [];
for (let m = 14 * 60; m <= 22 * 60; m += 15) HEURES.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
const JOURS_COURTS = [[1, 'L', 'lundi'], [2, 'M', 'mardi'], [3, 'M', 'mercredi'], [4, 'J', 'jeudi'], [5, 'V', 'vendredi'], [6, 'S', 'samedi'], [0, 'D', 'dimanche']];

function select(options, valeur, surChange, etiquette) {
  const s = h('select', { 'aria-label': etiquette, onchange: (e) => surChange(e.target.value) });
  for (const [val, lib] of options) s.append(h('option', { value: val, selected: String(val) === String(valeur) }, lib));
  return s;
}
function champ(etiquette, aide, controle) {
  return h('div', { class: 'champ' }, h('div', { class: 'etiquette' }, etiquette, aide ? h('span', { class: 'aide' }, aide) : null), controle);
}
function dateCourte(iso) {
  return iso ? F.date(String(iso).slice(0, 10), { jour: false, annee: true }) : '—';
}

const CHOIX_ACCUEIL = [
  ['verte', 'Carte verte', 'Le conseil et ton gain net d’abord.'],
  ['route', 'Carte routière', 'Les stations autour de toi, avec leur gain net.'],
  ['courbe', 'Courbe des prix', 'Le bon moment d’abord, avec la journée en courbe.'],
];
function sectionAccueil() {
  return h('fieldset', { class: 'liste choix-accueil' }, h('legend', { class: 'sr' }, 'Écran d’accueil'),
    ...CHOIX_ACCUEIL.map(([id, nom, aide]) => h('label', { class: 'champ' },
      h('span', { class: `apercu apercu-${id}`, 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
      h('span', { class: 'etiquette' }, nom, h('span', { class: 'aide' }, aide)),
      h('input', { type: 'radio', name: 'accueil', value: id, checked: etat.reglages.accueil === id, onchange: () => {
        modifierReglages((r) => { r.accueil = id; });
        document.querySelector(`input[name="accueil"][value="${id}"]`)?.focus();
        toast(`Accueil « ${nom} » choisi.`);
      } }))));
}

function sectionDepot(rendre) {
  if (etat.prive.connecte) {
    const jours = joursAvantExpiration();
    const exp = expirationJeton();
    const entreeDate = h('input', { type: 'date', value: exp ? exp.slice(0, 10) : '', 'aria-label': 'Date d’expiration du jeton', onchange: (e) => {
      if (!e.target.value) return;
      definirExpiration(new Date(`${e.target.value}T12:00:00`).toISOString());
      modifierReglages((r) => { r.jeton_expiration = e.target.value; });
    } });
    return h('div', { class: 'liste' },
      h('div', { class: 'ligne' }, h('span', { class: 'icone-ligne', style: { color: 'var(--plein)' } }, icone('coche')),
        h('div', { class: 'corps' }, h('div', { class: 'titre' }, `Relié à ${DEPOT.prive}`),
          h('div', { class: 'detail' }, etat.synchro === 'erreur' ? 'Dernier enregistrement en échec : réglages gardés sur l’appareil.' : etat.synchro === 'en_cours' ? 'Enregistrement…' : 'Réglages et pleins synchronisés.'))),
      champ('Jeton valable jusqu’au',
        !exp ? 'Indique la date affichée par GitHub : l’appli et les notifications te rappelleront de le renouveler.'
          : jours !== null && jours <= 7 ? `Il expire dans ${Math.max(jours, 0)} jour${jours > 1 ? 's' : ''} : crée-en un nouveau.`
            : 'Corrige la date si GitHub en affiche une autre.',
        entreeDate),
      h('div', { class: 'champ' },
        h('button', { class: 'lien', onclick: () => { deconnecter(); toast('Appareil délié du dépôt privé.'); } }, 'Délier cet appareil'),
        h('button', { class: 'lien', onclick: () => { deconnecter(); rendre(); setTimeout(() => document.querySelector('#jeton')?.focus(), 50); } }, 'Changer de jeton')));
  }
  const entree = h('input', { id: 'jeton', class: 'saisie', type: 'password', autocomplete: 'off', spellcheck: false, placeholder: 'github_pat_…', 'aria-label': 'Jeton GitHub' });
  const bouton = h('button', {
    class: 'bouton plein-largeur', style: { marginTop: '10px' },
    onclick: async () => {
      bouton.disabled = true;
      try {
        const info = await connecter(entree.value);
        // GitHub ne laisse pas une page web lire la date d'expiration : on retient la durée prévue par le lien (366 jours).
        const fin = info.expiration ? info.expiration.slice(0, 10) : plusJours(local().date, 366);
        if (!info.expiration) definirExpiration(new Date(`${fin}T12:00:00`).toISOString());
        modifierReglages((r) => { r.jeton_expiration = fin; });
        toast(`Appli reliée à ton dépôt privé. Jeton valable jusqu’au ${dateCourte(fin)}.`, 5000);
      } catch (e) {
        toast(e.message, 6000);
      } finally {
        bouton.disabled = false;
      }
    },
  }, icone('cle'), 'Relier l’appli');
  return h('div', { class: 'bloc' },
    etat.prive.erreur ? h('div', { class: 'encadre erreur' }, icone('alerte'), etat.prive.erreur) : null,
    h('p', { class: 'petit', style: { marginTop: 0 } }, 'Tes réglages, tes pleins et tes appareils sont gardés dans ton dépôt privé GitHub. L’appli y accède avec un jeton limité à ce seul dépôt, enregistré sur cet appareil uniquement.'),
    h('ol', { class: 'etapes' },
      h('li', {}, h('div', {}, h('a', { href: URL_JETON, target: '_blank', rel: 'noopener' }, 'Crée le jeton sur GitHub'), '. Le nom, la durée et la permission « Contents : Read and write » sont déjà remplis. Dans « Repository access », choisis « Only select repositories », puis ', h('strong', {}, DEPOT.prive), '. Touche « Generate token », puis copie-le.')),
      h('li', {}, h('div', { style: { flex: 1 } }, 'Colle-le ici :', entree, bouton))));
}

function sectionNotifications(rendre) {
  const ios = estIos();
  if (!pushPossible() || (ios && !estInstallee())) {
    return h('div', { class: 'encadre info' }, icone('partager'), h('div', {},
      ios ? [h('strong', {}, 'Sur iPhone, installe d’abord l’appli. '), 'Dans Safari, touche Partager, puis « Sur l’écran d’accueil ». Ouvre ensuite Plein Pilote depuis son icône et reviens ici (iOS 16.4 ou plus récent).']
        : 'Ce navigateur ne reçoit pas les notifications web. Essaie Edge, Chrome ou Firefox.'));
  }
  if (!etat.prive.connecte) return h('div', { class: 'encadre' }, icone('info'), 'Relie d’abord l’appli à ton dépôt privé : c’est là que le programme d’alertes trouve tes appareils.');
  const moi = appareil();
  const perm = permission();
  const inscrit = etat.prive.abonnements.find((a) => a.id === moi.id);
  const actif = inscrit && inscrit.actif !== false && perm === 'granted';
  const nom = h('input', { type: 'text', value: moi.nom, maxlength: 24, 'aria-label': 'Nom de cet appareil', onchange: async (e) => {
    const a = renommerAppareil(e.target.value);
    if (inscrit) { try { await modifierAbonnement(a.id, { nom: a.nom }); } catch (err) { toast(err.message); } }
  } });
  const btnActiver = h('button', {
    class: 'bouton plein-largeur',
    onclick: () => {
      btnActiver.disabled = true;
      demanderEtAbonner() // la demande d'autorisation part dans le geste même
        .then((abo) => enregistrerAbonnement(abo))
        .then(() => toast('Notifications activées sur cet appareil.'))
        .catch((e) => toast(e.message, 7000))
        .finally(() => { btnActiver.disabled = false; rendre(); });
    },
  }, icone('cloche'), 'Activer les notifications ici');
  const autres = etat.prive.abonnements.filter((a) => a.id !== moi.id);
  return [
    h('div', { class: 'liste' },
      champ('Cet appareil', null, nom),
      h('div', { class: 'champ' }, h('div', { class: 'etiquette' }, 'État',
        h('span', { class: 'aide' }, perm === 'denied' ? 'Refusées : réactive-les dans les réglages de l’appareil, rubrique Notifications.' : actif ? `Activées depuis le ${dateCourte(inscrit.ajoute)}.` : 'Désactivées.')),
      h('span', { class: `puce ${actif ? 'ok' : perm === 'denied' ? 'erreur' : ''}` }, actif ? 'activées' : perm === 'denied' ? 'refusées' : 'désactivées')),
      actif ? h('div', { class: 'champ' },
        h('button', { class: 'lien', onclick: async () => {
          try { await envoyerEssai(); toast('Essai demandé : la notification arrive d’ici une à deux minutes.', 5000); } catch (e) { toast(e.message, 6000); }
        } }, 'Envoyer un essai'),
        h('button', { class: 'lien', style: { color: 'var(--danger)' }, onclick: async () => {
          try { await desabonner(); await enregistrerAbonnement(null); toast('Notifications désactivées sur cet appareil.'); } catch (e) { toast(e.message); }
        } }, 'Désactiver')) : null),
    actif ? null : h('div', { style: { marginBottom: '12px' } }, btnActiver),
    autres.length ? h('div', { class: 'liste' }, ...autres.map((a) => champ(a.nom, `Ajouté le ${dateCourte(a.ajoute)}${a.echec ? ` · envois en échec depuis le ${dateCourte(a.echec)}` : ''}`,
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
        interrupteur(a.actif !== false, async (oui) => { try { await modifierAbonnement(a.id, { actif: oui }); } catch (e) { toast(e.message); } }, `Notifications sur ${a.nom}`),
        h('button', { class: 'fermer', style: { border: 0, background: 'var(--carte-2)', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', color: 'var(--texte-2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }, 'aria-label': `Retirer ${a.nom}`,
          onclick: async () => { try { await modifierAbonnement(a.id, { supprime: true }); toast(`${a.nom} retiré.`); } catch (e) { toast(e.message); } } }, icone('poubelle')))))) : null,
    derniersEnvois(),
  ];
}

/** Les 5 dernières notifications envoyées par le programme d'alertes (essais compris). */
function derniersEnvois() {
  const envois = [...(etat.prive.journal?.envois ?? []), ...(etat.prive.essais?.envois ?? [])]
    .filter((n) => n?.quand)
    .sort((a, b) => b.quand.localeCompare(a.quand))
    .slice(0, 5);
  if (!envois.length) return h('p', { class: 'tres-discret', style: { margin: '0 6px 12px' } }, 'Aucune notification envoyée pour l’instant.');
  const quand = (iso) => {
    const l = local(new Date(iso));
    const auj = local().date;
    return `${l.date === auj ? 'Aujourd’hui' : F.date(l.date, { jour: true })} à ${F.heure(l.heure)}`;
  };
  return [
    h('div', { class: 'tres-discret', style: { margin: '4px 6px 6px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' } }, 'Dernières notifications'),
    h('div', { class: 'liste' }, ...envois.map((n) => champ(n.titre,
      `${quand(n.quand)} · ${n.appareils ? `reçue par ${n.recus ?? 0} appareil${(n.recus ?? 0) > 1 ? 's' : ''} sur ${n.appareils}` : 'aucun appareil abonné'}${n.erreurs?.length ? ` · ${n.erreurs[0]}` : ''}`,
      null))),
  ];
}

export function creerVueReglages(racine) {
  const contenu = h('div', { class: 'contenu' });
  racine.append(contenu);
  const rendre = () => {
    const r = etat.reglages;
    const maj = (fn) => modifierReglages(fn);
    const bannieres = (etat.public?.bannieres ?? []).slice(0, 24).map((b) => b.nom);
    for (const b of r.bannieres_exclues) if (!bannieres.includes(b)) bannieres.push(b);
    const jours = h('div', { class: 'jours', role: 'group', 'aria-label': 'Jours actifs' }, ...JOURS_COURTS.map(([n, lettre, nom]) => {
      const b = h('button', { type: 'button', 'aria-pressed': String(r.jours_actifs.includes(n)), 'aria-label': nom, title: nom }, lettre);
      b.addEventListener('click', () => maj((x) => { x.jours_actifs = x.jours_actifs.includes(n) ? x.jours_actifs.filter((j) => j !== n) : [...x.jours_actifs, n]; }));
      return b;
    }));
    const pleins = [...etat.prive.pleins].reverse().slice(0, 5);
    remplacer(contenu,
      h('header', { class: 'entete' }, h('div', {}, h('h1', {}, 'Réglages'))),

      h('h2', { class: 'section' }, 'Écran d’accueil'), sectionAccueil(),
      h('h2', { class: 'section' }, 'Dépôt privé'), sectionDepot(rendre),
      h('h2', { class: 'section' }, 'Notifications'), sectionNotifications(rendre),

      h('h2', { class: 'section' }, 'Conseil du jour'),
      h('div', { class: 'liste' },
        champ('Heure du conseil', 'Par quarts d’heure, entre 14 h et 22 h.', select(HEURES.map((x) => [x, F.heure(x)]), r.heure_conseil, (v) => maj((x) => { x.heure_conseil = v; }), 'Heure du conseil')),
        h('div', { class: 'champ', style: { flexWrap: 'wrap' } }, h('div', { class: 'etiquette' }, 'Jours actifs'), jours),
        champ('Seulement s’il y a quelque chose à faire', 'Sinon, un conseil chaque jour actif.', interrupteur(r.seulement_si_action, (v) => maj((x) => { x.seulement_si_action = v; }), 'Seulement s’il y a quelque chose à faire')),
        champ('Rappel du soir à 21 h', 'Quand le conseil du jour est « fais le plein ce soir ».', interrupteur(r.rappel_soir, (v) => maj((x) => { x.rappel_soir = v; }), 'Rappel du soir'))),

      h('h2', { class: 'section' }, 'Alertes'),
      h('div', { class: 'liste' },
        champ('Baisse en soirée', 'Une favorite baisse entre 17 h et 23 h, une fois par soir au plus.', interrupteur(r.alertes_baisse, (v) => maj((x) => { x.alertes_baisse = v; }), 'Baisse en soirée')),
        r.alertes_baisse ? champ('Seuil de baisse', null, select([2, 3, 4, 5, 6, 8, 10].map((n) => [n, `${n} ¢`]), r.seuil_baisse, (v) => maj((x) => { x.seuil_baisse = Number(v); }), 'Seuil de baisse')) : null,
        champ('Heures calmes', `Aucune notification de ${F.heure(r.heures_calmes.debut)} à ${F.heure(r.heures_calmes.fin)}.`, interrupteur(r.heures_calmes.actif, (v) => maj((x) => { x.heures_calmes.actif = v; }), 'Heures calmes')),
        r.heures_calmes.actif ? champ('De', null, select(['21:00', '22:00', '23:00', '00:00'].map((x) => [x, F.heure(x)]), r.heures_calmes.debut, (v) => maj((x) => { x.heures_calmes.debut = v; }), 'Début des heures calmes')) : null,
        r.heures_calmes.actif ? champ('À', null, select(['06:00', '07:00', '08:00', '09:00'].map((x) => [x, F.heure(x)]), r.heures_calmes.fin, (v) => maj((x) => { x.heures_calmes.fin = v; }), 'Fin des heures calmes')) : null),

      h('h2', { class: 'section' }, 'Carburant et véhicule'),
      h('div', { class: 'liste' },
        h('div', { class: 'champ' }, h('div', { class: 'etiquette' }, 'Carburant'), segments([['regulier', 'Régulier'], ['super', 'Super'], ['diesel', 'Diesel']], r.carburant, (v) => maj((x) => { x.carburant = v; }), 'Carburant')),
        champ('Taille du réservoir', 'Les litres d’un plein, pour calculer ton gain net.', h('span', {}, h('input', { type: 'number', inputmode: 'numeric', min: 20, max: 150, value: r.reservoir_litres, 'aria-label': 'Litres', onchange: (e) => maj((x) => { x.reservoir_litres = Math.min(150, Math.max(20, Number(e.target.value) || 50)); }) }), ' L')),
        champ('Consommation', 'Pour déduire l’essence du trajet en plus.', h('span', {}, h('input', { type: 'number', inputmode: 'decimal', step: 0.5, min: 3, max: 25, value: r.consommation, 'aria-label': 'Litres aux 100 km', onchange: (e) => maj((x) => { x.consommation = Math.min(25, Math.max(3, Number(e.target.value) || 9)); }) }), ' L/100 km')),
        champ('Pause après un plein', 'Les mesures exceptionnelles passent quand même.', select([0, 1, 2, 3, 4, 5, 7].map((n) => [n, n === 0 ? 'Aucune' : `${n} jour${n > 1 ? 's' : ''}`]), r.pause_jours, (v) => maj((x) => { x.pause_jours = Number(v); }), 'Pause après un plein'))),

      h('h2', { class: 'section' }, 'Bannières à exclure'),
      h('div', { class: 'liste' },
        h('div', { class: 'puces-choix' }, ...bannieres.map((b) => {
          const exclue = r.bannieres_exclues.includes(b);
          const btn = h('button', { type: 'button', 'aria-pressed': String(exclue) }, b);
          btn.addEventListener('click', () => maj((x) => { x.bannieres_exclues = exclue ? x.bannieres_exclues.filter((y) => y !== b) : [...x.bannieres_exclues, b]; }));
          return btn;
        })),
        h('div', { class: 'champ tres-discret' }, 'Une bannière barrée n’est jamais conseillée (Costco si tu n’es pas membre, par exemple).')),

      h('h2', { class: 'section' }, 'Mes pleins'),
      pleins.length
        ? h('div', { class: 'liste' }, ...pleins.map((p) => h('div', { class: 'ligne' },
          h('div', { class: 'corps' }, h('div', { class: 'titre' }, p.station ?? 'Station non précisée'), h('div', { class: 'detail' }, `${F.date(p.date)}${p.litres ? ` · ${F.nombre(p.litres)} L` : ''}`)),
          h('div', { class: 'fin nombre', style: { fontWeight: 700 } }, F.prix(p.prix)))))
        : h('p', { class: 'tres-discret', style: { margin: '0 6px' } }, 'Aucun plein noté. Touche « J’ai fait le plein » sur l’accueil après chaque plein : le suivi des économies s’appuiera dessus.'),

      h('h2', { class: 'section' }, 'À propos'),
      h('div', { class: 'liste' },
        champ('Prix relevés', etat.public?.collecte ? `Dernier relevé ${F.depuis(etat.public.collecte)}${etat.public.source === 'regie' ? ', lu directement à la Régie' : ''}.` : null, h('button', { class: 'bouton petit neutre', onclick: async () => { await rafraichir(); toast('Données actualisées.'); } }, icone('actualiser'), 'Actualiser')),
        champ('Version', null, h('span', { class: 'discret' }, VERSION))),
      h('p', { class: 'pied' }, 'Prix : Régie de l’énergie du Québec (données publiques). Prévisions : GasWizard. Prix réaliste : CAA-Québec, pour usage personnel. Carte et recherche : © contributeurs OpenStreetMap.'));
  };
  ecouter((quoi) => { if (quoi !== 'horloge' && quoi !== 'position') rendre(); });
  rendre();
  return { montrer: rendre };
}

/** À chaque ouverture : l'abonnement de cet appareil est-il toujours enregistré ? */
export async function verifierAbonnement() {
  if (!etat.prive.connecte || !etat.prive.charge || permission() !== 'granted') return;
  const actuel = await abonnementActuel().catch(() => null);
  const moi = appareil();
  const inscrit = etat.prive.abonnements.find((a) => a.id === moi.id);
  if (actuel && (!inscrit || inscrit.endpoint !== actuel.endpoint)) {
    await enregistrerAbonnement(actuel, inscrit?.actif ?? true).catch(() => {});
  }
}
