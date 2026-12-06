import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().min(1),
  /** Tajný klíč pro podpis přístupových tokenů (min. 32 znaků). */
  JWT_SECRET: z.string().min(32),
  /** 32 bajtů v base64 – šifrování citlivých údajů v DB (TOTP tajemství). */
  APP_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'APP_ENCRYPTION_KEY musí být 32 bajtů v base64'),
  /** Povolené původy (CORS) oddělené čárkou, např. http://localhost:8081 */
  APP_ORIGINS: z.string().default('http://localhost:8081'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /** Passkey: doména aplikace (bez https://), např. app.managetogether.cz; lokálně localhost. */
  WEBAUTHN_RP_ID: z.string().default('localhost'),
  /** Passkey: povolené adresy aplikace; prázdné = APP_ORIGINS. */
  WEBAUTHN_ORIGINS: z.string().optional(),
  /** Volitelně jiná adresa ARES (testovací prostředí). */
  ARES_BASE_URL: z.string().url().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Veřejná adresa aplikace – odkazy v e-mailech (např. https://app.managetogether.cz). */
  APP_PUBLIC_URL: z.string().url().default('http://localhost:5173'),
  /** Web push (VAPID). Bez klíčů zůstanou upozornění v aplikaci a v e-mailu. Klíče: `pnpm --filter @mtsales/api vapid:generate`. */
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:admin@localhost'),
  /** E-mail: `none` = neodesílat (dokud není Microsoft 365), `graph` = Microsoft Graph ze sdílené schránky. */
  MAIL_PROVIDER: z.enum(['none', 'graph']).default('none'),
  GRAPH_TENANT_ID: z.string().optional(),
  GRAPH_CLIENT_ID: z.string().optional(),
  GRAPH_CLIENT_SECRET: z.string().optional(),
  /** Odesílající schránka systémových e-mailů, např. mtsales@managetogether.cz */
  MAIL_FROM: z.string().email().optional(),
  /** Plánovač úloh (přehledy, eskalace, připomínky) běží v tomto procesu. */
  SCHEDULER_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
}).superRefine((c, ctx) => {
  if (c.MAIL_PROVIDER === 'graph') {
    for (const key of ['GRAPH_TENANT_ID', 'GRAPH_CLIENT_ID', 'GRAPH_CLIENT_SECRET', 'MAIL_FROM'] as const) {
      if (!c[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'povinné pro MAIL_PROVIDER=graph' });
    }
  }
  if (Boolean(c.VAPID_PUBLIC_KEY) !== Boolean(c.VAPID_PRIVATE_KEY)) {
    ctx.addIssue({ code: 'custom', path: ['VAPID_PRIVATE_KEY'], message: 'zadejte oba klíče VAPID, nebo žádný' });
  }
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ');
    throw new Error(`Neplatná konfigurace:\n  ${fields}`);
  }
  return parsed.data;
}
