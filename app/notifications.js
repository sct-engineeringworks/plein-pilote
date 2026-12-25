// Abonnement aux notifications Web Push (iPhone : appli posée sur l'écran d'accueil, iOS 16.4+).
import { CLE_VAPID } from './config.js';

export function pushPossible() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}
export function permission() {
  return 'Notification' in window ? Notification.permission : 'indisponible';
}
function cleVersOctets(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** À appeler directement dans le gestionnaire du toucher : iOS l'exige pour la demande d'autorisation. */
export async function demanderEtAbonner() {
  const decision = await Notification.requestPermission();
  if (decision !== 'granted') {
    throw new Error(decision === 'denied'
      ? 'Notifications refusées. Pour les réactiver : Réglages de l’appareil > Notifications > Plein Pilote.'
      : 'Autorisation non accordée.');
  }
  const reg = await navigator.serviceWorker.ready;
  let abonnement = await reg.pushManager.getSubscription();
  if (!abonnement) abonnement = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cleVersOctets(CLE_VAPID) });
  return abonnement.toJSON();
}

export async function abonnementActuel() {
  if (!pushPossible()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  const abonnement = reg ? await reg.pushManager.getSubscription() : null;
  return abonnement ? abonnement.toJSON() : null;
}

export async function desabonner() {
  const reg = await navigator.serviceWorker.getRegistration();
  const abonnement = reg ? await reg.pushManager.getSubscription() : null;
  if (abonnement) await abonnement.unsubscribe();
}
