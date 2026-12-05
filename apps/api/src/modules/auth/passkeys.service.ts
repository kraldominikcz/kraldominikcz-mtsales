import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { TRPCError } from '@trpc/server';
import { and, desc, eq } from 'drizzle-orm';
import { passkeys, users } from '@mtsales/db';
import { cs, type PasskeyDto } from '@mtsales/shared';
import type { AppDeps } from '../../deps';
import type { AuditService } from '../audit/audit.service';
import type { AuthUser, ClientKind } from '../../trpc/context';
import type { AuthService, IssuedSession } from './auth.service';

const RP_NAME = 'mtSALES';
/** Token výzvy pro přihlášení nepatří žádnému uživateli (uživatele určí až passkey). */
const LOGIN_SUBJECT = 'passkey-login';

const failed = () => new TRPCError({ code: 'UNAUTHORIZED', message: cs.auth.passkeyFailed });

/**
 * Passkey (WebAuthn): přihlášení Face ID / Touch ID / Windows Hello.
 * Výzva (challenge) se nikam neukládá – je podepsaná v krátkodobém tokenu (5 min).
 * Vyžaduje se ověření uživatele (biometrie / PIN zařízení), takže passkey nahrazuje heslo i kód z Authenticatoru.
 */
export class PasskeysService {
  constructor(
    private readonly deps: AppDeps,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
  ) {}

  private get db() {
    return this.deps.db;
  }

  private get rpId() {
    return this.deps.config.WEBAUTHN_RP_ID;
  }

  private get origins() {
    return (this.deps.config.WEBAUTHN_ORIGINS || this.deps.config.APP_ORIGINS).split(',').map((o) => o.trim());
  }

  // ---------------------------------------------------------------- registrace (přihlášený uživatel)

  async registrationOptions(user: AuthUser) {
    const existing = await this.db
      .select({ credentialId: passkeys.credentialId, transports: passkeys.transports })
      .from(passkeys)
      .where(eq(passkeys.userId, user.id));
    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID: this.rpId,
      userName: user.email,
      userDisplayName: user.name,
      userID: new TextEncoder().encode(user.id),
      attestationType: 'none',
      excludeCredentials: existing.map((p) => ({ id: p.credentialId, transports: p.transports ?? undefined })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    const { token } = await this.deps.tokens.sign('webauthn', { sub: user.id, wac: options.challenge });
    return { options, token };
  }

  async register(user: AuthUser, input: { token: string; response: unknown; deviceName?: string }): Promise<PasskeyDto> {
    const payload = await this.deps.tokens.verify('webauthn', input.token);
    if (!payload?.wac || payload.sub !== user.id) throw failed();
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: input.response as RegistrationResponseJSON,
        expectedChallenge: payload.wac,
        expectedOrigin: this.origins,
        expectedRPID: this.rpId,
        requireUserVerification: true,
      });
    } catch {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'Přihlášení otiskem / Face ID se nepodařilo zapnout.' });
    }
    if (!verification.verified) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'Přihlášení otiskem / Face ID se nepodařilo zapnout.' });
    }
    const { credential } = verification.registrationInfo;
    const [row] = await this.db
      .insert(passkeys)
      .values({
        userId: user.id,
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString('base64url'),
        counter: credential.counter,
        transports: credential.transports ?? null,
        deviceName: input.deviceName ?? null,
        createdAt: this.deps.now(),
      })
      .returning();
    await this.audit.record({ actorUserId: user.id, action: 'auth.passkey_added', entityType: 'passkey', entityId: row!.id });
    return this.toDto(row!);
  }

  async list(userId: string): Promise<PasskeyDto[]> {
    const rows = await this.db.select().from(passkeys).where(eq(passkeys.userId, userId)).orderBy(desc(passkeys.createdAt));
    return rows.map((r) => this.toDto(r));
  }

  async remove(userId: string, id: string): Promise<void> {
    const deleted = await this.db
      .delete(passkeys)
      .where(and(eq(passkeys.id, id), eq(passkeys.userId, userId)))
      .returning({ id: passkeys.id });
    if (deleted.length === 0) throw new TRPCError({ code: 'NOT_FOUND', message: cs.errors.notFound });
    await this.audit.record({ actorUserId: userId, action: 'auth.passkey_removed', entityType: 'passkey', entityId: id });
  }

  // ---------------------------------------------------------------- přihlášení (nepřihlášený)

  async loginOptions() {
    // Bez allowCredentials: prohlížeč nabídne passkey uložené pro tuto doménu (uživatel nic nevyplňuje).
    const options = await generateAuthenticationOptions({ rpID: this.rpId, userVerification: 'required' });
    const { token } = await this.deps.tokens.sign('webauthn', { sub: LOGIN_SUBJECT, wac: options.challenge });
    return { options, token };
  }

  async login(
    input: { token: string; response: { id: string }; deviceName?: string },
    client: ClientKind,
  ): Promise<IssuedSession> {
    const payload = await this.deps.tokens.verify('webauthn', input.token);
    if (!payload?.wac || payload.sub !== LOGIN_SUBJECT) throw failed();

    const passkey = await this.db.query.passkeys.findFirst({ where: eq(passkeys.credentialId, input.response.id) });
    if (!passkey) {
      await this.audit.record({ action: 'auth.login_failed', metadata: { reason: 'unknown_passkey' } });
      throw failed();
    }
    const user = await this.db.query.users.findFirst({ where: eq(users.id, passkey.userId) });
    if (!user || !user.isActive || !user.totpEnabledAt || user.mustChangePassword) throw failed();
    this.auth.assertNotLocked(user);

    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response: input.response as AuthenticationResponseJSON,
        expectedChallenge: payload.wac,
        expectedOrigin: this.origins,
        expectedRPID: this.rpId,
        credential: {
          id: passkey.credentialId,
          publicKey: Buffer.from(passkey.publicKey, 'base64url'),
          counter: passkey.counter,
          transports: passkey.transports ?? undefined,
        },
        requireUserVerification: true,
      });
    } catch {
      verification = null;
    }
    if (!verification?.verified) {
      await this.auth.registerFailure(user.id, 'bad_passkey');
      throw failed();
    }
    await this.db
      .update(passkeys)
      .set({ counter: verification.authenticationInfo.newCounter, lastUsedAt: this.deps.now() })
      .where(eq(passkeys.id, passkey.id));
    return this.auth.completeLogin(user.id, client, input.deviceName, 'passkey');
  }

  private toDto(row: typeof passkeys.$inferSelect): PasskeyDto {
    return {
      id: row.id,
      deviceName: row.deviceName,
      createdAt: row.createdAt.toISOString(),
      lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    };
  }
}
