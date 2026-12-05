import { Alert, Badge, Button, Card, Center, Group, Loader, Stack, Text, Timeline } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { ACTIVITY_LABELS, CALL_OUTCOME_LABELS, cs, type ActivityDto, type CompanyDetail, type DealCard } from '@mtsales/shared';
import { ActivityForm } from '../../components/ActivityForm';
import { DealForm } from '../../components/DealForm';
import { TaskForm } from '../../components/TaskForm';
import { TaskItem } from '../../components/TaskItem';
import { formatCzk, formatDate, formatDateTime } from '../../lib/format';
import { errorMessage, useTRPC } from '../../lib/trpc';

const ACTIVITY_COLORS: Record<ActivityDto['type'], string> = {
  call: 'blue',
  meeting: 'grape',
  email: 'cyan',
  offer: 'brand',
  referral: 'green',
  note: 'gray',
};

function DealRow({ deal }: { deal: DealCard }) {
  const color = deal.stageKind === 'won' ? 'green' : deal.stageKind === 'lost' ? 'gray' : 'brand';
  return (
    <Card withBorder radius="md" padding="sm" component={Link} to={`/obchody/${deal.id}`} data-testid="company-deal">
      <Group justify="space-between" wrap="nowrap">
        <div>
          <Text fw={600} size="sm">
            {deal.title}
          </Text>
          <Text size="xs" c="dimmed">
            {deal.nextStep ? `${cs.deals.nextStep}: ${deal.nextStep.title} (${formatDate(deal.nextStep.dueDate)})` : deal.ownerName}
          </Text>
        </div>
        <Stack gap={2} align="flex-end">
          <Badge variant="light" color={color} size="sm">
            {deal.stageKind === 'won' ? cs.deals.won : deal.stageKind === 'lost' ? cs.deals.lost : 'otevřený'}
          </Badge>
          {deal.monthlyValue > 0 && <Text size="xs">{formatCzk(deal.monthlyValue)}/měs.</Text>}
        </Stack>
      </Group>
    </Card>
  );
}

/** Záložka Historie: obchody, úkoly a časová osa aktivit firmy (SPEC 6.3, 6.5). */
export function HistoryTab({ company }: { company: CompanyDetail }) {
  const trpc = useTRPC();
  const history = useQuery(trpc.activities.companyHistory.queryOptions({ companyId: company.id }));
  const deals = useQuery({ ...trpc.pipeline.list.queryOptions({ scope: 'all', companyId: company.id }), enabled: company.canEdit });
  const [dialog, setDialog] = useState<'activity' | 'task' | 'deal' | null>(null);

  if (history.isLoading)
    return (
      <Center p="xl">
        <Loader />
      </Center>
    );
  if (history.error || !history.data) return <Alert color="red">{errorMessage(history.error)}</Alert>;
  const h = history.data;

  if (!h.canSeeDetails)
    return (
      <Card withBorder radius="lg" padding="lg">
        <Text fw={600}>
          {cs.activities.lastActivity}: {h.lastActivityAt ? formatDateTime(h.lastActivityAt) : 'žádná'}
        </Text>
        <Text size="sm" c="dimmed">
          {cs.activities.hidden}
        </Text>
      </Card>
    );

  const openTasks = h.tasks.filter((t) => t.status === 'open');
  return (
    <Stack>
      {company.canEdit && (
        <Group gap="xs">
          <Button onClick={() => setDialog('activity')}>{cs.activities.log}</Button>
          <Button variant="default" onClick={() => setDialog('task')}>
            {cs.tasks.add}
          </Button>
          <Button variant="default" onClick={() => setDialog('deal')}>
            {cs.deals.add}
          </Button>
        </Group>
      )}

      {(deals.data?.length ?? 0) > 0 && (
        <Stack gap="xs">
          <Text fw={700}>{cs.deals.title}</Text>
          {deals.data!.map((d) => (
            <DealRow key={d.id} deal={d} />
          ))}
        </Stack>
      )}

      <Card withBorder radius="lg" padding="lg">
        <Text fw={700} mb="xs">
          Otevřené úkoly
        </Text>
        <Stack gap="sm">
          {openTasks.length === 0 && (
            <Text size="sm" c="dimmed">
              {cs.tasks.nothing}
            </Text>
          )}
          {openTasks.map((t) => (
            <TaskItem key={t.id} task={t} showCompany={false} />
          ))}
        </Stack>
      </Card>

      <Card withBorder radius="lg" padding="lg">
        <Text fw={700} mb="md">
          Aktivity
        </Text>
        {h.activities.length === 0 ? (
          <Text size="sm" c="dimmed">
            {cs.activities.empty}
          </Text>
        ) : (
          <Timeline bulletSize={14} lineWidth={2}>
            {h.activities.map((a) => (
              <Timeline.Item
                key={a.id}
                color={ACTIVITY_COLORS[a.type]}
                title={
                  <Group gap={6}>
                    <Text fw={600} size="sm">
                      {ACTIVITY_LABELS[a.type]}
                    </Text>
                    {a.outcome && (
                      <Badge size="xs" variant="light" color={a.outcome === 'reached' ? 'green' : 'gray'}>
                        {CALL_OUTCOME_LABELS[a.outcome as keyof typeof CALL_OUTCOME_LABELS] ?? a.outcome}
                      </Badge>
                    )}
                    {a.durationMin ? (
                      <Text size="xs" c="dimmed">
                        {a.durationMin} min
                      </Text>
                    ) : null}
                  </Group>
                }
                data-testid="activity"
              >
                <Text size="xs" c="dimmed">
                  {formatDateTime(a.occurredAt)} · {a.userName}
                  {a.contactName ? ` · ${a.contactName}` : ''}
                  {a.dealTitle ? ` · ${a.dealTitle}` : ''}
                </Text>
                {a.note && (
                  <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                    {a.note}
                  </Text>
                )}
                {a.referredCompanyId && (
                  <Text size="sm">
                    Doporučil(a): <Link to={`/zakaznici/${a.referredCompanyId}`}>{a.referredCompanyName}</Link>
                  </Text>
                )}
              </Timeline.Item>
            ))}
          </Timeline>
        )}
      </Card>

      {dialog === 'activity' && <ActivityForm companyId={company.id} onClose={() => setDialog(null)} />}
      {dialog === 'task' && <TaskForm companyId={company.id} onClose={() => setDialog(null)} />}
      {dialog === 'deal' && <DealForm companyId={company.id} onClose={() => setDialog(null)} />}
    </Stack>
  );
}
