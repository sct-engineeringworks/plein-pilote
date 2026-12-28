// Petits outils d'interface : éléments, icônes, feuilles, messages.
export function h(tag, attrs, ...enfants) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  ajouter(el, enfants);
  return el;
}
/** Espaces insécables de la typographie française : « guillemets », deux-points, unités. */
export function typo(texte) {
  return String(texte)
    .replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»')
    .replace(/ ([:;!?])/g, '\u00a0$1')
    .replace(/(\d) (¢|\$|km|L\b|L\/|m\b|h\b|%|jours?\b|min\b|stations?\b)/g, '$1\u00a0$2')
    .replace(/(\d) h (\d)/g, '$1\u00a0h\u00a0$2');
}
function ajouter(el, enfants) {
  for (const e of enfants.flat(Infinity)) {
    if (e === null || e === undefined || e === false) continue;
    el.append(e instanceof Node ? e : document.createTextNode(typo(e)));
  }
}
export function remplacer(el, ...enfants) {
  el.replaceChildren();
  ajouter(el, enfants);
  return el;
}

const TRACES = {
  conseil: '<path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3.5 21h13M8 8h4"/><path d="M15 9.5h1.5a2 2 0 0 1 2 2V16a1.5 1.5 0 0 0 3 0V8.5L18.5 5.5"/>',
  carte: '<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4z"/><path d="M9 4v14M15 6v14"/>',
  etoile: '<path d="m12 3.2 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17.2l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  calendrier: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  reglages: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>',
  viser: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22"/>',
  chercher: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  fermer: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  poubelle: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  coche: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  cloche: '<path d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
  naviguer: '<path d="M3.5 11 20.5 3.5 13 20.5l-2-7.5z"/>',
  crayon: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.6v.4"/>',
  alerte: '<path d="M10.3 4.2 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z"/><path d="M12 10v4M12 17.2v.3"/>',
  maison: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  droite: '<path d="m9 6 6 6-6 6"/>',
  horloge: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  goutte: '<path d="M12 3.5s6 6.4 6 10.8a6 6 0 0 1-12 0c0-4.4 6-10.8 6-10.8z"/>',
  cercle: '<circle cx="12" cy="12" r="8.5" stroke-dasharray="3 3"/><circle cx="12" cy="12" r="1.6"/>',
  calques: '<path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 13 9 5 9-5"/>',
  actualiser: '<path d="M20 12a8 8 0 1 1-2.4-5.7L20 8.5"/><path d="M20 3.5v5h-5"/>',
  cle: '<circle cx="8" cy="14" r="4"/><path d="m11 11 9-9M17 5l2.5 2.5M14.5 7.5 17 10"/>',
  bas: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  haut: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  partager: '<path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
  graphique: '<path d="M4 4v16h16"/><path d="m7 14 4-4 3 3 5-6"/>',
  lien: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
};
export function icone(nom, { plein = false } = {}) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', plein ? 'currentColor' : 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.9');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = TRACES[nom] ?? '';
  return svg;
}

let toastEl = null;
let toastMinuterie = null;
export function toast(message, duree = 3200) {
  if (!toastEl) {
    toastEl = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastEl);
  }
  toastEl.textContent = typo(message);
  requestAnimationFrame(() => toastEl.classList.add('visible'));
  clearTimeout(toastMinuterie);
  toastMinuterie = setTimeout(() => toastEl.classList.remove('visible'), duree);
}

/** Feuille glissante en bas d'écran (fenêtre centrée sur ordinateur). */
export function feuille({ titre, sous = null, contenu, surFermeture = null }) {
  const voile = h('div', { class: 'voile' });
  const corps = h('div', { class: 'corps-feuille' });
  const btnFermer = h('button', { class: 'fermer', 'aria-label': 'Fermer' }, icone('fermer'));
  const el = h('div', { class: 'feuille', role: 'dialog', 'aria-modal': 'true', 'aria-label': titre },
    h('div', { class: 'poignee' }),
    h('div', { class: 'tete' }, h('div', {}, h('h3', {}, titre), sous ? h('div', { class: 'sous' }, sous) : null), btnFermer),
    corps);
  remplacer(corps, typeof contenu === 'function' ? contenu() : contenu);
  document.body.append(voile, el);
  requestAnimationFrame(() => { voile.classList.add('ouvert'); el.classList.add('ouvert'); });
  let ferme = false;
  const fermer = () => {
    if (ferme) return;
    ferme = true;
    voile.classList.remove('ouvert');
    el.classList.remove('ouvert');
    setTimeout(() => { voile.remove(); el.remove(); }, 300);
    document.removeEventListener('keydown', echap);
    surFermeture?.();
  };
  const echap = (e) => { if (e.key === 'Escape') fermer(); };
  voile.addEventListener('click', fermer);
  btnFermer.addEventListener('click', fermer);
  document.addEventListener('keydown', echap);
  // Glisser vers le bas pour fermer
  let y0 = null;
  el.addEventListener('touchstart', (e) => { y0 = el.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (y0 === null) return;
    const dy = e.touches[0].clientY - y0;
    if (dy > 0) el.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (y0 === null) return;
    const dy = e.changedTouches[0].clientY - y0;
    el.style.transform = '';
    if (dy > 90) fermer();
    y0 = null;
  });
  return { el, corps, fermer, maj: (c) => remplacer(corps, c) };
}

export function interrupteur(coche, surChange, etiquette) {
  const input = h('input', { type: 'checkbox', checked: !!coche, 'aria-label': etiquette, onchange: (e) => surChange(e.target.checked) });
  return h('span', { class: 'interrupteur' }, input, h('span'));
}

export function segments(options, valeur, surChange, etiquette = '') {
  const boite = h('div', { class: 'segments', role: 'group', 'aria-label': etiquette });
  for (const [val, lib] of options) {
    const bouton = h('button', { type: 'button', 'aria-pressed': String(val === valeur) }, lib);
    bouton.addEventListener('click', () => {
      for (const b of boite.children) b.setAttribute('aria-pressed', String(b === bouton));
      surChange(val);
    });
    boite.append(bouton);
  }
  return boite;
}

export function anti_rebond(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

export const estIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const estInstallee = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
