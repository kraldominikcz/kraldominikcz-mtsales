import { Alert, Badge, Button, Card, Center, Group, Loader, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { cs, type DisciplineDto, type TaskDto } from '@mtsales/shared';
import { DealForm } from '../components/DealForm';
import { scoreColor, ScoreRing, WeeklyBars } from '../components/Discipline';
import { PasskeyOffer } from '../components/PasskeysCard';
import { TaskItem } from '../components/TaskItem';
import { errorMessage, useTRPC } from '../lib/trpc';
import { useMe } from '../lib/useMe';

function ScoreCard({ d }: { d: DisciplineDto }) {
  const mobile = useMediaQuery('(max-width: 48em)');
  const parts = [
    { label: cs.discipline.nextSteps, value: d.parts.nextSteps },
    { label: cs.discipline.overdue, value: d.parts.overdue },
    { label: cs.discipline.activity, value: d.parts.activity },
  ];
  return (
    <Card withBorder radius="lg" padding="lg">
      <Group align="center" wrap="nowrap" gap="lg">
        <ScoreRing score={d.score} size={mobile ? 96 : 120} />
        <Stack gap={6} style={{ flex: 1 }}>
          <Text fw={700}>{cs.discipline.score}</Text>
          {parts.map((p) => (
            <Group key={p.label} justify="space-between" gap={4} wrap="nowrap">
              <Text size="sm" c="dimmed">
                {p.label}
              </Text>
              <Badge variant="light" color={scoreColor(p.value)} style={{ flexShrink: 0 }}>
                {p.value} %
              </Badge>
            </Group>
          ))}
        </Stack>
      </Group>
    </Card>
  );
}

function TaskSection({ title, tasks, color }: { title: string; tasks: TaskDto[]; color?: string }) {
  return (
    <Card withBorder radius="lg" padding="lg" data-testid={`tasks-${title}`}>
      <Group justify="space-between" mb="xs">
        <Text fw={700} c={color}>
          {title}
        </Text>
        <Badge variant="light" color={color ?? 'gray'}>
          {tasks.length}
        </Badge>
      </Group>
      <Stack gap="sm">
        {tasks.length === 0 && (
          <Text size="sm" c="dimmed">
            {cs.tasks.nothing}
          </Text>
        )}
        {tasks.map((t) => (
          <TaskItem key={t.id} task={t} />
        ))}
      </Stack>
    </Card>
  );
}

export function MyDayPage() {
  const trpc = useTRPC();
  const navigate = useNavigate();
  const { me, isLoading } = useMe();
  const day = useQuery(trpc.discipline.myDay.queryOptions());
  const [creating, setCreating] = useState(false);
  if (isLoading || !me || day.isLoading)
    return (
      <Center p="xl">
        <Loader />
      </Center>
    );
  if (day.error || !day.data) return <Alert color="red">{errorMessage(day.error)}</Alert>;
  const { discipline: d, overdue, today, upcoming } = day.data;

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={1}>{cs.myDay.greeting(me.name.split(' ')[0] ?? me.name)}</Title>
        <Group gap="xs">
          <Button variant="default" onClick={() => navigate('/zakaznici')}>
            {cs.activities.log}
          </Button>
          <Button onClick={() => setCreating(true)} disabled={d.blocked}>
            {cs.deals.add}
          </Button>
        </Group>
      </Group>
      {d.blocked && (
        <Alert color="red" variant="filled" title="Nejdřív dořeš" data-testid="blocked">
          {cs.deals.blocked(d.overdueTasks)}
        </Alert>
      )}
      <PasskeyOffer />
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <ScoreCard d={d} />
        <Card withBorder radius="lg" padding="lg">
          <Text fw={700} mb="xs">
            {cs.discipline.weekly}
          </Text>
          <WeeklyBars weekly={d.weekly} />
        </Card>
      </SimpleGrid>
      {overdue.length > 0 && <TaskSection title={cs.tasks.overdue} tasks={overdue} color="red" />}
      <TaskSection title={cs.tasks.today} tasks={today} />
      <TaskSection title={cs.tasks.upcoming} tasks={upcoming} />
      {creating && <DealForm onClose={() => setCreating(false)} />}
    </Stack>
  );
}
