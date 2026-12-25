import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lirePrix, cleStation, lireStation, estArtm, distanceKm, villeDe } from '../moteur/stations.mjs';
import { local, plusJours, ecartJours } from '../moteur/temps.mjs';

test('lirePrix lit les formats de la Régie', () => {
  assert.equal(lirePrix('159.4¢'), 159.4);
  assert.equal(lirePrix('162,9 ¢'), 162.9);
  assert.equal(lirePrix('N/D'), null);
  assert.equal(lirePrix('2290.9¢'), null);
  assert.equal(lirePrix(null), null);
});

test('la clé ignore la casse, les accents et les espaces', () => {
  assert.equal(cleStation('230 av. Murdoch, Rouyn-Noranda', 'J9X 1E7'), cleStation('230 AV MURDOCH, ROUYN-NORANDA', 'j9x1e7'));
  assert.notEqual(cleStation('230 av. Murdoch, Rouyn-Noranda', 'J9X 1E7'), cleStation('232 av. Murdoch, Rouyn-Noranda', 'J9X 1E7'));
});

test('lireStation normalise une entité', () => {
  const s = lireStation({
    geometry: { type: 'Point', coordinates: [-73.7, 45.55] },
    properties: { Name: 'X', brand: 'Aucune', Status: 'En opération', Address: '1 boul. A, Laval', PostalCode: 'h7n 1a1', Region: 'Laval',
      Prices: [{ GasType: 'Régulier', Price: '139.9¢', IsAvailable: true }, { GasType: 'Diesel', Price: '199.9¢', IsAvailable: false }] },
  });
  assert.equal(s.banniere, '');
  assert.equal(s.ville, 'Laval');
  assert.equal(s.artm, true);
  assert.deepEqual(s.prix, { regulier: 139.9, super: null, diesel: null });
});

test('territoire de l’ARTM', () => {
  assert.equal(estArtm('Saint-Jean-sur-Richelieu', 'Montérégie'), false);
  assert.equal(estArtm('Beloeil', 'Montérégie'), true);
  assert.equal(estArtm('Saint-Jérôme', 'Laurentides'), true);
  assert.equal(estArtm('Lachute', 'Laurentides'), false);
});

test('outils de distance et de date', () => {
  assert.ok(Math.abs(distanceKm({ lat: 45.5017, lon: -73.5673 }, { lat: 45.5017, lon: -73.5673 })) < 1e-9);
  assert.ok(Math.abs(distanceKm({ lat: 45.5017, lon: -73.5673 }, { lat: 45.5579, lon: -73.7210 }) - 13.4) < 0.5);
  assert.equal(villeDe('12 rue A, Montréal'), 'Montréal');
  assert.equal(plusJours('2026-12-31', 1), '2027-01-01');
  assert.equal(ecartJours('2026-12-25', '2027-02-01'), 38);
  assert.equal(local('2026-12-25T21:30:00Z').heure, '16:30');
  assert.equal(local('2026-07-01T20:30:00Z').heure, '16:30');
});
