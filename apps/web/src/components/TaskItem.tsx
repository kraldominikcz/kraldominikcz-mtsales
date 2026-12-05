import { Alert, Anchor, Badge, Button, Checkbox, Group, Modal, Stack, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { cs, NEXT_STEP_REQUIRED, type TaskDto } from '@mtsales/shared';
import { formatDate } from '../lib/format';
import { errorMessage, useTRPC } from '../lib/trpc';
import { defaultNextStep, NextStepFields, nextStepPayload, nextStepValid } from './NextStepFields';

/** Úkol se zaškrtnutím „hotovo“. U posledního kroku obchodu si vyžádá další krok (SPEC 6.4.1 bod 3). */
export function TaskItem({ task, showCompany = true }: { task: TaskDto; showCompany?: boolean }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const mobile = useMediaQuery('(max-width: 48em)');
  const [needNext, setNeedNext] = useState(false);
  const [next, setNext] = useState(defaultNextStep());
  const refresh = () => qc.invalidateQueries();
  const complete = useMutation(
    trpc.tasks.complete.mutationOptions({
      onSuccess: () => {
        setNeedNext(false);
        void refresh();
      },
      onError: (e) => {
        if (errorMessage(e) === NEXT_STEP_REQUIRED) setNeedNext(true);
      },
    }),
  );
  const done = task.status !== 'open';

  return (
    <Group justify="space-between" wrap="nowrap" align="flex-start" data-testid="task-item">
      <Group wrap="nowrap" align="flex-start" gap="sm">
        <Checkbox
          mt={2}
          checked={done}
          disabled={done || complete.isPending}
          onChange={() => complete.mutate({ id: task.id })}
          aria-label={cs.tasks.done}
        />
        <div>
          <Text fw={600} td={done ? 'line-through' : undefined} c={done ? 'dimmed' : undefined}>
            {task.title}
          </Text>
          <Text size="xs" c="dimmed">
            {showCompany && task.companyId && (
              <Anchor component={Link} to={`/zakaznici/${task.companyId}`} size="xs">
                {task.companyName}
              </Anchor>
            )}
            {task.dealId && (
              <>
                {showCompany && task.companyId ? ' · ' : ''}
                <Anchor component={Link} to={`/obchody/${task.dealId}`} size="xs">
                  {task.dealTitle}
                </Anchor>
              </>
            )}
          </Text>
        </div>
      </Group>
      <Badge color={task.overdue ? 'red' : 'gray'} variant={task.overdue ? 'filled' : 'light'} style={{ flexShrink: 0 }}>
        {formatDate(task.dueDate)}
        {task.dueTime ? ` ${task.dueTime}` : ''}
      </Badge>
      {complete.error && errorMessage(complete.error) !== NEXT_STEP_REQUIRED && <Alert color="red">{errorMessage(complete.error)}</Alert>}
      {needNext && (
        <Modal opened onClose={() => setNeedNext(false)} title={cs.tasks.nextStepTitle} fullScreen={mobile}>
          <Stack>
            <Text size="sm">{cs.tasks.nextStepHint}</Text>
            <NextStepFields value={next} onChange={setNext} />
            <Group justify="space-between">
              {task.dealId && (
                <Anchor component={Link} to={`/obchody/${task.dealId}`} size="sm">
                  Raději obchod uzavřít
                </Anchor>
              )}
              <Button
                disabled={!nextStepValid(next)}
                loading={complete.isPending}
                onClick={() => complete.mutate({ id: task.id, nextStep: nextStepPayload(next) })}
              >
                {cs.common.save}
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </Group>
  );
}
