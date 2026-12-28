// Prix moyen autour du point de départ : la journée en cours et la tendance des deux nuits précédentes.
import { candidats, INDICE, reglagesComplets, SEUILS_DEFAUT } from '../moteur/conseil.mjs';
import { pointDepart } from '../moteur/gain.mjs';
import { local } from '../moteur/temps.mjs';
import { prixA } from './donnees.js';

const PAS = 15; // minutes
const MIN_STATIONS = 3;

function moyenne(series, minute, indice) {
  let s = 0;
  let n = 0;
  for (const serie of series) {
    const v = prixA(serie, minute, indice);
    if (v !== null) { s += v; n += 1; }
  }
  return n >= MIN_STATIONS ? s / n : null;
}

/**
 * Rend { debut, minutes, points: [[minute du jour, prix]], suite: [[minute du jour, prix]], matin, maintenant, stations } ou null.
 * Les stations comparées sont les mêmes du début à la fin : sinon la moyenne bougerait sans que les prix changent.
 */
export function tendanceDuJour(pub, reglages, position = null, quand = new Date()) {
  if (!pub) return null;
  const r = reglagesComplets(reglages);
  const indice = INDICE[r.carburant];
  const depart = pointDepart(r, position);
  const cles = candidats({ reglages: r, stations: pub.stations, prix: pub.prix, depart }).map((c) => c.cle);
  const ici = local(quand);
  const fin = Math.floor(new Date(quand).getTime() / 6e4);
  const minuit = fin - ici.minutes;
  const debut = ici.minutes >= 8 * 60 ? 6 * 60 : 0;
  const series = cles.map((k) => pub.recent?.[k]).filter((s) => s && prixA(s, minuit + debut, indice) !== null);
  const maintenant = moyenne(series, fin, indice);
  if (maintenant === null) return null;
  const points = [];
  for (let m = debut; m < ici.minutes; m += PAS) points.push([m, moyenne(series, minuit + m, indice)]);
  points.push([ici.minutes, maintenant]);

  // Suite probable : variation moyenne, après la même heure, les deux jours précédents.
  const jours = [1, 2].map((k) => series.filter((s) => prixA(s, fin - k * 1440, indice) !== null)
    .length >= MIN_STATIONS ? { k, series: series.filter((s) => prixA(s, fin - k * 1440, indice) !== null) } : null).filter(Boolean);
  const suite = [];
  if (jours.length === 2 && ici.minutes < 1425) {
    suite.push([ici.minutes, maintenant]);
    for (let m = Math.ceil((ici.minutes + 1) / PAS) * PAS; m <= 1440; m += PAS) {
      const ecarts = jours.map((j) => moyenne(j.series, minuit + m - j.k * 1440, indice) - moyenne(j.series, fin - j.k * 1440, indice));
      suite.push([m, maintenant + (ecarts[0] + ecarts[1]) / 2]);
    }
  }
  const matin = ici.minutes >= 10 * 60 ? moyenne(series, minuit + 8 * 60, indice) : null;
  return { debut, minutes: ici.minutes, points, suite, matin, maintenant, stations: series.length, rayon: depart ? SEUILS_DEFAUT.rayon_recherche_km : null };
}
