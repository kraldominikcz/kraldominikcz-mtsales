import { Affix, Button, CloseButton, Group, Paper, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { cs } from '@mtsales/shared';
import { callTracker, estimatedMinutes, installCallTracker, useTrackedCall } from '../lib/callTracker';
import { useTRPC } from '../lib/trpc';
import { ActivityForm } from './ActivityForm';

/**
 * Po návratu z hovoru otevře „Jak dopadl hovor?“ (SPEC 6.6). Dokud se uživatel nevrátí,
 * ukazuje lištu „Probíhá hovor – Zapsat hovor“ (na počítači aplikace do pozadí neodchází).
 */
export function AfterCallPrompt() {
  const call = useTrackedCall();
  const mobile = useMediaQuery('(max-width: 48em)');
  const trpc = useTRPC();
  const qc = useQueryClient();
  useEffect(() => installCallTracker(), []);
  const pending = useQuery({ ...trpc.calls.pending.queryOptions(), enabled: !!call?.returnedAt && !call.attemptId });
  const dismiss = useMutation(
    trpc.calls.dismiss.mutationOptions({
      onSuccess: async () => {
        callTracker.clear();
        await qc.invalidateQueries();
      },
    }),
  );
  if (!call) return null;

  if (!call.returnedAt)
    return (
      <Affix position={{ bottom: mobile ? 80 : 24, right: 16 }} zIndex={150}>
        <Paper withBorder shadow="md" radius="lg" p="sm" data-testid="call-bar">
          <Group gap="sm" wrap="nowrap">
            <Text size="sm" fw={600}>
              {cs.calls.inProgress}
            </Text>
            <Button size="xs" onClick={() => callTracker.finishNow()}>
              {cs.calls.logNow}
            </Button>
            <CloseButton aria-label={cs.common.cancel} onClick={() => callTracker.clear()} />
          </Group>
        </Paper>
      </Affix>
    );

  const attemptId = call.attemptId ?? pending.data?.filter((p) => p.companyId === call.companyId).at(-1)?.id ?? null;
  return (
    <ActivityForm
      key={attemptId ?? 'call'}
      companyId={call.companyId}
      title={cs.calls.afterCall}
      call={{
        attemptId,
        contactId: call.contactId,
        durationMin: estimatedMinutes(call),
        onDismiss: attemptId
          ? () => {
              dismiss.mutate({ id: attemptId });
              notifications.show({ message: 'Hovor zahozen.' });
            }
          : undefined,
      }}
      onClose={() => callTracker.clear()}
    />
  );
}
