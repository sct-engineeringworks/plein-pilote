// Accès au dépôt privé (réglages, pleins, lectures) avec le jeton gardé sur l'appareil.
import { DEPOT } from './config.js';

const API = 'https://api.github.com';

function versBase64(texte) {
  const octets = new TextEncoder().encode(texte);
  let bin = '';
  for (let i = 0; i < octets.length; i += 0x8000) bin += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return btoa(bin);
}
function depuisBase64(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export class ErreurGitHub extends Error {
  constructor(message, statut) {
    super(message);
    this.statut = statut;
  }
}

export function depotPrive(jeton) {
  const base = `${API}/repos/${DEPOT.proprietaire}/${DEPOT.prive}`;
  const entetes = { Authorization: `Bearer ${jeton}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };

  async function appel(chemin, options = {}) {
    let rep;
    try {
      rep = await fetch(`${base}${chemin}`, { ...options, headers: { ...entetes, ...(options.headers ?? {}) }, cache: 'no-store' });
    } catch {
      throw new ErreurGitHub('GitHub ne répond pas : vérifie ta connexion.', 0);
    }
    if (rep.status === 401) throw new ErreurGitHub('Jeton refusé ou expiré.', 401);
    if (rep.status === 403 || rep.status === 429) {
      const texte = await rep.text();
      throw new ErreurGitHub(/rate limit/i.test(texte) ? 'Limite de GitHub atteinte : réessaie dans une heure.' : 'Ce jeton n’a pas les droits nécessaires sur le dépôt privé.', rep.status);
    }
    return rep;
  }

  return {
    async verifier() {
      const rep = await appel('');
      if (rep.status === 404) throw new ErreurGitHub('Dépôt introuvable avec ce jeton : il doit donner accès à plein-pilote-prive.', 404);
      if (!rep.ok) throw new ErreurGitHub(`GitHub répond ${rep.status}.`, rep.status);
      const info = await rep.json();
      const brut = rep.headers.get('github-authentication-token-expiration');
      let expiration = null;
      if (brut) {
        const d = new Date(brut.replace(' UTC', 'Z').replace(' ', 'T'));
        if (!Number.isNaN(d.getTime())) expiration = d.toISOString();
      }
      return { ecriture: !!info.permissions?.push, expiration };
    },
    async lire(chemin) {
      const rep = await appel(`/contents/${chemin}?ref=${DEPOT.branche}`);
      if (rep.status === 404) return { donnees: null, sha: null };
      if (!rep.ok) throw new ErreurGitHub(`Lecture de ${chemin} impossible (${rep.status}).`, rep.status);
      const j = await rep.json();
      let texte = j.content ? depuisBase64(j.content) : null;
      if (texte === null || (j.size > 0 && !texte)) {
        const brut = await appel(`/contents/${chemin}?ref=${DEPOT.branche}`, { headers: { Accept: 'application/vnd.github.raw+json' } });
        texte = await brut.text();
      }
      return { donnees: texte ? JSON.parse(texte) : null, sha: j.sha };
    },
    async ecrire(chemin, donnees, sha, message) {
      const corps = { message, content: versBase64(JSON.stringify(donnees, null, 1) + '\n'), branch: DEPOT.branche };
      if (sha) corps.sha = sha;
      const rep = await appel(`/contents/${chemin}`, { method: 'PUT', body: JSON.stringify(corps) });
      if (rep.status === 409 || rep.status === 422) throw new ErreurGitHub('conflit', 409);
      if (!rep.ok) throw new ErreurGitHub(`Enregistrement de ${chemin} impossible (${rep.status}).`, rep.status);
      return (await rep.json()).content.sha;
    },
    async declencher(type, charge = {}) {
      const rep = await appel('/dispatches', { method: 'POST', body: JSON.stringify({ event_type: type, client_payload: charge }) });
      if (rep.status !== 204) throw new ErreurGitHub(`GitHub a refusé l’envoi (${rep.status}).`, rep.status);
    },
  };
}
