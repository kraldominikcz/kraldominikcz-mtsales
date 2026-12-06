import type { Permission } from '@mtsales/domain';
import type { Role } from '@mtsales/shared';
import type { AppDeps } from '../deps';
import type { AuditService } from '../modules/audit/audit.service';
import type { AuthService } from '../modules/auth/auth.service';
import type { PasskeysService } from '../modules/auth/passkeys.service';
import type { CustomersService } from '../modules/customers/customers.service';
import type { ServicesService } from '../modules/services/services.service';
import type { ActivitiesService } from '../modules/activities/activities.service';
import type { DisciplineService } from '../modules/discipline/discipline.service';
import type { PipelineService } from '../modules/pipeline/pipeline.service';
import type { TasksService } from '../modules/tasks/tasks.service';
import type { UsersService } from '../modules/users/users.service';
import type { CallsService } from '../modules/calls/calls.service';
import type { DigestService } from '../modules/notifications/digest.service';
import type { TaskAlertsService } from '../modules/notifications/jobs.service';
import type { NotificationsService } from '../modules/notifications/notifications.service';

export type ClientKind = 'web' | 'native';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  roles: Role[];
  permissions: Set<Permission>;
  sessionId: string;
}

export interface Services {
  audit: AuditService;
  auth: AuthService;
  users: UsersService;
  passkeys: PasskeysService;
  customers: CustomersService;
  services: ServicesService;
  tasks: TasksService;
  activities: ActivitiesService;
  pipeline: PipelineService;
  discipline: DisciplineService;
  notifications: NotificationsService;
  calls: CallsService;
  digests: DigestService;
  taskAlerts: TaskAlertsService;
}

/** Abstrakce nad cookie s obnovovacím tokenem (web). V testech se nahrazuje. */
export interface RefreshCookie {
  get(): string | undefined;
  set(token: string, expiresAt: Date): void;
  clear(): void;
}

export interface RequestContext {
  deps: AppDeps;
  services: Services;
  client: ClientKind;
  user: AuthUser | null;
  refreshCookie: RefreshCookie;
}
