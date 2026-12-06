import { z } from 'zod';
import { markReadInput, notificationPrefsSchema, pushSubscribeInput, pushUnsubscribeInput } from '@mtsales/shared';
import { authedProcedure, router } from '../../trpc/init';

export const notificationsRouter = router({
  list: authedProcedure.query(({ ctx }) => ctx.services.notifications.list(ctx.user)),
  unreadCount: authedProcedure.query(({ ctx }) => ctx.services.notifications.unreadCount(ctx.user)),
  markRead: authedProcedure.input(markReadInput).mutation(({ ctx, input }) => ctx.services.notifications.markRead(ctx.user, input.ids)),
  setup: authedProcedure.query(({ ctx }) => ctx.services.notifications.setup(ctx.user)),
  savePrefs: authedProcedure.input(notificationPrefsSchema).mutation(({ ctx, input }) => ctx.services.notifications.savePrefs(ctx.user, input)),
  subscribe: authedProcedure.input(pushSubscribeInput).mutation(({ ctx, input }) => ctx.services.notifications.subscribe(ctx.user, input)),
  unsubscribe: authedProcedure.input(pushUnsubscribeInput).mutation(({ ctx, input }) => ctx.services.notifications.unsubscribe(ctx.user, input.endpoint)),
  removeDevice: authedProcedure.input(z.object({ id: z.uuid() })).mutation(({ ctx, input }) => ctx.services.notifications.removeDevice(ctx.user, input.id)),
  sendTest: authedProcedure.mutation(({ ctx }) => ctx.services.notifications.sendTest(ctx.user)),
  digest: authedProcedure.input(z.object({ id: z.uuid() })).query(({ ctx, input }) => ctx.services.digests.get(ctx.user, input.id)),
  recentDigests: authedProcedure.query(({ ctx }) => ctx.services.digests.recent(ctx.user)),
});
