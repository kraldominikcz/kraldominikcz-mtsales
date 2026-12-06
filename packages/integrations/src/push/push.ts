import webpush from 'web-push';

/** Web Push (VAPID) – vyměnitelný adaptér. Obsah zprávy bez osobních údajů (ARCHITECTURE 6). */
export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushMessage {
  title: string;
  body: string;
  /** Cesta v aplikaci, kterou otevře klepnutí na upozornění. */
  url: string;
  /** Upozornění se stejným tagem se v systému nahradí (např. „digest“). */
  tag?: string;
}

export type PushResult = 'sent' | 'gone' | 'failed';

export interface PushSender {
  readonly configured: boolean;
  readonly publicKey: string | null;
  send(target: PushTarget, message: PushMessage): Promise<PushResult>;
}

export interface VapidOptions {
  publicKey: string;
  privateKey: string;
  /** Kontakt pro provozovatele push služeb, např. mailto:it@managetogether.cz */
  subject: string;
}

export class WebPushSender implements PushSender {
  readonly configured = true;
  readonly publicKey: string;
  private readonly fetch: typeof fetch;

  constructor(
    private readonly vapid: VapidOptions,
    fetchImpl?: typeof fetch,
  ) {
    this.publicKey = vapid.publicKey;
    this.fetch = fetchImpl ?? fetch;
  }

  async send(target: PushTarget, message: PushMessage): Promise<PushResult> {
    // web-push zašifruje obsah (aes128gcm) a podepíše VAPID; odešleme přes fetch (testovatelné, bez vlastního https).
    const req = webpush.generateRequestDetails(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify(message),
      { vapidDetails: this.vapid, TTL: 6 * 3600, urgency: 'normal' },
    );
    try {
      const res = await this.fetch(req.endpoint, {
        method: 'POST',
        headers: req.headers as Record<string, string>,
        body: new Uint8Array(req.body),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return 'sent';
      // 404/410 = odběr už neplatí (odinstalovaná aplikace, odvolané povolení) → smazat.
      return res.status === 404 || res.status === 410 ? 'gone' : 'failed';
    } catch {
      return 'failed';
    }
  }
}

/** Bez push (chybí klíče VAPID) – upozornění zůstanou v aplikaci a v e-mailu. */
export class NoopPushSender implements PushSender {
  readonly configured = false;
  readonly publicKey = null;
  async send(): Promise<PushResult> {
    return 'failed';
  }
}

export function generateVapidKeys(): { publicKey: string; privateKey: string } {
  return webpush.generateVAPIDKeys();
}
