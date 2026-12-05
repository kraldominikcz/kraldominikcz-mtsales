import { Alert, Button, Checkbox, Group, Modal, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Textarea, TextInput } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ACTIVITY_LABELS, ACTIVITY_TYPES, CALL_OUTCOME_LABELS, CALL_OUTCOMES, cs, type ActivityType } from '@mtsales/shared';
import { errorMessage, useTRPC } from '../lib/trpc';
import { defaultNextStep, NextStepFields, nextStepPayload, nextStepValid } from './NextStepFields';

const localNow = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

/** Zápis aktivity (hovor, schůzka…) s volitelným dalším krokem. */
export function ActivityForm(props: { companyId: string; dealId?: string; onClose: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const mobile = useMediaQuery('(max-width: 48em)');
  const company = useQuery(trpc.customers.get.queryOptions({ id: props.companyId }));
  const deals = useQuery(trpc.pipeline.list.queryOptions({ scope: 'all', companyId: props.companyId }));
  const [type, setType] = useState<ActivityType>('call');
  const [when, setWhen] = useState(localNow());
  const [duration, setDuration] = useState<number | string>('');
  const [outcome, setOutcome] = useState<string | null>('reached');
  const [note, setNote] = useState('');
  const [contactId, setContactId] = useState<string | null>(null);
  const [dealId, setDealId] = useState<string | null>(props.dealId ?? null);
  const [planNext, setPlanNext] = useState(false);
  const [next, setNext] = useState(defaultNextStep());
  const create = useMutation(
    trpc.activities.create.mutationOptions({
      onSuccess: async () => {
        await qc.invalidateQueries();
        notifications.show({ color: 'green', message: 'Aktivita zapsána.' });
        props.onClose();
      },
    }),
  );
  const openDeals = (deals.data ?? []).filter((d) => d.stageKind === 'open');

  const save = () =>
    create.mutate({
      type,
      companyId: props.companyId,
      dealId,
      contactId,
      occurredAt: new Date(when).toISOString(),
      durationMin: duration === '' ? null : Number(duration),
      outcome: type === 'call' ? (outcome as (typeof CALL_OUTCOMES)[number]) : null,
      note,
      nextStep: planNext ? nextStepPayload(next) : undefined,
    });

  return (
    <Modal opened onClose={props.onClose} title={cs.activities.log} fullScreen={mobile} size="lg">
      <Stack>
        <SegmentedControl
          value={type}
          onChange={(v) => setType(v as ActivityType)}
          data={ACTIVITY_TYPES.map((t) => ({ value: t, label: ACTIVITY_LABELS[t] }))}
          fullWidth
          orientation={mobile ? 'vertical' : 'horizontal'}
        />
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput label={cs.activities.when} type="datetime-local" value={when} onChange={(e) => setWhen(e.currentTarget.value)} />
          {(type === 'call' || type === 'meeting') && (
            <NumberInput label={cs.activities.duration} value={duration} onChange={setDuration} min={0} max={1440} />
          )}
          {type === 'call' && (
            <Select
              label={cs.activities.outcome}
              data={CALL_OUTCOMES.map((o) => ({ value: o, label: CALL_OUTCOME_LABELS[o] }))}
              value={outcome}
              onChange={setOutcome}
            />
          )}
          <Select
            label={cs.activities.contact}
            clearable
            data={(company.data?.contacts ?? []).map((c) => ({ value: c.id, label: [c.firstName, c.lastName].filter(Boolean).join(' ') }))}
            value={contactId}
            onChange={setContactId}
          />
          <Select
            label={cs.activities.deal}
            clearable
            data={openDeals.map((d) => ({ value: d.id, label: d.title }))}
            value={dealId}
            onChange={setDealId}
          />
        </SimpleGrid>
        <Textarea label={cs.activities.note} value={note} onChange={(e) => setNote(e.currentTarget.value)} autosize minRows={3} />
        <Checkbox label={cs.activities.planNext} checked={planNext} onChange={(e) => setPlanNext(e.currentTarget.checked)} />
        {planNext && <NextStepFields value={next} onChange={setNext} />}
        {create.error && <Alert color="red">{errorMessage(create.error)}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={props.onClose}>
            {cs.common.cancel}
          </Button>
          <Button onClick={save} loading={create.isPending} disabled={planNext && !nextStepValid(next)}>
            {cs.common.save}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
