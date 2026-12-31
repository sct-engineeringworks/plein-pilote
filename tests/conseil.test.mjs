import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculerConseil, choisirStation, candidats, effetPompe, prochaineMesure, variationDepuisHier, REGLAGES_DEFAUT, etatPause, signalGasWizard } from '../moteur/conseil.mjs';
import { dansSecteur, secteurPredefini, SECTEURS } from '../moteur/secteurs.mjs';
import { notifConseil, notifMesure, notifRappelSoir } from '../moteur/messages.mjs';
import { local } from '../moteur/temps.mjs';
import * as F from '../moteur/format.mjs';

// Petit monde fictif : trois stations à Laval, une à Montréal, une hors ARTM.
const stations = {
  a: { n: 'A', b: 'Esso', a: '1 boul. A', v: 'Laval', cp: 'H7N 1A1', r: 'Laval', la: 45.56, lo: -73.72, t: 1 },
  b: { n: 'B', b: 'Costco', a: '2 boul. B', v: 'Laval', cp: 'H7P 1A1', r: 'Laval', la: 45.57, lo: -73.75, t: 1 },
  c: { n: 'C', b: 'Shell', a: '3 boul. C', v: 'Laval', cp: 'H7L 1A1', r: 'Laval', la: 45.61, lo: -73.80, t: 1 },
  d: { n: 'D', b: 'Ultramar', a: '4 rue D', v: 'Montréal', cp: 'H2H 1A1', r: 'Montréal', la: 45.53, lo: -73.58, t: 1 },
  e: { n: 'E', b: 'Petro-Canada', a: '5 rue E', v: 'Saint-Jean-sur-Richelieu', cp: 'J3B 1A1', r: 'Montérégie', la: 45.32, lo: -73.27, t: 0 },
};
const prix = {
  a: [150.9, 170.9, 190.9, null, 0],
  b: [146.9, 166.9, null, null, 0],
  c: [148.9, 168.9, 189.9, null, 0],
  d: [152.9, 172.9, 192.9, null, 0],
  e: [145.9, 165.9, 186.9, null, 0],
};
const reglages = { secteurs: { predefinis: ['laval'], cercles: [] }, favorites: ['d'] };
const jeudi1630 = '2027-01-28T21:30:00Z'; // jeudi 28 janvier 2027, 16 h 30 à Montréal
const mardi1630 = '2027-01-26T21:30:00Z';
const gw = (pour, variation) => ({ derniere: { pour, regulier: 150, precedent: 150 - variation, variation } });

test('formats québécois', () => {
  assert.equal(F.prix(162.9), '162,9 ¢');
  assert.equal(F.ecart(-5), '−5 ¢');
  assert.equal(F.ecart(2.5), '+2,5 ¢');
  assert.equal(F.heure('00:01'), '0 h 01');
  assert.equal(F.heure('21:00'), '21 h');
  assert.equal(F.date('2027-02-01'), 'lundi 1er févr.');
  assert.equal(F.quand('2027-01-29', '2027-01-28'), 'demain');
  assert.equal(F.km(0.42), '400 m');
  assert.equal(F.km(2.13), '2,1 km');
});

test('secteurs : code postal, ville et hors ARTM', () => {
  assert.ok(dansSecteur(secteurPredefini('laval'), stations.a));
  assert.ok(dansSecteur(secteurPredefini('mtl-centre'), stations.d));
  assert.ok(!dansSecteur(secteurPredefini('mtl-est'), stations.d));
  assert.ok(dansSecteur(secteurPredefini('hors-artm-sud'), stations.e));
  assert.ok(dansSecteur({ id: 'c1', nom: 'Maison', lat: 45.56, lon: -73.72, rayon_km: 1 }, stations.a));
  assert.equal(new Set(SECTEURS.map((s) => s.id)).size, SECTEURS.length);
});

