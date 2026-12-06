import { callIdInput, startCallInput } from '@mtsales/shared';
import { authedProcedure, router } from '../../trpc/init';

export const callsRouter = router({
  start: authedProcedure.input(startCallInput).mutation(({ ctx, input }) => ctx.services.calls.start(ctx.user, input)),
  pending: authedProcedure.query(({ ctx }) => ctx.services.calls.pending(ctx.user.id)),
  dismiss: authedProcedure.input(callIdInput).mutation(({ ctx, input }) => ctx.services.calls.dismiss(ctx.user, input.id)),
});
