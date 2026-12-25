// Mise en forme à la québécoise : 162,9 ¢, 16 h 30, lundi 1er févr.
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juill.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

export function nombre(x, decimales = 1) {
  return Number(x).toFixed(decimales).replace('.', ',').replace('-', '−');
}

/** 162.9 -> « 162,9 ¢ » */
export function prix(x) {
  return x === null || x === undefined ? '—' : `${nombre(x)} ¢`;
}

/** Variation signée : « +3 ¢ », « −2,5 ¢ », « 0 ¢ ». */
export function ecart(x, unite = '¢') {
  if (x === null || x === undefined) return '';
  const v = Math.round(x * 10) / 10;
  const abs = Math.abs(v);
  const txt = nombre(abs, Number.isInteger(abs) ? 0 : 1);
  return v > 0 ? `+${txt} ${unite}` : v < 0 ? `−${txt} ${unite}` : `0 ${unite}`;
}

/** Valeur absolue arrondie : « 3 ¢ », « 2,5 ¢ ». */
export function cents(x) {
  const abs = Math.round(Math.abs(x) * 10) / 10;
  return `${nombre(abs, Number.isInteger(abs) ? 0 : 1)} ¢`;
}

/** « 16:30 » -> « 16 h 30 », « 21:00 » -> « 21 h », « 00:01 » -> « 0 h 01 ». */
export function heure(hhmm) {
  const [h, m] = String(hhmm).split(':');
  return m === '00' ? `${Number(h)} h` : `${Number(h)} h ${m}`;
}

/** « 2027-02-01 » -> « lundi 1er févr. » */
export function date(aaaammjj, { jour = true, annee = false } = {}) {
  const d = new Date(`${aaaammjj}T12:00:00Z`);
  const n = d.getUTCDate();
  let txt = `${n === 1 ? '1er' : n} ${MOIS[d.getUTCMonth()]}`;
  if (annee) txt += ` ${d.getUTCFullYear()}`;
  return jour ? `${JOURS[d.getUTCDay()]} ${txt}` : txt;
}

export function jourSemaine(aaaammjj) {
  return JOURS[new Date(`${aaaammjj}T12:00:00Z`).getUTCDay()];
}

/** « demain », « aujourd’hui », « jeudi », ou « lundi 1er févr. » au-delà d’une semaine. */
export function quand(cible, aujourdhui) {
  const n = Math.round((Date.parse(`${cible}T12:00:00Z`) - Date.parse(`${aujourdhui}T12:00:00Z`)) / 864e5);
  if (n === 0) return 'aujourd’hui';
  if (n === 1) return 'demain';
  if (n === -1) return 'hier';
  if (n > 1 && n < 7) return jourSemaine(cible);
  return date(cible);
}

export function km(x) {
  if (x === null || x === undefined || !Number.isFinite(x)) return '';
  if (x < 1) return `${Math.max(50, Math.round((x * 1000) / 50) * 50)} m`;
  return `${nombre(x, x < 10 ? 1 : 0)} km`;
}

export function dollars(x) {
  return `${nombre(x, 2)} $`;
}

/** Durée écoulée depuis un instant, en mots courts. */
export function depuis(instant, maintenant = new Date()) {
  const min = Math.round((new Date(maintenant) - new Date(instant)) / 6e4);
  if (!Number.isFinite(min)) return '';
  if (min < 1) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h${min % 60 && h < 3 ? ` ${String(min % 60).padStart(2, '0')}` : ''}`;
  const j = Math.floor(h / 24);
  return `il y a ${j} jour${j > 1 ? 's' : ''}`;
}