test('candidats : secteurs + favorites, bannières exclues, stations hors secteur écartées', () => {
  const liste = candidats({ reglages: { ...reglages, bannieres_exclues: ['Costco'] }, stations, prix });
  assert.deepEqual(liste.map((c) => c.cle).sort(), ['a', 'c', 'd']);
});

test('station : la moins chère sans position', () => {
  const liste = candidats({ reglages, stations, prix });
  const { station } = choisirStation(liste, { reglages });
  assert.equal(station.cle, 'b');
  assert.equal(station.lieu.nom, 'Laval');
});

test('station : un détour ne vaut que s’il rapporte plus de 1 $ net', () => {
  const pres = { lat: 45.53, lon: -73.58 }; // à côté de la station D (152,9)
  const liste = candidats({ reglages, stations, prix });
  const { station } = choisirStation(liste, { reglages, position: pres });
  // B est à 6 ¢ de moins, mais à ~15 km : 50 L × 6 ¢ = 3 $ ; détour ≈ 39 km × 9 L/100 × 1,47 $ ≈ 5,2 $ -> non.
  assert.equal(station.cle, 'd');
  const liste2 = candidats({ reglages, stations, prix: { ...prix, b: [139.9, null, null, null, 0] } });
  const { station: s2 } = choisirStation(liste2, { reglages: { ...reglages, reservoir_litres: 60 }, position: pres });
  // 13 ¢ × 60 L = 7,80 $ moins ≈ 5 $ de détour -> oui.
  assert.equal(s2.cle, 'b');
  assert.ok(s2.gain.net > 1);
  assert.equal(s2.gain.reference.cle, 'd');
});

test('mesure : effet à la pompe avec TPS et TVQ', () => {
  assert.equal(effetPompe({ variation_taxe: -7 }), -8);
  assert.equal(effetPompe({ variation_taxe: 5 }), 5.7);
  const accise = { variation_taxe: 5, variations_taxe: { regulier: 5, super: 5, diesel: 2 } };
  assert.equal(effetPompe(accise, 'diesel'), 2.3);
  assert.equal(effetPompe(accise, 'super'), 5.7);
  assert.equal(effetPompe({ variation_taxe: -7 }, 'diesel'), -8);
});

test('règle 1 : baisse de taxe dans 3 jours -> mets le minimum, même en pause', () => {
  const mesures = [{ id: 'm1', date: '2027-01-30', heure: '00:01', variation_taxe: -7, resume: 'la taxe du Québec baisse' }];
  const c = calculerConseil({ maintenant: jeudi1630, reglages, stations, prix, mesures, gaswizard: gw('2027-01-29', 3), pleins: [{ date: '2027-01-27' }] });
  assert.equal(c.verdict, 'minimum');
  assert.match(c.raison, /Samedi à 0 h 01, la taxe du Québec baisse d’environ 8 ¢\/L/);
});

test('règle 1 : hausse de taxe demain -> plein ce soir ; annonce quelques jours avant', () => {
  const mesures = [{ id: 'm2', date: '2027-02-01', heure: '00:01', variation_taxe: 5, resume: 'l’accise fédérale augmente' }];
  const veille = calculerConseil({ maintenant: '2027-01-31T21:30:00Z', reglages, stations, prix, mesures, gaswizard: gw('2027-02-01', -3) });
  assert.equal(veille.verdict, 'plein');
  assert.equal(veille.regle, 'mesure');
  const avant = calculerConseil({ maintenant: mardi1630, reglages, stations, prix, mesures, gaswizard: gw('2027-01-27', 0) });
  assert.equal(avant.verdict, 'rien');
  assert.match(avant.annonce, /fais le plein le dimanche 31 janv\. au soir/);
});

