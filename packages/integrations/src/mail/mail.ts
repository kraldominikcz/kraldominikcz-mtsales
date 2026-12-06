/**
 * Odesílání systémových e-mailů (přehledy, upozornění) – vyměnitelný adaptér (ARCHITECTURE 8).
 * Produkčně Microsoft Graph ze sdílené schránky `mtsales@<doména>`; dokud M365 není, jen záznam bez odeslání.
 */
export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface MailProvider {
  /** Je odesílání skutečně nastavené? (V aplikaci se podle toho ukáže upozornění.) */
  readonly configured: boolean;
  send(message: MailMessage): Promise<void>;
}

/** Bez odesílání: e-mail se zahodí (vývoj, test, dokud není M365). Do logu nic osobního nejde. */
export class NoopMailProvider implements MailProvider {
  readonly configured = false;
  sent = 0;
  async send(): Promise<void> {
    this.sent++;
  }
}

export interface GraphMailOptions {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  /** Odesílající schránka, např. mtsales@managetogether.cz (aplikační oprávnění Mail.Send omezené na ni). */
  from: string;
  fetchImpl?: typeof fetch;
}

export class MailSendError extends Error {
  constructor(readonly status: number) {
    super(`Odeslání e-mailu selhalo (HTTP ${status})`);
  }
}

/** Microsoft Graph `sendMail` s aplikačním přihlášením (client credentials). */
export class GraphMailProvider implements MailProvider {
  readonly configured = true;
  private token: { value: string; expiresAt: number } | null = null;
  private readonly fetch: typeof fetch;

  constructor(private readonly options: GraphMailOptions) {
    this.fetch = options.fetchImpl ?? fetch;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value;
    const body = new URLSearchParams({
      client_id: this.options.clientId,
      client_secret: this.options.clientSecret,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    });
    const res = await this.fetch(`https://login.microsoftonline.com/${encodeURIComponent(this.options.tenantId)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!res.ok) throw new MailSendError(res.status);
    const json = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
    return json.access_token;
  }

  async send(message: MailMessage): Promise<void> {
    const token = await this.accessToken();
    const res = await this.fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(this.options.from)}/sendMail`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        message: {
          subject: message.subject,
          body: { contentType: 'HTML', content: message.html },
          toRecipients: [{ emailAddress: { address: message.to } }],
        },
        saveToSentItems: false,
      }),
    });
    if (res.status !== 202) throw new MailSendError(res.status);
  }
}
