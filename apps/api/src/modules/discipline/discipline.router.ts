import { disciplineSettingsInput, userTargetsInput } from '@mtsales/shared';
import { authedProcedure, permissionProcedure, router } from '../../trpc/init';

export const disciplineRouter = router({
  myDay: authedProcedure.query(({ ctx }) => ctx.services.discipline.myDay(ctx.user)),
  team: authedProcedure.query(({ ctx }) => ctx.services.discipline.team()),
  settings: authedProcedure.query(({ ctx }) => ctx.services.discipline.settings()),
  saveSettings: permissionProcedure('settings.manage')
    .input(disciplineSettingsInput)
    .mutation(({ ctx, input }) => ctx.services.discipline.saveSettings(ctx.user!, input)),
  setUserTargets: permissionProcedure('settings.manage')
    .input(userTargetsInput)
    .mutation(({ ctx, input }) => ctx.services.discipline.setUserTargets(ctx.user!, input)),
});