test('pause après un plein, puis reprise', () => {
  const ici = local(mardi1630);
  assert.deepEqual(etatPause([{ date: '2027-01-25' }], { pause_jours: 3 }, ici), { depuis: '2027-01-25', reprise: '2027-01-28' });
  assert.equal(etatPause([{ date: '2027-01-22' }], { pause_jours: 3 }, ici), null);
  assert.equal(etatPause([{ date: '2027-01-25' }], { pause_jours: 3, pause_levee: '2027-01-25' }, ici), null);
  const c = calculerConseil({ maintenant: mardi1630, reglages, stations, prix, pleins: [{ date: '2027-01-25' }], gaswizard: gw('2027-01-27', 4) });
  assert.equal(c.verdict, 'pause');
});

test('règle 2 : GasWizard ±2 ¢', () => {
  assert.equal(calculerConseil({ maintenant: mardi1630, reglages, stations, prix, gaswizard: gw('2027-01-27', 2) }).verdict, 'plein');
  assert.equal(calculerConseil({ maintenant: mardi1630, reglages, stations, prix, gaswizard: gw('2027-01-27', -2.5) }).verdict, 'attendre');
  assert.equal(calculerConseil({ maintenant: mardi1630, reglages, stations, prix, gaswizard: gw('2027-01-27', 1) }).verdict, 'rien');
  // Une prévision pour aujourd'hui ne dit rien de demain.
  assert.equal(signalGasWizard(gw('2027-01-26', 4), local(mardi1630)).etat, 'en_attente');
});

test('règle 3 : CAA, prix affiché 5 ¢ au-dessus du réaliste -> attends si tu peux', () => {
  const caa = { derniere: { date_modif: '2027-01-26T08:00:00', regions: { Laval: { moyen: 160, realiste: 154 } } } };
  const c = calculerConseil({ maintenant: mardi1630, reglages, stations, prix, caa, gaswizard: gw('2027-01-27', 0) });
  assert.equal(c.verdict, 'attendre');
  assert.equal(c.titre, 'Attends si tu peux');
});

test('jeudi soir : aucun plein automatique sans prévision nette, plein si hausse prévue', () => {
  const c = calculerConseil({ maintenant: jeudi1630, reglages, stations, prix, gaswizard: gw('2027-01-29', 0.5) });
  assert.equal(c.verdict, 'rien');
  assert.equal(c.regle, 'aucune');
  assert.equal(calculerConseil({ maintenant: jeudi1630, reglages, stations, prix }).verdict, 'rien');
  const hausse = calculerConseil({ maintenant: jeudi1630, reglages, stations, prix, gaswizard: gw('2027-01-29', 3) });
  assert.equal(hausse.regle, 'gaswizard');
  assert.equal(hausse.heure_plein.texte, 'Le soir, entre 18 h et 22 h 30');
});

test('dimanche soir : aucun plein automatique sans prévision nette', () => {
  const c = calculerConseil({ maintenant: '2027-01-24T21:30:00Z', reglages, stations, prix, gaswizard: gw('2027-01-25', 0.5) });
  assert.equal(c.signaux.jour.nom, 'dimanche');
  assert.equal(c.verdict, 'rien');
  assert.equal(calculerConseil({ maintenant: '2027-01-24T21:30:00Z', reglages, stations, prix, gaswizard: gw('2027-01-25', 3) }).verdict, 'plein');
});

test('matin : avis d’éviter le plein, créneau du soir mesuré', () => {
  const base = { reglages, stations, prix, gaswizard: gw('2027-01-27', 3) };
  const matin = calculerConseil({ ...base, maintenant: '2027-01-26T13:00:00Z' });
  assert.match(matin.avis_matin, /Évite le matin, environ 7 ¢\/L plus cher que le soir/);
  assert.equal(matin.heure_plein.statut, 'mesurée');
  assert.equal(calculerConseil({ ...base, maintenant: mardi1630 }).avis_matin, null);
  assert.equal(calculerConseil({ ...base, maintenant: '2027-01-26T17:00:00Z' }).avis_matin, null); // midi
});

