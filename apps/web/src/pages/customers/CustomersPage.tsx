import { Alert, Badge, Button, Card, Center, Group, Loader, SegmentedControl, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { useDebouncedValue, useMediaQuery } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { cs, type CompanyListItem } from '@mtsales/shared';
import { commitmentBadge, formatCzk, formatDate } from '../../lib/format';
import { errorMessage, useTRPC } from '../../lib/trpc';
import { useMe } from '../../lib/useMe';

function Commitment({ date }: { date: string | null }) {
  if (!date) return <Text size="sm" c="dimmed">—</Text>;
  const b = commitmentBadge(date);
  return b.label ? (
    <Badge color={b.color} variant="light">
      {formatDate(date)}
    </Badge>
  ) : (
    <Text size="sm">{formatDate(date)}</Text>
  );
}

export function CustomersPage() {
  const trpc = useTRPC();
  const navigate = useNavigate();
  const { me, can } = useMe();
  const mobile = useMediaQuery('(max-width: 48em)');
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [query, setQuery] = useState('');
  const [debounced] = useDebouncedValue(query, 250);
  const list = useQuery(trpc.customers.list.queryOptions({ scope, query: debounced || undefined }));
  const rows = list.data ?? [];
  const open = (c: CompanyListItem) => navigate(`/zakaznici/${c.id}`);

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={1}>{cs.customers.title}</Title>
        {can('customers.create') && <Button onClick={() => navigate('/zakaznici/nova')}>{cs.customers.add}</Button>}
      </Group>
      <Group grow={mobile} align="flex-end">
        <TextInput
          placeholder={cs.customers.searchPlaceholder}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          aria-label={cs.customers.searchPlaceholder}
          style={{ flex: 1 }}
        />
        <SegmentedControl
          value={scope}
          onChange={(v) => setScope(v as 'mine' | 'all')}
          data={[
            { value: 'mine', label: cs.customers.mine },
            { value: 'all', label: cs.customers.all },
          ]}
        />
      </Group>
      {list.error && <Alert color="red">{errorMessage(list.error)}</Alert>}
      {list.isLoading ? (
        <Center p="xl">
          <Loader />
        </Center>
      ) : rows.length === 0 ? (
        <Card withBorder radius="lg" padding="lg">
          <Text c="dimmed">{cs.customers.empty}</Text>
        </Card>
      ) : mobile ? (
        rows.map((c) => (
          <Card key={c.id} withBorder radius="lg" padding="md" onClick={() => open(c)} style={{ cursor: 'pointer' }} data-testid="company-row">
            <Group justify="space-between" wrap="nowrap">
              <Text fw={700}>{c.name}</Text>
              {c.ownerId !== me?.id && <Badge variant="light" color="gray">{c.ownerName}</Badge>}
            </Group>
            <Text size="sm" c="dimmed">
              {[c.ico && `IČO ${c.ico}`, c.city].filter(Boolean).join(' · ')}
            </Text>
            {(c.mobileCount > 0 || c.monthlyTotal > 0) && (
              <Group gap="xs" mt={4}>
                <Text size="sm">{c.mobileCount} SIM · {formatCzk(c.monthlyTotal)} / měs.</Text>
                <Commitment date={c.nextCommitmentEnd} />
              </Group>
            )}
          </Card>
        ))
      ) : (
        <Card withBorder radius="lg" padding={0}>
          <Table highlightOnHover verticalSpacing="sm" horizontalSpacing="md">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Firma</Table.Th>
                <Table.Th>IČO</Table.Th>
                <Table.Th>Město</Table.Th>
                <Table.Th>{cs.customers.owner}</Table.Th>
                <Table.Th ta="right">SIM</Table.Th>
                <Table.Th ta="right">Měsíčně bez DPH</Table.Th>
                <Table.Th>Nejbližší konec závazku</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((c) => (
                <Table.Tr key={c.id} onClick={() => open(c)} style={{ cursor: 'pointer' }} data-testid="company-row">
                  <Table.Td fw={600}>{c.name}</Table.Td>
                  <Table.Td>{c.ico ?? '—'}</Table.Td>
                  <Table.Td>{c.city ?? '—'}</Table.Td>
                  <Table.Td>{c.ownerName}</Table.Td>
                  <Table.Td ta="right">{c.mobileCount || '—'}</Table.Td>
                  <Table.Td ta="right">{c.monthlyTotal ? formatCzk(c.monthlyTotal) : '—'}</Table.Td>
                  <Table.Td>
                    <Commitment date={c.nextCommitmentEnd} />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
    </Stack>
  );
}
