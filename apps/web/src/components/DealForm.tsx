import { Alert, Button, Group, Modal, Select, Stack, TextInput } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { cs } from '@mtsales/shared';
import { errorMessage, useTRPC } from '../lib/trpc';
import { defaultNextStep, NextStepFields, nextStepPayload, nextStepValid } from './NextStepFields';

/** Nový obchod: firma, název, očekávané uzavření a povinný další krok. */
export function DealForm(props: { companyId?: string; onClose: () => void }) {
  const trpc = useTRPC();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const mobile = useMediaQuery('(max-width: 48em)');
  const companies = useQuery({ ...trpc.customers.list.queryOptions({ scope: 'mine' }), enabled: !props.companyId });
  const [companyId, setCompanyId] = useState<string | null>(props.companyId ?? null);
  const [title, setTitle] = useState('');
  const [expectedClose, setExpectedClose] = useState('');
  const [next, setNext] = useState(defaultNextStep('Zavolat a domluvit schůzku'));
  // Nový obchod mění seznam obchodů, Můj den i historii firmy → obnovit vše.
  const create = useMutation(
    trpc.pipeline.create.mutationOptions({
      onSuccess: async (r) => {
        await qc.invalidateQueries();
        navigate(`/obchody/${r.id}`);
      },
    }),
  );
  return (
    <Modal opened onClose={props.onClose} title={cs.deals.add} fullScreen={mobile}>
      <Stack>
        {!props.companyId && (
          <Select
            label="Firma"
            searchable
            data={(companies.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
            value={companyId}
            onChange={setCompanyId}
            nothingFoundMessage="Nejdřív přidejte firmu v Zákaznících."
          />
        )}
        <TextInput label="Název obchodu" placeholder="např. 5 SIM + internet" value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
        <TextInput label={cs.deals.expectedClose} type="date" value={expectedClose} onChange={(e) => setExpectedClose(e.currentTarget.value)} />
        <NextStepFields value={next} onChange={setNext} />
        {create.error && <Alert color="red">{errorMessage(create.error)}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={props.onClose}>
            {cs.common.cancel}
          </Button>
          <Button
            loading={create.isPending}
            disabled={!companyId || title.trim().length < 2 || !nextStepValid(next)}
            onClick={() =>
              companyId &&
              create.mutate({ companyId, title, expectedCloseDate: expectedClose || null, nextStep: nextStepPayload(next) })
            }
          >
            {cs.common.save}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
