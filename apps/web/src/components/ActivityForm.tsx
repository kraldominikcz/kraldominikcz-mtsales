import { Alert, Button, Checkbox, Group, Modal, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Text, Textarea, TextInput } from '@mantine/core';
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

/** Hovor po kliknutí na číslo: předvyplní formulář a propojí zápis s pokusem o hovor (SPEC 6.6). */
export interface CallPrefill {
  attemptId: string | null;
  contactId: string | null;
  durationMin: number | null;
  /** „Nevolal(a) jsem“ – zahodí pokus o hovor. */
  onDismiss?: () => void;
}

/** Zápis aktivity (hovor, schůzka…) s volitelným dalším krokem. */
export function ActivityForm(props: { companyId: string; dealId?: string; call?: CallPrefill; title?: string; onClose: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const mobile = useMediaQuery('(max-width: 48em)');
  const company = useQuery(trpc.customers.get.queryOptions({ id: props.companyId }));
  const deals = useQuery(trpc.pipeline.list.queryOptions({ scope: 'all', companyId: props.companyId }));
  const [type, setType] = useState<ActivityType>('call');
  const [when, setWhen] = useState(localNow());
  const [duration, setDuration] = useState<number | string>(props.call?.durationMin ?? '');
  const [outcome, setOutcome] = useState<string | null>('reached');
  const [note, setNote] = useState('');
  const [contactId, setContactId] = useState<string | null>(props.call?.contactId ?? null);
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
      callAttemptId: props.call?.attemptId && type === 'call' ? props.call.attemptId : undefined,
    });

  return (
    <Modal opened onClose={props.onClose} title={props.title ?? cs.activities.log} fullScreen={mobile} size="lg">
      <Stack>
        {props.call && company.data && (
          <Text fw={600} data-testid="call-company">
            {company.data.name}
          </Text>
        )}
        {!props.call && (
        <SegmentedControl
          value={type}
          onChange={(v) => setType(v as ActivityType)}
          data={ACTIVITY_TYPES.map((t) => ({ value: t, label: ACTIVITY_LABELS[t] }))}
          fullWidth
          orientation={mobile ? 'vertical' : 'horizontal'}
        />
        )}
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
          {props.call?.onDismiss && (
            <Button variant="subtle" color="gray" onClick={props.call.onDismiss} mr="auto">
              {cs.calls.dismiss}
            </Button>
          )}
          <Button variant="default" onClick={props.onClose}>
            {props.call ? cs.calls.later : cs.common.cancel}
          </Button>
          <Button onClick={save} loading={create.isPending} disabled={planNext && !nextStepValid(next)}>
            {cs.common.save}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
