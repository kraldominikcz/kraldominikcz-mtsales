import {
  companyIdInput,
  companyListInput,
  createCompanyInput,
  createContactInput,
  icoLookupInput,
  registrySearchInput,
  transferCompanyInput,
  updateCompanyInput,
  updateContactInput,
} from '@mtsales/shared';
import { z } from 'zod';
import { authedProcedure, router } from '../../trpc/init';

/** Zákazníci: všichni přihlášení vidí kartu firmy (SPEC 5.1); upravuje vlastník nebo manažer (kontrola ve službě). */
export const customersRouter = router({
  list: authedProcedure.input(companyListInput).query(({ ctx, input }) => ctx.services.customers.list(ctx.user, input)),
  get: authedProcedure.input(companyIdInput).query(({ ctx, input }) => ctx.services.customers.get(ctx.user, input.id)),
  lookupIco: authedProcedure.input(icoLookupInput).query(({ ctx, input }) => ctx.services.customers.lookupIco(input.ico)),
  searchRegistry: authedProcedure
    .input(registrySearchInput)
    .query(({ ctx, input }) => ctx.services.customers.searchRegistry(input.query)),
  create: authedProcedure.input(createCompanyInput).mutation(({ ctx, input }) => ctx.services.customers.create(ctx.user, input)),
  refresh: authedProcedure
    .input(companyIdInput)
    .mutation(({ ctx, input }) => ctx.services.customers.refreshFromRegistry(ctx.user, input.id)),
  update: authedProcedure.input(updateCompanyInput).mutation(({ ctx, input }) => ctx.services.customers.update(ctx.user, input)),
  transfer: authedProcedure
    .input(transferCompanyInput)
    .mutation(({ ctx, input }) => ctx.services.customers.transfer(ctx.user, input)),
  remove: authedProcedure.input(companyIdInput).mutation(({ ctx, input }) => ctx.services.customers.remove(ctx.user, input.id)),

  createContact: authedProcedure
    .input(createContactInput)
    .mutation(({ ctx, input }) => ctx.services.customers.createContact(ctx.user, input)),
  updateContact: authedProcedure
    .input(updateContactInput)
    .mutation(({ ctx, input }) => ctx.services.customers.updateContact(ctx.user, input)),
  deleteContact: authedProcedure
    .input(z.object({ id: z.uuid() }))
    .mutation(({ ctx, input }) => ctx.services.customers.deleteContact(ctx.user, input.id)),
});
