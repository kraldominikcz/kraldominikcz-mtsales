import { Alert, Badge, Button, Card, Group, Loader, Select, Stack, Text, TextInput, Title, UnstyledButton } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { cs, normalizeIco } from '@mtsales/shared';
import { errorMessage, useTRPC } from '../../lib/trpc';
import { useMe } from '../../lib/useMe';

/** Přidání firmy: IČO nebo název → ARES → náhled → uložit. */
export function AddCompanyPage() {
  const trpc = useTRPC();
  const navigate = useNavigate();
  const { me, can } = useMe();
  const [input, setInput] = useState('');
  const [selectedIco, setSelectedIco] = useState<string | null>(null);
  const [manualName, setManualName] = useState<string | null>(null);
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [debounced] = useDebouncedValue(input.trim(), 350);

  const typedIco = normalizeIco(debounced);
  const ico = selectedIco ?? typedIco;
  const isNameSearch = !typedIco && debounced.length >= 2 && !/^\d+$/.test(debounced);

  // Vždy čerstvé: jestli firma už v mtSALES je, se mohlo změnit před chvílí (kolega ji právě založil).
  const search = useQuery({
    ...trpc.customers.searchRegistry.queryOptions({ query: debounced }),
    enabled: isNameSearch && !selectedIco,
    staleTime: 0,
  });
  const lookup = useQuery({
    ...trpc.customers.lookupIco.queryOptions({ ico: ico ?? '00000019' }),
    enabled: Boolean(ico),
    staleTime: 0,
  });
  const users = useQuery({ ...trpc.users.list.queryOptions(), enabled: can('customers.manageAll') });
  const qc = useQueryClient();
  const create = useMutation(
    trpc.customers.create.mutationOptions({
      onSuccess: async (r) => {
        await qc.invalidateQueries({ queryKey: trpc.customers.pathKey() });
        navigate(`/zakaznici/${r.id}`, { replace: true });
      },
    }),
  );

  const owners = (users.data ?? [])
    .filter((u) => u.isActive && (u.roles.includes('sales') || u.roles.includes('manager')))
    .map((u) => ({ value: u.id, label: u.name }));

  const r = lookup.data?.registry;
  const existing = lookup.data?.existing;

  return (
    <Stack maw={720}>
      <Title order={1}>{cs.customers.add}</Title>
      <Card withBorder radius="lg" padding="lg">
        <Stack>
          <TextInput
            label={cs.customers.icoOrName}
            placeholder="např. 08209324 nebo manageTOGETHER"
            value={input}
            onChange={(e) => {
              setInput(e.currentTarget.value);
              setSelectedIco(null);
            }}
            autoFocus
            data-testid="company-search"
          />
          {/^\d{8}$/.test(debounced.replace(/\s/g, '')) && !typedIco && <Text size="sm" c="red">Neplatné IČO (nesedí kontrolní součet).</Text>}
          {search.isFetching && <Loader size="sm" />}
          {search.error && <Alert color="red">{errorMessage(search.error)}</Alert>}
          {isNameSearch && !selectedIco && (search.data ?? []).length > 0 && (
            <Stack gap={4}>
              {search.data!.map((h) => (
                <UnstyledButton
                  key={h.ico}
                  onClick={() => setSelectedIco(h.ico)}
                  p="sm"
                  style={{ borderRadius: 8, border: '1px solid var(--mantine-color-gray-3)' }}
                >
                  <Group justify="space-between" wrap="nowrap">
                    <div>
                      <Text fw={600}>{h.name}</Text>
                      <Text size="xs" c="dimmed">
                        IČO {h.ico} · {h.address}
                      </Text>
                    </div>
                    {h.existing && <Badge variant="light">{h.existing.ownerName}</Badge>}
                  </Group>
                </UnstyledButton>
              ))}
            </Stack>
          )}
          {isNameSearch && !selectedIco && search.data?.length === 0 && !search.isFetching && (
            <Text size="sm" c="dimmed">
              V ARES nic nenalezeno.{' '}
              <Button variant="subtle" size="compact-sm" onClick={() => setManualName(debounced)}>
                Založit „{debounced}“ bez IČO
              </Button>
            </Text>
          )}
        </Stack>
      </Card>

      {lookup.isFetching && <Loader />}
      {lookup.error && <Alert color="red">{errorMessage(lookup.error)}</Alert>}
      {ico && lookup.data && !r && !existing && <Alert color="yellow">{cs.customers.notFound}</Alert>}

      {existing && (
        <Alert color="blue" title={existing.name}>
          <Stack gap="xs">
            <Text size="sm">{cs.customers.exists(existing.ownerName)}</Text>
            <Button size="xs" w="fit-content" onClick={() => navigate(`/zakaznici/${existing.id}`)}>
              {cs.customers.open}
            </Button>
          </Stack>
        </Alert>
      )}

      {r && !existing && (
        <Card withBorder radius="lg" padding="lg" data-testid="registry-preview">
          <Stack gap="xs">
            <Group justify="space-between">
              <Text fw={700} size="lg">
                {r.name}
              </Text>
              <Badge variant="light">IČO {r.ico}</Badge>
            </Group>
            <Text size="sm">{r.address}</Text>
            <Text size="sm" c="dimmed">
              {[r.legalForm, r.employeeCategory, r.primaryNaceName].filter(Boolean).join(' · ')}
            </Text>
            {r.dissolvedOn && <Badge color="gray">{cs.customers.dissolved}</Badge>}
            {r.persons.length > 0 && (
              <Text size="sm">
                {r.persons
                  .slice(0, 4)
                  .map((p) => `${p.firstName} ${p.lastName} (${p.role})`)
                  .join(', ')}
                {r.persons.length > 4 ? ` a další (${r.persons.length - 4})` : ''}
              </Text>
            )}
            {can('customers.manageAll') && (
              <Select
                label={cs.customers.owner}
                data={owners}
                value={ownerId ?? me?.id ?? null}
                onChange={setOwnerId}
                allowDeselect={false}
                w={280}
              />
            )}
            {create.error && <Alert color="red">{errorMessage(create.error)}</Alert>}
            <Button mt="xs" loading={create.isPending} onClick={() => create.mutate({ ico: r.ico, ownerId: ownerId ?? undefined })}>
              {cs.customers.create}
            </Button>
          </Stack>
        </Card>
      )}

      {manualName !== null && (
        <Card withBorder radius="lg" padding="lg">
          <Stack>
            <Text fw={700}>Firma bez IČO</Text>
            <TextInput label="Název" value={manualName} onChange={(e) => setManualName(e.currentTarget.value)} />
            {create.error && <Alert color="red">{errorMessage(create.error)}</Alert>}
            <Button loading={create.isPending} disabled={manualName.trim().length < 2} onClick={() => create.mutate({ name: manualName })}>
              {cs.customers.create}
            </Button>
          </Stack>
        </Card>
      )}
    </Stack>
  );
}
