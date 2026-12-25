import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collecteAncienne, prixDepuisRegie, completerRecent } from '../moteur/regie.mjs';
import { cleStation } from '../moteur/stations.mjs';

// Fichier de la Régie fabriqué : n stations sur l'île (dans la zone) et une à Québec (hors zone).
function entite(i, { prix = 150, ville = 'Montréal', lat = 45.5 + i / 10000, lon = -73.6, statut = 'En opération' } = {}) {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [lon, lat] },
    properties: {
      Name: `Station ${i}`, brand: 'Essai', Status: statut, Address: `${i} rue Principale, ${ville}`, PostalCode: 'H2X 1A1', Region: 'Montréal',
      Prices: [
        { GasType: 'Régulier', Price: `${prix.toFixed(1)}¢`, IsAvailable: true },
        { GasType: 'Super', Price: `${(prix + 20).toFixed(1)}¢`, IsAvailable: true },
        { GasType: 'Diesel', Price: '199.9¢', IsAvailable: false },
      ],
    },
  };
}
function fichier(n = 600, modifier = () => ({})) {
  const features = Array.from({ length: n }, (_, i) => entite(i, modifier(i)));
  features.push(entite(9999, { ville: 'Québec', lat: 46.81, lon: -71.21 }));
  return { type: 'FeatureCollection', metadata: { generated_at: '2026-12-25T06:00:00Z' }, features };
}
const cle = (i, ville = 'Montréal') => cleStation(`${i} rue Principale, ${ville}`, 'H2X 1A1');

test('collecteAncienne : plus de 30 minutes, ou date inconnue', () => {
  const t = Date.parse('2026-12-25T12:00:00Z');
  assert.equal(collecteAncienne('2026-12-25T11:45:00Z', t), false);
  assert.equal(collecteAncienne('2026-12-25T11:29:00Z', t), true);
  assert.equal(collecteAncienne(null, t), true);
  assert.equal(collecteAncienne('n’importe quoi', t), true);
  assert.equal(collecteAncienne('2026-12-25T11:58:00Z', t, 1), true);
});

test('prixDepuisRegie : mêmes clés que la collecte, hors zone écarté', () => {
  const r = prixDepuisRegie(fichier());
  assert.equal(Object.keys(r.prix).length, 600);
  assert.deepEqual(r.prix[cle(0)], [150, 170, null, null, 0]);
  assert.equal(r.prix[cle(9999, 'Québec')], undefined);
  assert.equal(r.generation, '2026-12-25T06:00:00Z');
});

test('prixDepuisRegie : « depuis » gardé si le prix est le même, inconnu sinon', () => {
  const avant = { [cle(0)]: [150, 170, null, '2026-12-24T20:00:00Z', 0], [cle(1)]: [152, 172, null, '2026-12-24T20:00:00Z', 0] };
  const registre = { [cle(0)]: {}, [cle(1)]: {} };
  const r = prixDepuisRegie(fichier(), { avant, registre });
  assert.equal(r.prix[cle(0)][3], '2026-12-24T20:00:00Z');
  assert.equal(r.prix[cle(1)][0], 150);
  assert.equal(r.prix[cle(1)][3], null);
  assert.equal(r.variations, 599);
  assert.equal(Object.keys(r.nouvelles).length, 598);
  assert.equal(r.nouvelles[cle(2)].v, 'Montréal');
  assert.equal(r.nouvelles[cle(2)].t, 1);
});

test('prixDepuisRegie : station fermée et fichier invalide', () => {
  const r = prixDepuisRegie(fichier(600, (i) => (i === 3 ? { statut: 'Fermé temporairement' } : {})));
  assert.equal(r.prix[cle(3)][4], 1);
  assert.throws(() => prixDepuisRegie({ type: 'FeatureCollection', features: [] }), /format inattendu/);
  assert.throws(() => prixDepuisRegie(null), /format inattendu/);
});

test('completerRecent : un point seulement pour les prix qui ont changé', () => {
  const recent = { a: [[100, 150, 170, null]], b: [[100, 150, 170, null]] };
  const prix = { a: [150, 170, null, null, 0], b: [148, 168, null, null, 0], c: [160, 180, null, null, 0] };
  const r = completerRecent(recent, prix, 200);
  assert.equal(r.a.length, 1);
  assert.deepEqual(r.b.at(-1), [200, 148, 168, null]);
  assert.deepEqual(r.c, [[200, 160, 180, null]]);
  assert.equal(recent.b.length, 1);
});
