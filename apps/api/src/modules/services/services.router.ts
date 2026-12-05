import { createServiceInput, serviceIdInput, updateServiceInput } from '@mtsales/shared';
import { authedProcedure, router } from '../../trpc/init';

export const servicesRouter = router({
  create: authedProcedure.input(createServiceInput).mutation(({ ctx, input }) => ctx.services.services.create(ctx.user, input)),
  update: authedProcedure.input(updateServiceInput).mutation(({ ctx, input }) => ctx.services.services.update(ctx.user, input)),
  remove: authedProcedure.input(serviceIdInput).mutation(({ ctx, input }) => ctx.services.services.remove(ctx.user, input.id)),
});
