import { closeTaskInput, createTaskInput, updateTaskInput } from '@mtsales/shared';
import { authedProcedure, router } from '../../trpc/init';

export const tasksRouter = router({
  create: authedProcedure.input(createTaskInput).mutation(async ({ ctx, input }) => {
    if (input.dealId) {
      // Úkol k obchodu jen pro toho, kdo obchod vidí.
      await ctx.services.pipeline.get(ctx.user, input.dealId);
    } else if (input.companyId) {
      await ctx.services.customers.assertCanEdit(ctx.user, input.companyId);
    }
    return { id: await ctx.services.tasks.create(ctx.user, input) };
  }),
  update: authedProcedure.input(updateTaskInput).mutation(({ ctx, input }) => ctx.services.tasks.update(ctx.user, input)),
  complete: authedProcedure.input(closeTaskInput).mutation(({ ctx, input }) => ctx.services.tasks.close(ctx.user, input, 'done')),
  cancel: authedProcedure.input(closeTaskInput).mutation(({ ctx, input }) => ctx.services.tasks.close(ctx.user, input, 'cancelled')),
});
