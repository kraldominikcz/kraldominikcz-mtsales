/** Web push v prohlížeči (SPEC 6.4, ARCHITECTURE 6): zapnutí/vypnutí odběru pro toto zařízení. */

export type PushSupport = 'supported' | 'needs-install' | 'unsupported';

export const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function pushSupport(): PushSupport {
  const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (ok) return 'supported';
  // iPhone/iPad: push funguje jen u aplikace přidané na plochu (iOS 16.4+).
  if (isIos() && !isStandalone()) return 'needs-install';
  return 'unsupported';
}

/** Obecný popis zařízení (žádné osobní údaje) – aby šlo poznat, které odebrat. */
export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const device = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Mac/.test(ua)
          ? 'Mac'
          : /Windows/.test(ua)
            ? 'Windows'
            : 'Počítač';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return [device, isStandalone() ? 'aplikace' : browser].filter(Boolean).join(' – ');
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  return navigator.serviceWorker.register('/sw.js');
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== 'supported') return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

export class PushDeniedError extends Error {}

const toPayload = (sub: PushSubscription) => {
  const json = sub.toJSON();
  return { endpoint: sub.endpoint, keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' }, label: deviceLabel() };
};

function sameKey(sub: PushSubscription, vapidPublicKey: string): boolean {
  const key = sub.options.applicationServerKey;
  if (!key) return true;
  const a = new Uint8Array(key);
  const b = urlBase64ToUint8Array(vapidPublicKey);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/**
 * Stávající odběr tohoto prohlížeče (pro opětovné uložení na server, např. po přihlášení jiného uživatele).
 * Odběr k jinému klíči serveru (po výměně klíčů) je neplatný – zruší se.
 */
export async function existingSubscription(vapidPublicKey: string) {
  const sub = await currentSubscription();
  if (!sub) return null;
  if (!sameKey(sub, vapidPublicKey)) {
    await sub.unsubscribe();
    return null;
  }
  return toPayload(sub);
}

/** Prohlížeč se někdy nedovolá své push služby (Apple/Google) a čekal by donekonečna. */
const SUBSCRIBE_TIMEOUT_MS = 20_000;
const withTimeout = <T>(p: Promise<T>) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('push timeout')), SUBSCRIBE_TIMEOUT_MS))]);

/** Požádá o povolení a vytvoří odběr. Vrací data pro server. */
export async function enablePush(vapidPublicKey: string) {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new PushDeniedError();
  const reg = await withTimeout(registration().then(() => navigator.serviceWorker.ready));
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await withTimeout(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) })));
  return toPayload(sub);
}

/** Zruší odběr v prohlížeči; vrací endpoint pro server. */
export async function disablePush(): Promise<string | null> {
  const sub = await currentSubscription();
  if (!sub) return null;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  return endpoint;
}

// ---------------------------------------------------------------- instalace (Chrome, Android, Edge)

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let installEvent: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

export function captureInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e as BeforeInstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    listeners.forEach((l) => l());
  });
}

export const installPrompt = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  available: () => installEvent !== null,
  async show() {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    installEvent = null;
    listeners.forEach((l) => l());
  },
};
