import { describe, expect, it } from 'vitest';
import { GraphMailProvider, MailSendError } from './mail';

describe('Microsoft Graph e-mail', () => {
  it('získá token (client credentials) a pošle sendMail ze sdílené schránky', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.includes('/oauth2/')) return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }), { status: 200 });
      return new Response(null, { status: 202 });
    }) as unknown as typeof fetch;
    const mail = new GraphMailProvider({ tenantId: 't', clientId: 'c', clientSecret: 's', from: 'mtsales@example.test', fetchImpl });
    await mail.send({ to: 'anna@example.test', subject: 'Ranní přehled', html: '<p>Ahoj</p>', text: 'Ahoj' });
    await mail.send({ to: 'anna@example.test', subject: 'Druhý', html: '<p>2</p>', text: '2' });
    expect(calls.filter((c) => c.url.includes('/oauth2/'))).toHaveLength(1); // token se znovu použije
    const send = calls.at(-1)!;
    expect(send.url).toBe('https://graph.microsoft.com/v1.0/users/mtsales%40example.test/sendMail');
    expect((send.init.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect(JSON.parse(String(send.init.body)).message.toRecipients[0].emailAddress.address).toBe('anna@example.test');
  });

  it('chyba Graphu se nahlásí bez obsahu zprávy', async () => {
    const fetchImpl = (async (url: string) =>
      url.includes('/oauth2/') ? new Response(JSON.stringify({ access_token: 't', expires_in: 3600 }), { status: 200 }) : new Response(null, { status: 403 })) as unknown as typeof fetch;
    const mail = new GraphMailProvider({ tenantId: 't', clientId: 'c', clientSecret: 's', from: 'x@example.test', fetchImpl });
    await expect(mail.send({ to: 'a@example.test', subject: 's', html: '', text: '' })).rejects.toBeInstanceOf(MailSendError);
  });
});
