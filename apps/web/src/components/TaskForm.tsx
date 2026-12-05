import { Alert, Button, Group, Modal, Stack, Textarea } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { cs } from '@mtsales/shared';
import { errorMessage, useTRPC } from '../lib/trpc';
import { defaultNextStep, NextStepFields, nextStepPayload, nextStepValid } from './NextStepFields';

/** Nový ruční úkol (k firmě nebo obchodu). */
export function TaskForm(props: { companyId?: string; dealId?: string; onClose: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const mobile = useMediaQuery('(max-width: 48em)');
  const [value, setValue] = useState(defaultNextStep());
  const [note, setNote] = useState('');
  const create = useMutation(
    trpc.tasks.create.mutationOptions({
      onSuccess: async () => {
        await qc.invalidateQueries();
        props.onClose();
      },
    }),
  );
  return (
    <Modal opened onClose={props.onClose} title={cs.tasks.add} fullScreen={!!mobile}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate({
            ...nextStepPayload(value),
            note: note.trim() || null,
            companyId: props.companyId ?? null,
            dealId: props.dealId ?? null,
          });
        }}
      >
        <Stack>
          <NextStepFields value={value} onChange={setValue} label={cs.tasks.title} />
          <Textarea label={cs.activities.note} value={note} onChange={(e) => setNote(e.currentTarget.value)} autosize minRows={2} />
          {create.error && <Alert color="red">{errorMessage(create.error)}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" onClick={props.onClose}>
              {cs.common.cancel}
            </Button>
            <Button type="submit" loading={create.isPending} disabled={!nextStepValid(value)}>
              {cs.common.save}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
