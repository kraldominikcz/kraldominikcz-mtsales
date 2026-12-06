import { createECDH, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateVapidKeys, WebPushSender } from './push';
// http_ece je závislost web-push; použijeme ji k rozšifrování jako prohlížeč.
// @ts-expect-error – balíček nemá typy
import ece from 'http_ece';

let server: ReturnType<typeof createServer>;
let base = '';
const received: { headers: IncomingMessage['headers']; body: Buffer }[] = [];
let respondWith = 201;

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      received.push({ headers: req.headers, body: Buffer.concat(chunks) });
      res.statusCode = respondWith;
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe('web push', () => {
  const browser = createECDH('prime256v1');
  browser.generateKeys();
  const authSecret = randomBytes(16);
  const target = {
    endpoint: '',
    p256dh: browser.getPublicKey().toString('base64url'),
    auth: authSecret.toString('base64url'),
  };
  const sender = new WebPushSender({ ...generateVapidKeys(), subject: 'mailto:test@example.test' });

  it('zašifruje zprávu tak, že ji prohlížeč přečte; podepíše VAPID', async () => {
    respondWith = 201;
    const result = await sender.send({ ...target, endpoint: `${base}/push/1` }, { title: 'Ranní přehled', body: '3 úkoly dnes', url: '/' });
    expect(result).toBe('sent');
    const msg = received.at(-1)!;
    expect(msg.headers['content-encoding']).toBe('aes128gcm');
    expect(String(msg.headers.authorization)).toMatch(/^vapid t=.+, k=.+/);
    const plain = ece.decrypt(msg.body, { version: 'aes128gcm', privateKey: browser, authSecret: target.auth });
    expect(JSON.parse(plain.toString())).toEqual({ title: 'Ranní přehled', body: '3 úkoly dnes', url: '/' });
  });

  it('neplatný odběr (410) → „gone“', async () => {
    respondWith = 410;
    expect(await sender.send({ ...target, endpoint: `${base}/push/2` }, { title: 'x', body: 'y', url: '/' })).toBe('gone');
  });
});
