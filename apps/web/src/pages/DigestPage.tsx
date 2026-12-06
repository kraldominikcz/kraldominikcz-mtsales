import { Alert, Anchor, Badge, Card, Center, Group, List, Loader, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { cs, plural, type DigestTaskItem } from '@mtsales/shared';
import { ScoreRing, WeeklyBars } from '../components/Discipline';
import { formatCzk, formatDate, formatDateTime } from '../lib/format';
import { errorMessage, useTRPC } from '../lib/trpc';

function Section({ title, count, children, color }: { title: string; count?: number; children: ReactNode; color?: string }) {
  return (
    <Card withBorder radius="lg" padding="lg">
      <Group justify="space-between" mb="xs">
        <Text fw={700} c={color}>
          {title}
        </Text>
        {count !== undefined && (
          <Badge variant="light" color={color ?? 'gray'}>
            {count}
          </Badge>
        )}
      </Group>
      {children}
    </Card>
  );
}

function Tasks({ items }: { items: DigestTaskItem[] }) {
  if (items.length === 0)
    return (
      <Text size="sm" c="dimmed">
        {cs.tasks.nothing}
      </Text>
    );
  return (
    <List size="sm" spacing={4}>
      {items.map((t, i) => (
        <List.Item key={i}>
          <Anchor component={Link} to={t.url} size="sm">
            {t.title}
          </Anchor>
          {t.companyName && <Text span size="sm" c="dimmed">{` – ${t.companyName}`}</Text>}
          {t.dueTime && <Text span size="sm">{` (${t.dueTime})`}</Text>}
          {t.dueDate && <Text span size="xs" c="dimmed">{` · ${formatDate(t.dueDate)}`}</Text>}
        </List.Item>
      ))}
    </List>
  );
}

/** Ranní / večerní přehled (SPEC 6.4.2) – otevře se z upozornění nebo e-mailu. */
export function DigestPage() {
  const { id = '' } = useParams();
  const trpc = useTRPC();
  const q = useQuery(trpc.notifications.digest.queryOptions({ id }));
  if (q.isLoading)
    return (
      <Center p="xl">
        <Loader />
      </Center>
    );
  if (q.error || !q.data) return <Alert color="red">{errorMessage(q.error)}</Alert>;
  const p = q.data.payload;
  const evening = p.kind === 'evening';
  const pl = p.pipeline;

  return (
    <Stack>
      <div>
        <Title order={1}>{evening ? cs.notifications.digestEvening : cs.notifications.digestMorning}</Title>
        <Text c="dimmed">{formatDate(p.day)}</Text>
      </div>

      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Card withBorder radius="lg" padding="lg">
          <Group wrap="nowrap" gap="lg">
            <ScoreRing score={p.score} size={96} />
            <Text fw={700}>{cs.discipline.score}</Text>
          </Group>
        </Card>
        <Card withBorder radius="lg" padding="lg">
          <Text fw={700} mb="xs">
            {cs.discipline.weekly}
          </Text>
          <WeeklyBars weekly={p.weekly} />
        </Card>
      </SimpleGrid>

      {evening && (
        <Section title="Dnes">
          <SimpleGrid cols={{ base: 3, sm: 6 }} data-testid="digest-today">
            {[
              ['Hovory', p.today.calls],
              ['Dovoláno', p.today.reached],
              ['Schůzky', p.today.meetings],
              ['E-maily', p.today.emails],
              ['Nabídky', p.today.offers],
              ['Doporučení', p.today.referrals],
            ].map(([label, n]) => (
              <div key={label}>
                <Text size="xl" fw={800}>
                  {n}
                </Text>
                <Text size="xs" c="dimmed">
                  {label}
                </Text>
              </div>
            ))}
          </SimpleGrid>
        </Section>
      )}

      {p.overdue.length > 0 && (
        <Section title={cs.tasks.overdue} count={p.overdue.length} color="red">
          <Tasks items={p.overdue} />
        </Section>
      )}
      <Section title={evening ? 'Nesplněné z dneška' : 'Dnes v plánu'} count={p.todayTasks.length}>
        <Tasks items={p.todayTasks} />
        {evening && (
          <Text size="sm" mt="xs">
            Na zítřek: {p.tomorrowCount} {plural(p.tomorrowCount, 'úkol', 'úkoly', 'úkolů')}.
          </Text>
        )}
      </Section>

      {p.unloggedCalls.length > 0 && (
        <Section title={cs.calls.unlogged} count={p.unloggedCalls.length} color="grape">
          <List size="sm" spacing={4}>
            {p.unloggedCalls.map((c, i) => (
              <List.Item key={i}>
                {c.companyName} <Text span size="xs" c="dimmed">· {formatDateTime(c.startedAt)}</Text>
              </List.Item>
            ))}
          </List>
          <Anchor component={Link} to="/" size="sm" mt="xs" display="block">
            Zapsat v Můj den
          </Anchor>
        </Section>
      )}

      <Section title="Rozpracované obchody">
        {pl.stages.length === 0 && (
          <Text size="sm" c="dimmed">
            Žádné rozpracované obchody.
          </Text>
        )}
        <Stack gap={4}>
          {pl.stages.map((s) => (
            <Group key={s.name} justify="space-between">
              <Text size="sm">{s.name}</Text>
              <Text size="sm" fw={600}>
                {s.count} · {formatCzk(s.value)}/měs.
              </Text>
            </Group>
          ))}
        </Stack>
        {pl.stale.length > 0 && (
          <>
            <Text size="sm" fw={600} mt="sm" c="orange.8">
              Bez aktivity déle než {pl.staleDays} dní
            </Text>
            <List size="sm" spacing={4}>
              {pl.stale.map((d, i) => (
                <List.Item key={i}>
                  <Anchor component={Link} to={d.url} size="sm">
                    {d.title}
                  </Anchor>{' '}
                  <Text span size="sm" c="dimmed">
                    – {d.companyName} ({d.days} dní)
                  </Text>
                </List.Item>
              ))}
            </List>
          </>
        )}
        {evening && (pl.moved > 0 || pl.won.length > 0 || pl.lost.length > 0) && (
          <>
            <Text size="sm" fw={600} mt="sm">
              Dnes v obchodech: posunuto {pl.moved}
            </Text>
            <List size="sm" spacing={4}>
              {pl.won.map((d, i) => (
                <List.Item key={`w${i}`}>
                  <Text span c="green.8" fw={600} size="sm">
                    Vyhráno:
                  </Text>{' '}
                  {d.title} ({formatCzk(d.value)}/měs.)
                </List.Item>
              ))}
              {pl.lost.map((d, i) => (
                <List.Item key={`l${i}`}>
                  <Text span c="dimmed" fw={600} size="sm">
                    Prohráno:
                  </Text>{' '}
                  {d.title}
                  {d.reason ? ` – ${d.reason}` : ''}
                </List.Item>
              ))}
            </List>
          </>
        )}
      </Section>

      {p.escalations && p.escalations.length > 0 && (
        <Section title="Eskalace" count={p.escalations.length} color="red">
          <List size="sm" spacing={4}>
            {p.escalations.map((e, i) => (
              <List.Item key={i}>
                {e.title} – {e.assignee} <Text span size="xs" c="dimmed">(termín {formatDate(e.dueDate)})</Text>
              </List.Item>
            ))}
          </List>
        </Section>
      )}

      {p.team && (
        <Section title="Tým">
          <Table.ScrollContainer minWidth={520}>
            <Table striped data-testid="digest-team">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Jméno</Table.Th>
                  <Table.Th>Skóre</Table.Th>
                  <Table.Th>Hovory</Table.Th>
                  <Table.Th>Schůzky</Table.Th>
                  <Table.Th>Nabídky</Table.Th>
                  <Table.Th>Po termínu</Table.Th>
                  <Table.Th>Nezapsané</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {p.team.map((r) => (
                  <Table.Tr key={r.name}>
                    <Table.Td>{r.name}</Table.Td>
                    <Table.Td fw={700}>{r.score}</Table.Td>
                    <Table.Td>
                      {r.calls.done}/{r.calls.target}
                    </Table.Td>
                    <Table.Td>
                      {r.meetings.done}/{r.meetings.target}
                    </Table.Td>
                    <Table.Td>
                      {r.offers.done}/{r.offers.target}
                    </Table.Td>
                    <Table.Td c={r.overdueTasks ? 'red' : undefined}>{r.overdueTasks}</Table.Td>
                    <Table.Td c={r.unloggedCalls ? 'grape' : undefined}>{r.unloggedCalls}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Section>
      )}

      {p.lastWeek && (
        <Section title={`Minulý týden (${formatDate(p.lastWeek.from)} – ${formatDate(p.lastWeek.to)})`}>
          <Table.ScrollContainer minWidth={520}>
            <Table striped>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Jméno</Table.Th>
                  <Table.Th>Skóre</Table.Th>
                  <Table.Th>Hovory</Table.Th>
                  <Table.Th>Schůzky</Table.Th>
                  <Table.Th>Nabídky</Table.Th>
                  <Table.Th>E-maily</Table.Th>
                  <Table.Th>Doporučení</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {p.lastWeek.rows.map((r) => (
                  <Table.Tr key={r.name}>
                    <Table.Td>{r.name}</Table.Td>
                    <Table.Td fw={700}>{r.score}</Table.Td>
                    <Table.Td>{r.calls}</Table.Td>
                    <Table.Td>{r.meetings}</Table.Td>
                    <Table.Td>{r.offers}</Table.Td>
                    <Table.Td>{r.emails}</Table.Td>
                    <Table.Td>{r.referrals}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Section>
      )}
    </Stack>
  );
}
