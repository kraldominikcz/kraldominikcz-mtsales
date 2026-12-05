import {
  createDealInput,
  dealIdInput,
  dealListInput,
  moveDealInput,
  saveLostReasonsInput,
  saveStagesInput,
  setDealItemsInput,
  updateDealInput,
} from '@mtsales/shared';
import { z } from 'zod';
import { authedProcedure, permissionProcedure, router } from '../../trpc/init';

export const pipelineRouter = router({
  stages: authedProcedure
    .input(z.object({ includeInactive: z.boolean().optional() }).optional())
    .query(({ ctx, input }) => ctx.services.pipeline.stages(Boolean(input?.includeInactive))),
  lostReasons: authedProcedure
    .input(z.object({ includeInactive: z.boolean().optional() }).optional())
    .query(({ ctx, input }) => ctx.services.pipeline.lostReasons(Boolean(input?.includeInactive))),
  saveStages: permissionProcedure('settings.manage')
    .input(saveStagesInput)
    .mutation(({ ctx, input }) => ctx.services.pipeline.saveStages(ctx.user!, input)),
  saveLostReasons: permissionProcedure('settings.manage')
    .input(saveLostReasonsInput)
    .mutation(({ ctx, input }) => ctx.services.pipeline.saveLostReasons(ctx.user!, input)),

  list: authedProcedure.input(dealListInput).query(({ ctx, input }) => ctx.services.pipeline.list(ctx.user, input)),
  get: authedProcedure.input(dealIdInput).query(({ ctx, input }) => ctx.services.pipeline.get(ctx.user, input.id)),
  create: authedProcedure.input(createDealInput).mutation(({ ctx, input }) => ctx.services.pipeline.create(ctx.user, input)),
  update: authedProcedure.input(updateDealInput).mutation(({ ctx, input }) => ctx.services.pipeline.update(ctx.user, input)),
  setItems: authedProcedure.input(setDealItemsInput).mutation(({ ctx, input }) => ctx.services.pipeline.setItems(ctx.user, input)),
  move: authedProcedure.input(moveDealInput).mutation(({ ctx, input }) => ctx.services.pipeline.move(ctx.user, input)),
});
