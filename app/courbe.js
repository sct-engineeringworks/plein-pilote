// Courbe des prix sur 7 jours (fonction en escalier), en SVG.
import { local } from '../moteur/temps.mjs';
import { prixA } from './donnees.js';
import * as F from '../moteur/format.mjs';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

export function courbe(serie, indice, maintenant = Date.now()) {
  const fin = Math.floor(maintenant / 6e4);
  const debut = fin - 7 * 1440;
  const points = (serie ?? []).filter((p) => p[indice + 1] !== null && p[indice + 1] !== undefined);
  if (!points.length || fin - Math.max(points[0][0], debut) < 6 * 60) return null;
  const v0 = prixA(points, debut, indice) ?? points[0][indice + 1];
  const t0 = points[0][0] > debut ? points[0][0] : debut;
  const etapes = [[t0, v0], ...points.filter((p) => p[0] > t0).map((p) => [p[0], p[indice + 1]]), [fin, prixA(points, fin, indice)]];
  const valeurs = etapes.map((e) => e[1]);
  let min = Math.min(...valeurs);
  let max = Math.max(...valeurs);
  if (max - min < 4) { const m = (max + min) / 2; min = m - 2; max = m + 2; }
  const L = 320; const H = 120; const g = 30; const d = 6; const hautMarge = 10; const basMarge = 18;
  const x = (t) => g + ((t - debut) / (fin - debut)) * (L - g - d);
  const y = (v) => hautMarge + (1 - (v - min) / (max - min)) * (H - hautMarge - basMarge);
  let trace = `M${x(etapes[0][0]).toFixed(1)},${y(etapes[0][1]).toFixed(1)}`;
  for (let i = 1; i < etapes.length; i++) trace += ` H${x(etapes[i][0]).toFixed(1)} V${y(etapes[i][1]).toFixed(1)}`;
  const svg = el('svg', { viewBox: `0 0 ${L} ${H}`, class: 'courbe', role: 'img', 'aria-label': `Prix sur 7 jours, de ${F.prix(min)} à ${F.prix(max)}` });
  // Repères : minuits de Montréal
  const minuit = fin - local(new Date(maintenant)).minutes;
  for (let k = 0; k <= 7; k++) {
    const t = minuit - k * 1440;
    if (t < debut) break;
    svg.append(el('line', { x1: x(t), x2: x(t), y1: hautMarge, y2: H - basMarge, class: 'axe', 'stroke-dasharray': '2 3' }));
    const jour = local(new Date((t + 720) * 6e4)).jour;
    if (t + 720 <= fin) {
      const txt = el('text', { x: x(t + 720), y: H - 4, 'text-anchor': 'middle' });
      txt.textContent = F.JOURS[jour].slice(0, 3);
      svg.append(txt);
    }
  }
  for (const v of [min, max]) {
    const txt = el('text', { x: 2, y: y(v) + 3 });
    txt.textContent = F.nombre(v);
    svg.append(txt);
  }
  svg.append(el('path', { d: `${trace} V${H - basMarge} H${x(etapes[0][0]).toFixed(1)} Z`, class: 'aire' }));
  svg.append(el('path', { d: trace, class: 'trace' }));
  const dernier = etapes.at(-1);
  svg.append(el('circle', { cx: x(dernier[0]), cy: y(dernier[1]), r: 3.5, fill: 'var(--primaire)' }));
  return svg;
}
