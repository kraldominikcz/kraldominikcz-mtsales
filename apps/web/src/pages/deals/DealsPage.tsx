import { Alert, Badge, Button, Card, Center, Group, Loader, ScrollArea, SegmentedControl, Stack, Table, Text, Title } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type DragEvent } from 'react';
import { useNavigate } from 'react-router';
import { cs, type DealCard, type StageDto } from '@mtsales/shared';
import { DealForm } from '../../components/DealForm';
import { formatCzk, formatDate } from '../../lib/format';
import { errorMessage, useTRPC } from '../../lib/trpc';
import { useMe } from '../../lib/useMe';

function NextStepBadge({ deal }: { deal: DealCard }) {
  if (deal.stageKind !== 'open') return null;
  if (!deal.nextStep)
    return (
      <Badge color="red" variant="filled" size="sm">
        {cs.deals.noNextStep}
      </Badge>
    );
  return (
    <Badge color={deal.nextStep.overdue ? 'red' : 'gray'} variant={deal.nextStep.overdue ? 'filled' : 'light'} size="sm" title={deal.nextStep.title}>
      {formatDate(deal.nextStep.dueDate)}
    </Badge>
  );
}

function DealCardView({ deal, showOwner, onOpen }: { deal: DealCard; showOwner: boolean; onOpen: () => void }) {
  const onDragStart = (e: DragEvent) => e.dataTransfer.setData('text/deal-id', deal.id);
  return (
    <Card withBorder radius="md" padding="sm" draggable onDragStart={onDragStart} onClick={onOpen} style={{ cursor: 'pointer' }} data-testid="deal-card">
      <Text fw={700} size="sm" lineClamp={1}>
        {deal.companyName}
      </Text>
      <Text size="sm" lineClamp={2}>
        {deal.title}
      </Text>
      <Group justify="space-between" mt={6} gap={4}>
        <Text size="xs" fw={600}>
          {deal.monthlyValue ? `${formatCzk(deal.monthlyValue)}/měs.` : '—'}
        </Text>
        <NextStepBadge deal={deal} />
      </Group>
      {deal.nextStep && (
        <Text size="xs" c="dimmed" lineClamp={1}>
          {deal.nextStep.title}
        </Text>
      )}
      {showOwner && (
        <Text size="xs" c="dimmed">
          {deal.ownerName}
        </Text>
      )}
    </Card>
  );
}

