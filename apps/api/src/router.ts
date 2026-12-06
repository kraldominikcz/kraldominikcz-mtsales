import { authRouter, passkeysRouter } from './modules/auth/auth.router';
import { customersRouter } from './modules/customers/customers.router';
import { servicesRouter } from './modules/services/services.router';
import { activitiesRouter } from './modules/activities/activities.router';
import { disciplineRouter } from './modules/discipline/discipline.router';
import { pipelineRouter } from './modules/pipeline/pipeline.router';
import { tasksRouter } from './modules/tasks/tasks.router';
import { usersRouter } from './modules/users/users.router';
import { callsRouter } from './modules/calls/calls.router';
import { notificationsRouter } from './modules/notifications/notifications.router';
import { router } from './trpc/init';

export const appRouter = router({
  auth: authRouter,
  passkeys: passkeysRouter,
  users: usersRouter,
  customers: customersRouter,
  services: servicesRouter,
  pipeline: pipelineRouter,
  activities: activitiesRouter,
  tasks: tasksRouter,
  discipline: disciplineRouter,
  notifications: notificationsRouter,
  calls: callsRouter,
});

export type AppRouter = typeof appRouter;
