// Réglages fixes de l'appli.
export const VERSION = '1.0.3';
export const DEPOT = { proprietaire: 'sct-engineeringworks', public: 'plein-pilote', prive: 'plein-pilote-prive', branche: 'main' };
// Les prix viennent directement du dépôt public (frais à 5 minutes près) ; la copie servie avec l'appli sert de secours.
export const URL_DONNEES = `https://raw.githubusercontent.com/${DEPOT.proprietaire}/${DEPOT.public}/${DEPOT.branche}/donnees/`;
export const URL_DONNEES_SECOURS = new URL('../donnees/', import.meta.url).href;
export const CLE_VAPID = 'BHGjtD4hNTo6tHyBvWd8BxDnkj4Kkh42kxCeVGhh_RQ6bDK0nkPIeUa9RRnBiVAzLsSQVxjXp1G6tvkSzyIXn1M';
export const URL_JETON = `https://github.com/settings/personal-access-tokens/new?name=Plein%20Pilote&description=${encodeURIComponent('Appli Plein Pilote : lecture et écriture du dépôt privé')}&target_name=${DEPOT.proprietaire}&expires_in=366&contents=write`;
export const TUILES = { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' };
export const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
