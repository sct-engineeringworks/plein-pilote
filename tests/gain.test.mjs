import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculerConseil, reglagesComplets } from '../moteur/conseil.mjs';
import { pointDepart } from '../moteur/gain.mjs';
import { notifRappelSoir } from '../moteur/messages.mjs';

const st = (b, la, lo, r = 'Montréal') => ({ n: b, b, a: '1 rue X', v: 'Montréal', cp: 'H1A 1A1', r, la, lo, t: 1 });
// Départ en 45,60 / -73,60 ; 0,01 degré de latitude vaut environ 1,11 km.
const stations = {
  pres: st('Crevier', 45.61, -73.60),
  secteur: st('Harnois', 45.62, -73.60),
  dehors: st('Petro-Canada', 45.636, -73.60), // 4 km : hors du cercle de 3 km
  loin: st('Bélisle', 45.69, -73.60), // 10 km
  rive: st('Shell', 45.56, -73.60, 'Laval'), // 4,4 km à vol d'oiseau, mais de l'autre côté de l'eau
};
const p = (x) => [x, null, null, null, 0];
const prix = { pres: p(156.9), secteur: p(148.9), dehors: p(139.9), loin: p(139.5), rive: p(120.9) };
const maison = { id: 'c1', nom: 'Maison', lat: 45.60, lon: -73.60, rayon_km: 3 };
const reglages = { secteurs: { predefinis: [], cercles: [maison] } };
const conseil = (plus = {}) => calculerConseil({ maintenant: '2027-01-26T21:30:00Z', reglages, stations, prix, ...plus });

test('gain net : une station hors du cercle peut gagner, le trajet est déduit', () => {
  const c = conseil();
  assert.equal(c.station.cle, 'dehors');
  const g = c.station.gain;
  assert.equal(g.brut, 8.5);
  assert.ok(Math.abs(g.trajet - 2 * 0.026 * 111.19 * 1.3 * 0.09 * 1.399) < 0.02);
  assert.ok(Math.abs(g.net - (g.brut - g.trajet)) < 0.011);
  assert.equal(g.reference.cle, 'pres');
});

test('gain net : le prix le plus bas perd sa place si le trajet coûte trop', () => {
  const c = conseil();
  assert.deepEqual(c.autres.map((s) => s.cle), ['loin', 'secteur', 'pres']);
});

test('gain net : une station de l’autre rive ne compte que si elle est choisie', () => {
  assert.ok(![conseil().station, ...conseil().autres].some((s) => s.cle === 'rive'));
  assert.equal(conseil({ reglages: { ...reglages, favorites: ['rive'] } }).station.cle, 'rive');
});

test('gain net : la plus proche reste conseillée pour 1 $ ou moins', () => {
  const c = conseil({ prix: { ...prix, pres: p(141.0) } });
  assert.equal(c.station.cle, 'pres');
  assert.equal(c.station.gain.net, 0);
  assert.doesNotMatch(c.phrase_station, /gain net/);
});

test('gain net : moins de litres, moins de gain', () => {
  assert.ok(conseil({ reglages: { ...reglages, reservoir_litres: 20 } }).station.gain.net < conseil().station.gain.net);
});

test('départ : position, puis secteur choisi, puis premier cercle', () => {
  const r = { depart: 'c2', secteurs: { cercles: [maison, { ...maison, id: 'c2', nom: 'Travail' }] } };
  assert.equal(pointDepart(r).nom, 'Travail');
  assert.equal(pointDepart({ ...r, depart: 'disparu' }).nom, 'Maison');
  assert.equal(pointDepart(r, { lat: 45, lon: -73 }).type, 'position');
  assert.equal(pointDepart({ secteurs: { predefinis: ['laval'], cercles: [] } }), null);
});

test('texte : la notification parle du meilleur choix et du gain net', () => {
  const c = conseil();
  assert.match(c.phrase_station, /^Meilleur choix : Petro-Canada à Montréal, 139,9 ¢, à 4,0 km, environ \d,\d\d \$ de gain net sur 50 L\.$/);
  assert.equal(notifRappelSoir(c).corps, c.phrase_station);
});

test('accueil : valeur inconnue ramenée à la carte verte', () => {
  assert.equal(reglagesComplets({ accueil: 'courbe' }).accueil, 'courbe');
  assert.equal(reglagesComplets({ accueil: 'x' }).accueil, 'verte');
  assert.equal(reglagesComplets({}).accueil, 'verte');
});
