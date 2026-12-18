// Notifications push (app fermée) : abonnement du navigateur et envoi de la
// liste des rappels à venir au serveur (fonctions Vercel dans /api/push).
import type { TaskItem } from '@/types';
import { computeReminders, type ReminderOptions } from './reminders';

const SYNC_HORIZON_DAYS = 14;
const MAX_REMINDERS = 450;

export function isPushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** Sur iPhone, le push web n'existe que pour l'app installée sur l'écran d'accueil. */
export function needsHomeScreenInstall(): boolean {
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return isIOS && !standalone;
}

function base64UrlToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function getRegistration(): Promise<ServiceWorkerRegistration> {
  return withTimeout(
    navigator.serviceWorker.ready,
    8000,
    "Le service worker n'est pas actif. Ouvre l'app depuis son adresse en ligne (pas en mode développement)."
  );
}

async function postJson(url: string, data: unknown): Promise<Response> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null) as { error?: string } | null;
    throw new Error(err?.error ?? `Erreur serveur (${res.status})`);
  }
  return res;
}

export async function getPushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Demande la permission et abonne l'appareil. Lève une erreur lisible en cas d'échec. */
export async function enablePush(): Promise<PushSubscription> {
  if (needsHomeScreenInstall()) {
    throw new Error("Sur iPhone, installe d'abord l'app : Safari > Partager > « Sur l'écran d'accueil », puis ouvre-la depuis l'icône.");
  }
  if (!isPushSupported()) {
    throw new Error('Ce navigateur ne gère pas les notifications push.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notifications refusées. Autorise-les dans les réglages du navigateur ou du téléphone.');
  }

  const keyRes = await fetch('/planner-api/push/public-key');
  if (!keyRes.ok) {
    const err = await keyRes.json().catch(() => null) as { error?: string } | null;
    throw new Error(err?.error ?? 'Serveur de notifications injoignable.');
  }
  const { publicKey } = await keyRes.json() as { publicKey: string };
  const applicationServerKey = base64UrlToUint8Array(publicKey);

  const registration = await getRegistration();
  const existing = await registration.pushManager.getSubscription();
  if (existing) {
    const currentKey = existing.options.applicationServerKey;
    const sameKey = currentKey &&
      new Uint8Array(currentKey).every((b, i) => b === applicationServerKey[i]);
    if (sameKey) return existing;
    await existing.unsubscribe();
  }

  try {
    return await withTimeout(
      registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey }),
      20_000,
      'Le service de notifications du navigateur ne répond pas. Vérifie ta connexion et réessaie.'
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotAllowedError') {
      throw new Error("Le navigateur a refusé l'abonnement aux notifications. Vérifie les autorisations du site.");
    }
    throw err;
  }
}

export async function disablePush(): Promise<void> {
  const subscription = await getPushSubscription();
  if (!subscription) return;
  await postJson('/planner-api/push/unsubscribe', { endpoint: subscription.endpoint }).catch(() => undefined);
  await subscription.unsubscribe();
}

/** Envoie au serveur les rappels des 14 prochains jours (remplace la liste précédente). */
export async function syncPushReminders(tasks: TaskItem[], options: ReminderOptions): Promise<number> {
  const subscription = await getPushSubscription();
  if (!subscription) return 0;
  const now = Date.now();
  const reminders = computeReminders(tasks, now, now + SYNC_HORIZON_DAYS * 86_400_000, options)
    .slice(0, MAX_REMINDERS)
    .map(({ id, fireAt, title, body, url }) => ({ id, fireAt, title, body, url }));
  await postJson('/planner-api/push/sync', { subscription: subscription.toJSON(), reminders });
  return reminders.length;
}

export async function sendTestPush(): Promise<void> {
  const subscription = await getPushSubscription();
  if (!subscription) throw new Error("Les notifications push ne sont pas activées sur cet appareil.");
  await postJson('/planner-api/push/test', { subscription: subscription.toJSON() });
}
