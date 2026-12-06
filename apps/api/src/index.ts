import { createDb } from '@mtsales/db';
import { loadConfig } from './config';
import { AresClient, GraphMailProvider, NoopMailProvider, NoopPushSender, WebPushSender } from '@mtsales/integrations';
import { TokenService } from './lib/tokens';
import { buildServer } from './server';

const config = loadConfig();
const { db, close } = createDb(config.DATABASE_URL);
const now = () => new Date();
const mail =
  config.MAIL_PROVIDER === 'graph'
    ? new GraphMailProvider({
        tenantId: config.GRAPH_TENANT_ID!,
        clientId: config.GRAPH_CLIENT_ID!,
        clientSecret: config.GRAPH_CLIENT_SECRET!,
        from: config.MAIL_FROM!,
      })
    : new NoopMailProvider();
const push =
  config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY
    ? new WebPushSender({ publicKey: config.VAPID_PUBLIC_KEY, privateKey: config.VAPID_PRIVATE_KEY, subject: config.VAPID_SUBJECT })
    : new NoopPushSender();
const { app, scheduler } = await buildServer({
  db,
  config,
  tokens: new TokenService(config.JWT_SECRET, now),
  now,
  registry: new AresClient({ baseUrl: config.ARES_BASE_URL }),
  mail,
  push,
});
if (config.SCHEDULER_ENABLED) scheduler.start();

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'Ukončuji server');
  scheduler.stop();
  await app.close();
  await close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ port: config.PORT, host: config.HOST });
