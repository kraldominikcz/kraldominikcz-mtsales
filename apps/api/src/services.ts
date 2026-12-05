import type { AppDeps } from './deps';
import { AuditService } from './modules/audit/audit.service';
import { AuthService } from './modules/auth/auth.service';
import { PasskeysService } from './modules/auth/passkeys.service';
import { CustomersService } from './modules/customers/customers.service';
import { ServicesService } from './modules/services/services.service';
import { UsersService } from './modules/users/users.service';
import type { Services } from './trpc/context';

export function createServices(deps: AppDeps): Services {
  const audit = new AuditService(deps);
  const auth = new AuthService(deps, audit);
  const users = new UsersService(deps, audit, auth);
  const passkeys = new PasskeysService(deps, audit, auth);
  const customers = new CustomersService(deps, audit);
  const servicesModule = new ServicesService(deps, audit, customers);
  return { audit, auth, users, passkeys, customers, services: servicesModule };
}
