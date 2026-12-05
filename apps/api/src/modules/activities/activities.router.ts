import { companyActivitiesInput, createActivityInput } from '@mtsales/shared';
import { authedProcedure, router } from '../../trpc/init';

export const activitiesRouter = router({
  create: authedProcedure.input(createActivityInput).mutation(({ ctx, input }) => ctx.services.activities.create(ctx.user, input)),
  companyHistory: authedProcedure
    .input(companyActivitiesInput)
    .query(({ ctx, input }) => ctx.services.activities.companyHistory(ctx.user, input.companyId)),
});
