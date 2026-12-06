import type { AppDeps } from './deps';
import { AuditService } from './modules/audit/audit.service';
import { AuthService } from './modules/auth/auth.service';
import { PasskeysService } from './modules/auth/passkeys.service';
import { CustomersService } from './modules/customers/customers.service';
import { ServicesService } from './modules/services/services.service';
import { ActivitiesService } from './modules/activities/activities.service';
import { DisciplineService } from './modules/discipline/discipline.service';
import { PipelineService } from './modules/pipeline/pipeline.service';
import { TasksService } from './modules/tasks/tasks.service';
import { UsersService } from './modules/users/users.service';
import { CallsService } from './modules/calls/calls.service';
import { DigestService } from './modules/notifications/digest.service';
import { TaskAlertsService } from './modules/notifications/jobs.service';
import { NotificationsService } from './modules/notifications/notifications.service';
import type { Services } from './trpc/context';

export function createServices(deps: AppDeps): Services {
  const audit = new AuditService(deps);
  const auth = new AuthService(deps, audit);
  const users = new UsersService(deps, audit, auth);
  const passkeys = new PasskeysService(deps, audit, auth);
  const customers = new CustomersService(deps, audit);
  const servicesModule = new ServicesService(deps, audit, customers);
  const tasks = new TasksService(deps, audit);
  const activities = new ActivitiesService(deps, audit, customers, tasks);
  const pipeline = new PipelineService(deps, audit, customers, tasks, activities);
  const notifications = new NotificationsService(deps);
  const calls = new CallsService(deps, audit, customers, notifications);
  const discipline = new DisciplineService(deps, audit, tasks, pipeline, activities, calls);
  const digests = new DigestService(deps, notifications, users, discipline, tasks, calls, activities, pipeline);
  const taskAlerts = new TaskAlertsService(deps, notifications, tasks, users);
  // Propojení modulů bez kruhových závislostí v konstruktorech.
  activities.setDealLookup(pipeline.lookup);
  activities.setCallLink(calls);
  pipeline.blockCheck = discipline.blockCheck;
  customers.onTransfer.push(async (companyId, fromUserId, toUserId) => {
    await pipeline.transferCompany(companyId, toUserId);
    await tasks.transferCompany(companyId, fromUserId, toUserId);
  });
  return {
    audit,
    auth,
    users,
    passkeys,
    customers,
    services: servicesModule,
    tasks,
    activities,
    pipeline,
    discipline,
    notifications,
    calls,
    digests,
    taskAlerts,
  };
}
