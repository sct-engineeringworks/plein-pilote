import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encoderReseau, lireReseau, trajets, accrocher, autourParRoute, SENS_UNIQUE, SANS_ACCES } from '../moteur/routes.mjs';
import { construire, regleVoie, lireAttributs } from '../outils/reseau.mjs';
import { calculerConseil } from '../moteur/conseil.mjs';

// Deux rives : la rue du bas (lat 45,60) et celle du haut (45,62), reliées par un pont à l'est (lon -73,56).
const P = { a: [4560000, -7360000], b: [4560000, -7358000], c: [4560000, -7356000], d: [4562000, -7356000], e: [4562000, -7360000] };
const reseau = (voies) => {
  const { noeuds, troncons } = construire(new Map(Object.entries(P)), voies);
  return lireReseau(encoderReseau(noeuds, troncons));
};
const rue = (ids, code = 8, sens = 0) => ({ ids: ids.split(''), code: code | (sens ? SENS_UNIQUE : 0), sens });
const deux = reseau([rue('abc'), rue('cd', 19 | SANS_ACCES), rue('de')]);
const st = (la, lo, r = 'Montréal') => ({ n: 'X', b: 'X', a: '1 rue X', v: 'Montréal', cp: 'H1A 1A1', r, la, lo, t: 1 });
const pres = (x, y, tol = 0.02) => assert.ok(Math.abs(x - y) < tol, `${x} au lieu de ${y}`);
const DEG_LON = 111.19493 * Math.cos((45.61 * Math.PI) / 180);

test('réseau : la distance fait le tour par le pont', () => {
  const s = { ici: st(45.6001, -73.58), face: st(45.6199, -73.60, 'Laval') };
  const t = trajets(deux, { lat: 45.6, lon: -73.6 }, s, ['ici', 'face']);
  pres(t.get('ici').aller, 0.02 * DEG_LON);
  pres(t.get('face').aller, 0.08 * DEG_LON + 0.02 * 111.19);
  pres(t.get('face').retour, t.get('face').aller);
});

test('réseau : les sens uniques comptent, l’aller et le retour diffèrent', () => {
  const r = reseau([rue('ab', 8, 1), rue('bcdea')]);
  const t = trajets(r, { lat: 45.6, lon: -73.5975 }, { s: st(45.6, -73.585) }, ['s']);
  pres(t.get('s').aller, 0.0125 * DEG_LON);
  assert.ok(t.get('s').retour > 7);
});

test('réseau : on ne part pas d’un pont ou d’une autoroute, ni de trop loin', () => {
  const p = accrocher(deux, { lat: 45.604, lon: -73.5601 });
  assert.ok(!(deux.code[p.e] & SANS_ACCES));
  assert.equal(accrocher(deux, { lat: 45.7, lon: -73.6 }), null);
  assert.equal(trajets(deux, { lat: 45.7, lon: -73.6 }, {}, []), null);
});

test('réseau : une impasse à sens unique est écartée', () => {
  const { noeuds } = construire(new Map(Object.entries(P)), [rue('abc'), rue('cd', 8, 1)]);
  assert.equal(noeuds.length, 2);
});

test('voies : péages et accès privés exclus, sens de circulation', () => {
  assert.equal(regleVoie({ highway: 'motorway', toll: 'yes' }), null);
  assert.equal(regleVoie({ highway: 'residential', access: 'private' }), null);
  assert.equal(regleVoie({ highway: 'service' }), null);
  assert.equal(regleVoie({ highway: 'motorway' }).sens, 1);
  assert.equal(regleVoie({ highway: 'residential', oneway: '-1' }).sens, -1);
  assert.equal(regleVoie({ highway: 'residential' }).sens, 0);
  assert.deepEqual(lireAttributs('name=Rue%20%%2c%B,highway=residential'), { name: 'Rue ,B', highway: 'residential' });
});

const prix = { ici: [150, null, null, null, 0], face: [120, null, null, null, 0] };
const stations = { ici: st(45.6, -73.58), face: st(45.62, -73.60, 'Laval') };
const reglages = { secteurs: { cercles: [{ id: 'c', nom: 'Maison', lat: 45.6, lon: -73.6, rayon_km: 1 }] } };

test('conseil : l’autre rive compte avec le réseau, et seulement avec lui', () => {
  const avec = calculerConseil({ maintenant: '2027-01-26T21:30:00Z', reglages, stations, prix, reseau: deux }).station;
  assert.equal(avec.cle, 'face');
  const km = 2 * (0.06 * DEG_LON + 0.02 * 111.19);
  pres(avec.gain.km, km, 0.06);
  pres(avec.gain.trajet, km * 0.09 * 1.2, 0.02);
  assert.equal(avec.gain.par_route, true);
  const sans = calculerConseil({ maintenant: '2027-01-26T21:30:00Z', reglages, stations, prix }).station;
  assert.equal(sans.cle, 'ici');
  assert.equal(sans.gain.par_route, false);
});

test('conseil : départ hors du réseau, retour à l’estimation à vol d’oiseau', () => {
  const loin = { secteurs: { cercles: [{ id: 'c', nom: 'Loin', lat: 45.65, lon: -73.6, rayon_km: 8 }] } };
  const s = calculerConseil({ maintenant: '2027-01-26T21:30:00Z', reglages: loin, stations, prix, reseau: deux }).station;
  assert.equal(s.gain.par_route, false);
});

test('portée : par la route, pas à vol d’oiseau', () => {
  assert.deepEqual([...autourParRoute(deux, { lat: 45.6, lon: -73.6 }, stations, 5)], ['ici']);
});
