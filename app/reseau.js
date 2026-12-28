// Réseau routier compact : téléchargé une fois, gardé sur l'appareil, lu sans bloquer le premier affichage.
import { lireReseau } from '../moteur/routes.mjs';

const BASE = new URL('../routes/', import.meta.url).href;

export async function chargerReseau() {
  if (typeof DecompressionStream === 'undefined') return null;
  const fiche = await fetch(`${BASE}reseau.json`);
  if (!fiche.ok) throw new Error(`reseau.json : HTTP ${fiche.status}`);
  const { empreinte } = await fiche.json();
  const rep = await fetch(`${BASE}reseau.bin.gz?v=${empreinte}`);
  if (!rep.ok) throw new Error(`reseau.bin.gz : HTTP ${rep.status}`);
  let octets = new Uint8Array(await rep.arrayBuffer());
  // Certains serveurs décompressent déjà le fichier en route.
  if (octets[0] === 0x1f && octets[1] === 0x8b) {
    octets = new Uint8Array(await new Response(new Blob([octets]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  }
  return lireReseau(octets);
}
