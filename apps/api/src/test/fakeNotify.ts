import type { MailMessage, MailProvider, PushMessage, PushResult, PushSender, PushTarget } from '@mtsales/integrations';

/** Zachytává e-maily v testech. */
export class FakeMail implements MailProvider {
  readonly configured = true;
  sent: MailMessage[] = [];
  async send(message: MailMessage) {
    this.sent.push(message);
  }
}

/** Zachytává push v testech; `gone` = endpointy, které hlásí zrušený odběr. */
export class FakePush implements PushSender {
  readonly configured = true;
  readonly publicKey = 'BTestPublicKey';
  sent: { target: PushTarget; message: PushMessage }[] = [];
  gone = new Set<string>();
  async send(target: PushTarget, message: PushMessage): Promise<PushResult> {
    if (this.gone.has(target.endpoint)) return 'gone';
    this.sent.push({ target, message });
    return 'sent';
  }
}
