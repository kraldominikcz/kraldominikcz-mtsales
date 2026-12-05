import { authRouter, passkeysRouter } from './modules/auth/auth.router';
import { customersRouter } from './modules/customers/customers.router';
import { servicesRouter } from './modules/services/services.router';
import { usersRouter } from './modules/users/users.router';
import { router } from './trpc/init';

export const appRouter = router({
  auth: authRouter,
  passkeys: passkeysRouter,
  users: usersRouter,
  customers: customersRouter,
  services: servicesRouter,
});

export type AppRouter = typeof appRouter;
