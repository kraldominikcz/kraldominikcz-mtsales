import type { Db } from '@mtsales/db';
import type { CompanyRegistry, MailProvider, PushSender } from '@mtsales/integrations';
import type { Config } from './config';
import type { TokenService } from './lib/tokens';

/** Sdílené závislosti služeb. `now` je funkce kvůli testům (řízený čas). */
export interface AppDeps {
  db: Db;
  config: Config;
  tokens: TokenService;
  now: () => Date;
  /** Rejstřík firem (ARES); v testech náhrada. */
  registry: CompanyRegistry;
  /** Systémové e-maily (přehledy, upozornění). */
  mail: MailProvider;
  /** Web push. */
  push: PushSender;
}