test('source indisponible : le conseil le dit et n’invente aucun prix', () => {
  const c = calculerConseil({ maintenant: mardi1630, reglages, stations, prix, collecte: '2027-01-26T15:00:00Z', gaswizard: { etat: { erreur: 'HTTP 503', echecs_depuis: '2027-01-26T17:00:00Z' } } });
  assert.equal(c.sources.gaswizard, 'erreur');
  assert.ok(c.alertes.some((a) => /GasWizard/.test(a)));
  assert.ok(c.alertes.some((a) => /pas été relevés depuis 6 h/.test(a)));
  const vide = calculerConseil({ maintenant: mardi1630, reglages: {}, stations, prix });
  assert.equal(vide.station, null);
});

test('textes des notifications', () => {
  const c = calculerConseil({ maintenant: mardi1630, reglages, stations, prix, gaswizard: gw('2027-01-27', 3) });
  assert.deepEqual(notifConseil(c), { type: 'conseil', titre: 'Fais le plein ce soir', corps: 'Hausse de 3 ¢ prévue demain (GasWizard). Ça vaut la peine même s’il te reste de l’essence. Moins cher dans Laval : 146,9 ¢.', tag: 'conseil-2027-01-26' });
  assert.match(notifRappelSoir(c).corps, /maintenant à 146,9 ¢, dans Laval/);
  const m = prochaineMesure([{ id: 'x', date: '2027-04-01', variation_taxe: 5, resume: 'l’accise fédérale augmente' }], local('2027-03-31T21:00:00Z'));
  assert.equal(notifMesure(m, '2027-03-31', { veille: true }).corps, 'Demain à 0 h 01, l’accise fédérale augmente d’environ 5,7 ¢/L. Fais le plein ce soir.');
});

test('conseil par défaut à 18 h', () => assert.equal(REGLAGES_DEFAUT.heure_conseil, '18:00'));

test('baisse prévue : attendre demain soir, pas plus', () => {
  const c = calculerConseil({ maintenant: mardi1630, reglages, stations, prix, gaswizard: gw('2027-01-27', -4) });
  assert.equal(c.titre, 'Attends demain soir');
  assert.match(c.raison, /Fais le plein demain soir, sans attendre plus longtemps/);
});

test('sans signal : aucune raison d’attendre ni de se presser', () => {
  for (const g of [gw('2027-01-27', 0), gw('2027-01-26', 0), null, { etat: { erreur: 'x', echecs_depuis: 'y' } }]) {
    assert.match(calculerConseil({ maintenant: mardi1630, reglages, stations, prix, gaswizard: g }).raison, /aucune raison d’attendre ni de te presser/);
  }
});

test('hausse déjà passée : signalée sans changer le verdict, et jamais par-dessus un vrai signal', () => {
  const hier = Date.parse(mardi1630) / 6e4 - 1440;
  // Hier à la même heure : 4 ¢ de moins ; un prix d’il y a 20 h ne doit pas servir de référence.
  const recent = Object.fromEntries(['a', 'b', 'c'].map((k) => [k, [[hier - 60, prix[k][0] - 4, null, null], [hier + 240, prix[k][0] - 9, null, null], [hier + 900, prix[k][0], null, null]]]));
  const base = { maintenant: mardi1630, collecte: mardi1630, reglages, stations, prix, recent };
  const c = calculerConseil({ ...base, gaswizard: gw('2027-01-27', 0) });
  assert.equal(c.signaux.depuis_hier, 4);
  assert.equal(c.verdict, 'rien');
  assert.match(c.raison, /La hausse d’environ 4 ¢ depuis hier est faite : attendre ne la fait généralement pas redescendre/);
  assert.match(calculerConseil({ ...base, gaswizard: gw('2027-01-27', -3) }).raison, /^Baisse de 3 ¢/);
  assert.doesNotMatch(calculerConseil({ ...base, collecte: '2027-01-26T15:00:00Z' }).raison, /hausse/, 'prix trop vieux');
  assert.equal(variationDepuisHier([{ cle: 'a', prix: 150 }], recent, mardi1630), null, 'trop peu de stations');
});
