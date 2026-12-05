import { TRPCError } from '@trpc/server';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { auditEvents, passkeys, users } from '@mtsales/db';
import { cs } from '@mtsales/shared';
import { createHarness, type Harness } from '../../test/harness';
import { SoftAuthenticator } from '../../test/softAuthenticator';

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(async () => {
  await h.close();
});

const code = (p: Promise<unknown>) =>
  p.then(
    () => 'OK',
    (e: unknown) => (e instanceof TRPCError ? e.code : String(e)),
  );

/** Přihlášený uživatel si zapne Face ID na „zařízení“ (softwarový autentizátor). */
async function withPasskey(roles: ('sales' | 'manager')[] = ['sales']) {
  const u = await h.onboardUser({ roles, client: 'web' });
  const api = await h.caller({ accessToken: u.session.accessToken });
  const device = new SoftAuthenticator();
  const { options, token } = await api.passkeys.registrationOptions();
  await api.passkeys.register({ token, response: device.register(options), deviceName: 'Safari – iPhone' });
  return { u, api, device };
}

async function passkeyLogin(device: SoftAuthenticator, opts: { origin?: string; userVerified?: boolean } = {}) {
  const anon = await h.caller({ client: 'web' });
  const { options, token } = await anon.auth.passkeyLoginOptions();
  return anon.auth.passkeyLogin({ token, response: device.authenticate(options, opts), deviceName: 'Safari – iPhone' });
}

describe('passkey – Face ID / otisk prstu', () => {
  it('zapnutí na zařízení a přihlášení bez hesla a kódu', async () => {
    const { u, api, device } = await withPasskey();
    const list = await api.passkeys.list();
    expect(list).toHaveLength(1);
    expect(list[0]?.deviceName).toBe('Safari – iPhone');

    const tokens = await passkeyLogin(device);
    const me = await (await h.caller({ accessToken: tokens.accessToken })).auth.me();
    expect(me.email).toBe(u.email);

    const [row] = await h.db.select().from(passkeys);
    expect(row?.counter).toBe(1);
    expect(row?.lastUsedAt).not.toBeNull();
    const audit = await h.db.select().from(auditEvents).where(eq(auditEvents.action, 'auth.login'));
    expect(audit.some((a) => (a.metadata as { method?: string })?.method === 'passkey')).toBe(true);
  });

  it('opakované zapnutí na stejném zařízení nabízí vyloučení existujícího klíče', async () => {
    const { api, device } = await withPasskey();
    const { options } = await api.passkeys.registrationOptions();
    expect(options.excludeCredentials?.map((c) => c.id)).toContain(device.id);
  });

  it('neznámé zařízení se nepřihlásí', async () => {
    await withPasskey();
    const stranger = new SoftAuthenticator();
    stranger.userHandle = Buffer.from('x');
    await stranger.register({ challenge: 'AAAA', user: { id: 'eA' } });
    expect(await code(passkeyLogin(stranger))).toBe('UNAUTHORIZED');
  });

  it('podpis pro jinou adresu (phishing) neprojde', async () => {
    const { device } = await withPasskey();
    expect(await code(passkeyLogin(device, { origin: 'https://evil.example' }))).toBe('UNAUTHORIZED');
  });

  it('bez ověření uživatele (biometrie / PIN) neprojde', async () => {
    const { device } = await withPasskey();
    expect(await code(passkeyLogin(device, { userVerified: false }))).toBe('UNAUTHORIZED');
  });

  it('výzva po 5 minutách vyprší', async () => {
    const { device } = await withPasskey();
    const anon = await h.caller({ client: 'web' });
    const { options, token } = await anon.auth.passkeyLoginOptions();
    h.clock.advance(6 * 60_000);
    expect(await code(anon.auth.passkeyLogin({ token, response: device.authenticate(options) }))).toBe('UNAUTHORIZED');
  });

  it('výzvu pro registraci nejde použít k přihlášení', async () => {
    const { api, device } = await withPasskey();
    const { options, token } = await api.passkeys.registrationOptions();
    const anon = await h.caller({ client: 'web' });
    const err = await anon.auth.passkeyLogin({ token, response: device.authenticate(options) }).catch((e: unknown) => e);
    expect((err as TRPCError).message).toBe(cs.auth.passkeyFailed);
  });

  it('deaktivovaný uživatel se nepřihlásí', async () => {
    const { u, device } = await withPasskey();
    await h.db.update(users).set({ isActive: false }).where(eq(users.id, u.user.id));
    expect(await code(passkeyLogin(device))).toBe('UNAUTHORIZED');
  });

  it('obnovení přístupu manažerem smaže passkey', async () => {
    const mgr = await h.onboardUser({ roles: ['manager'] });
    const { u, device } = await withPasskey();
    const mgrApi = await h.caller({ accessToken: mgr.session.accessToken });
    await mgrApi.users.resetCredentials({ id: u.user.id });
    expect(await h.db.select().from(passkeys)).toHaveLength(0);
    expect(await code(passkeyLogin(device))).toBe('UNAUTHORIZED');
  });

  it('cizí passkey nejde odebrat, vlastní ano', async () => {
    const a = await withPasskey();
    const b = await withPasskey();
    const [bKey] = await b.api.passkeys.list();
    expect(await code(a.api.passkeys.remove({ id: bKey!.id }))).toBe('NOT_FOUND');
    expect(await code(b.api.passkeys.remove({ id: bKey!.id }))).toBe('OK');
    expect(await b.api.passkeys.list()).toHaveLength(0);
  });

  it('registrační token jiného uživatele neprojde', async () => {
    const a = await withPasskey();
    const b = await h.onboardUser({ roles: ['sales'], client: 'web' });
    const bApi = await h.caller({ accessToken: b.session.accessToken });
    const { options, token } = await a.api.passkeys.registrationOptions();
    expect(await code(bApi.passkeys.register({ token, response: new SoftAuthenticator().register(options) }))).toBe(
      'UNAUTHORIZED',
    );
  });

  it('nepřihlášený nemůže zapnout passkey', async () => {
    const anon = await h.caller();
    expect(await code(anon.passkeys.registrationOptions())).toBe('UNAUTHORIZED');
  });
});