export function DealsPage() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { can } = useMe();
  const mobile = useMediaQuery('(max-width: 48em)');
  const [view, setView] = useState<'board' | 'list' | null>(null);
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [creating, setCreating] = useState(false);
  const stages = useQuery(trpc.pipeline.stages.queryOptions());
  const deals = useQuery(trpc.pipeline.list.queryOptions({ scope }));
  const move = useMutation(
    trpc.pipeline.move.mutationOptions({
      onSuccess: () => qc.invalidateQueries({ queryKey: trpc.pipeline.pathKey() }),
      onError: (e) => notifications.show({ color: 'red', title: 'Obchod nejde posunout', message: errorMessage(e), autoClose: 8000 }),
    }),
  );
  const currentView = view ?? (mobile ? 'list' : 'board');
  const openStages = (stages.data ?? []).filter((s) => s.kind === 'open');
  const all = deals.data ?? [];
  const open = all.filter((d) => d.stageKind === 'open');
  const closed = all.filter((d) => d.stageKind !== 'open');

  const onDrop = (stage: StageDto) => (e: DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/deal-id');
    const deal = all.find((d) => d.id === id);
    if (deal && deal.stageId !== stage.id) move.mutate({ id, stageId: stage.id });
  };

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={1}>{cs.deals.title}</Title>
        <Button onClick={() => setCreating(true)}>{cs.deals.add}</Button>
      </Group>
      <Group>
        <SegmentedControl
          value={currentView}
          onChange={(v) => setView(v as 'board' | 'list')}
          data={[
            { value: 'board', label: cs.deals.board },
            { value: 'list', label: cs.deals.list },
          ]}
        />
        {can('customers.manageAll') && (
          <SegmentedControl
            value={scope}
            onChange={(v) => setScope(v as 'mine' | 'all')}
            data={[
              { value: 'mine', label: cs.deals.mine },
              { value: 'all', label: cs.deals.all },
            ]}
          />
        )}
      </Group>
      {deals.error && <Alert color="red">{errorMessage(deals.error)}</Alert>}
      {deals.isLoading || stages.isLoading ? (
        <Center p="xl">
          <Loader />
        </Center>
      ) : all.length === 0 ? (
        <Card withBorder radius="lg" padding="lg">
          <Text c="dimmed">{cs.deals.empty}</Text>
        </Card>
      ) : currentView === 'board' ? (
        <ScrollArea type="auto" offsetScrollbars>
          <Group align="flex-start" wrap="nowrap" gap="sm">
            {openStages.map((s) => {
              const items = open.filter((d) => d.stageId === s.id);
              const sum = items.reduce((a, d) => a + d.monthlyValue, 0);
              return (
                <Stack
                  key={s.id}
                  w={250}
                  miw={250}
                  gap="xs"
                  p="xs"
                  bg="gray.1"
                  style={{ borderRadius: 12, minHeight: 300 }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={onDrop(s)}
                  data-testid="stage-column"
                >
                  <Group justify="space-between">
                    <Text fw={700} size="sm">
                      {s.name} ({items.length})
                    </Text>
                    <Text size="xs" c="dimmed">
                      {sum ? formatCzk(sum) : ''}
                    </Text>
                  </Group>
                  {items.map((d) => (
                    <DealCardView key={d.id} deal={d} showOwner={scope === 'all'} onOpen={() => navigate(`/obchody/${d.id}`)} />
                  ))}
                </Stack>
              );
            })}
          </Group>
        </ScrollArea>
      ) : mobile ? (
        <Stack gap="sm">
          {openStages.map((s) => {
            const items = open.filter((d) => d.stageId === s.id);
            if (items.length === 0) return null;
            return (
              <Stack key={s.id} gap={6}>
                <Text fw={700} size="sm" c="dimmed">
                  {s.name} ({items.length})
                </Text>
                {items.map((d) => (
                  <DealCardView key={d.id} deal={d} showOwner={scope === 'all'} onOpen={() => navigate(`/obchody/${d.id}`)} />
                ))}
              </Stack>
            );
          })}
        </Stack>
      ) : (
        <Card withBorder radius="lg" padding={0}>
          <Table highlightOnHover verticalSpacing="sm" horizontalSpacing="md">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Firma</Table.Th>
                <Table.Th>Obchod</Table.Th>
                <Table.Th>Fáze</Table.Th>
                <Table.Th ta="right">{cs.deals.value}</Table.Th>
                <Table.Th>{cs.deals.nextStep}</Table.Th>
                {scope === 'all' && <Table.Th>{cs.customers.owner}</Table.Th>}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {open.map((d) => (
                <Table.Tr key={d.id} onClick={() => navigate(`/obchody/${d.id}`)} style={{ cursor: 'pointer' }} data-testid="deal-row">
                  <Table.Td fw={600}>{d.companyName}</Table.Td>
                  <Table.Td>{d.title}</Table.Td>
                  <Table.Td>{stages.data?.find((s) => s.id === d.stageId)?.name}</Table.Td>
                  <Table.Td ta="right">{d.monthlyValue ? formatCzk(d.monthlyValue) : '—'}</Table.Td>
                  <Table.Td>
                    <Group gap={6} wrap="nowrap">
                      <NextStepBadge deal={d} />
                      <Text size="sm" lineClamp={1}>
                        {d.nextStep?.title}
                      </Text>
                    </Group>
                  </Table.Td>
                  {scope === 'all' && <Table.Td>{d.ownerName}</Table.Td>}
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
      {closed.length > 0 && (
        <Text size="sm" c="dimmed">
          Uzavřené za 90 dní: {closed.filter((d) => d.stageKind === 'won').length} vyhraných ·{' '}
          {closed.filter((d) => d.stageKind === 'lost').length} prohraných
        </Text>
      )}
      {creating && <DealForm onClose={() => setCreating(false)} />}
    </Stack>
  );
}
