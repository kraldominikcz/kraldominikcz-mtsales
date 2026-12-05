import {
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Center,
  Group,
  Loader,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  cs,
  OPERATOR_LABELS,
  RELATION_LABELS,
  SERVICE_TYPE_LABELS,
  type CompanyDetail,
  type ContactDto,
  type RelationType,
  type ServiceDto,
} from '@mtsales/shared';
import { commitmentBadge, formatCzk, formatDate, formatPhone } from '../../lib/format';
import { errorMessage, useTRPC } from '../../lib/trpc';
import { useMe } from '../../lib/useMe';
import { ContactForm } from './ContactForm';
import { ServiceForm } from './ServiceForm';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <Text size="xs" c="dimmed" fw={600}>
        {label}
      </Text>
      <Text size="sm">{children || '—'}</Text>
    </div>
  );
}

export function CompanyPage() {
  const { id = '' } = useParams();
  const trpc = useTRPC();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { can } = useMe();
  const detail = useQuery(trpc.customers.get.queryOptions({ id }));
  // Obnoví detail i seznam (součty služeb, vlastník).
  const invalidate = () => qc.invalidateQueries({ queryKey: trpc.customers.pathKey() });
  const refresh = useMutation(
    trpc.customers.refresh.mutationOptions({
      onSuccess: () => {
        void invalidate();
        notifications.show({ color: 'green', message: 'Údaje aktualizovány z ARES.' });
      },
    }),
  );
  const remove = useMutation(trpc.customers.remove.mutationOptions({ onSuccess: () => navigate('/zakaznici') }));
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (detail.isLoading)
    return (
      <Center p="xl">
        <Loader />
      </Center>
    );
  if (detail.error || !detail.data) return <Alert color="red">{errorMessage(detail.error)}</Alert>;
  const c = detail.data;

  return (
    <Stack>
      <Anchor component={Link} to="/zakaznici" size="sm">
        ← {cs.customers.title}
      </Anchor>
      <Group justify="space-between" align="flex-start">
        <div>
          <Title order={1}>{c.name}</Title>
          <Group gap="xs" mt={4}>
            {c.ico && <Badge variant="light">IČO {c.ico}</Badge>}
            {c.inInsolvency && <Badge color="red">{cs.customers.insolvency}</Badge>}
            {c.dissolvedOn && <Badge color="gray">{cs.customers.dissolved}</Badge>}
            <Badge variant="outline" color="gray">
              {cs.customers.owner}: {c.ownerName}
            </Badge>
          </Group>
        </div>
        {c.canEdit && (
          <Group gap="xs">
            {c.ico && (
              <Button variant="default" size="xs" loading={refresh.isPending} onClick={() => refresh.mutate({ id })}>
                {cs.customers.refresh}
              </Button>
            )}
            <TransferButton company={c} onDone={invalidate} />
            {can('customers.manageAll') && (
              <Button
                size="xs"
                color="red"
                variant={confirmDelete ? 'filled' : 'subtle'}
                loading={remove.isPending}
                onClick={() => (confirmDelete ? remove.mutate({ id }) : setConfirmDelete(true))}
              >
                {confirmDelete ? 'Opravdu smazat?' : 'Smazat'}
              </Button>
            )}
          </Group>
        )}
      </Group>
      {refresh.error && <Alert color="red">{errorMessage(refresh.error)}</Alert>}
      {remove.error && <Alert color="red">{errorMessage(remove.error)}</Alert>}
      {!c.canEdit && (
        <Alert color="gray" variant="light">
          {cs.customers.readOnly}
        </Alert>
      )}

      <Tabs defaultValue="overview" keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="overview">{cs.customers.tabs.overview}</Tabs.Tab>
          <Tabs.Tab value="contacts">
            {cs.customers.tabs.contacts} ({c.contacts.length})
          </Tabs.Tab>
          <Tabs.Tab value="services">
            {cs.customers.tabs.services} ({c.services.length})
          </Tabs.Tab>
          <Tabs.Tab value="history">{cs.customers.tabs.history}</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="overview" pt="md">
          <Overview company={c} onChanged={invalidate} />
        </Tabs.Panel>
        <Tabs.Panel value="contacts" pt="md">
          <ContactsTab company={c} onChanged={invalidate} />
        </Tabs.Panel>
        <Tabs.Panel value="services" pt="md">
          <ServicesTab company={c} onChanged={invalidate} />
        </Tabs.Panel>
        <Tabs.Panel value="history" pt="md">
          <Card withBorder radius="lg" padding="lg">
            <Text c="dimmed">{cs.customers.historySoon}</Text>
          </Card>
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}

function TransferButton({ company, onDone }: { company: CompanyDetail; onDone: () => void }) {
  const trpc = useTRPC();
  const [open, setOpen] = useState(false);
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const users = useQuery({ ...trpc.users.list.queryOptions(), enabled: open });
  const transfer = useMutation(
    trpc.customers.transfer.mutationOptions({
      onSuccess: () => {
        setOpen(false);
        onDone();
        notifications.show({ color: 'green', message: 'Zákazník předán i s historií.' });
      },
    }),
  );
  if (!open)
    return (
      <Button variant="default" size="xs" onClick={() => setOpen(true)}>
        {cs.customers.transfer}
      </Button>
    );
  const options = (users.data ?? [])
    .filter((u) => u.isActive && u.id !== company.ownerId && (u.roles.includes('sales') || u.roles.includes('manager')))
    .map((u) => ({ value: u.id, label: u.name }));
  return (
    <Group gap="xs">
      <Select size="xs" placeholder="Komu" data={options} value={ownerId} onChange={setOwnerId} w={180} />
      <Button size="xs" disabled={!ownerId} loading={transfer.isPending} onClick={() => ownerId && transfer.mutate({ id: company.id, ownerId })}>
        Předat
      </Button>
      <Button size="xs" variant="subtle" color="gray" onClick={() => setOpen(false)}>
        {cs.common.cancel}
      </Button>
      {transfer.error && <Text size="xs" c="red">{errorMessage(transfer.error)}</Text>}
    </Group>
  );
}

// ---------------------------------------------------------------- Přehled

function Overview({ company: c, onChanged }: { company: CompanyDetail; onChanged: () => void }) {
  const byType = new Map<RelationType, CompanyDetail['related']>();
  for (const r of c.related) byType.set(r.type, [...(byType.get(r.type) ?? []), r]);
  return (
    <Stack>
      <Card withBorder radius="lg" padding="lg">
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
          <Field label="Sídlo">{c.addressText}</Field>
          <Field label="Právní forma">{c.legalForm}</Field>
          <Field label="DIČ">{c.dic}</Field>
          <Field label="Obor">{c.primaryNaceName}</Field>
          <Field label="Počet zaměstnanců">{c.employeeCategory}</Field>
          <Field label="Vznik">{c.foundedOn ? formatDate(c.foundedOn) : null}</Field>
        </SimpleGrid>
      </Card>
      <CompanyContactsCard company={c} onChanged={onChanged} />
      {c.internalNote !== null && <InternalNoteCard company={c} onChanged={onChanged} />}
      {c.persons.length > 0 && (
        <Card withBorder radius="lg" padding="lg">
          <Text fw={700} mb="xs">
            {cs.customers.persons}
          </Text>
          <Stack gap={4}>
            {c.persons.map((p, i) => (
              <Text size="sm" key={i}>
                {p.firstName} {p.lastName} <Text span c="dimmed">– {p.role}{p.since ? ` od ${formatDate(p.since)}` : ''}</Text>
              </Text>
            ))}
          </Stack>
        </Card>
      )}
      {c.shareholders.length > 0 && (
        <Card withBorder radius="lg" padding="lg">
          <Text fw={700} mb="xs">
            {cs.customers.shareholders}
          </Text>
          {c.shareholders.map((s, i) => (
            <Text size="sm" key={i}>
              {s.name} {s.ico && <Text span c="dimmed">(IČO {s.ico})</Text>}
            </Text>
          ))}
        </Card>
      )}
      <Card withBorder radius="lg" padding="lg" data-testid="related">
        <Text fw={700} mb="xs">
          {cs.customers.related}
        </Text>
        {c.related.length === 0 ? (
          <Text size="sm" c="dimmed">
            {cs.customers.noRelated}
          </Text>
        ) : (
          <Stack gap="sm">
            {[...byType.entries()].map(([type, items]) => (
              <div key={type}>
                <Badge variant="light" mb={4}>
                  {RELATION_LABELS[type]}
                </Badge>
                {items.map((r) => (
                  <Text size="sm" key={r.companyId}>
                    <Anchor component={Link} to={`/zakaznici/${r.companyId}`}>
                      {r.name}
                    </Anchor>{' '}
                    <Text span c="dimmed">
                      – {r.detail} · {r.ownerName}
                    </Text>
                  </Text>
                ))}
              </div>
            ))}
          </Stack>
        )}
      </Card>
    </Stack>
  );
}

function CompanyContactsCard({ company: c, onChanged }: { company: CompanyDetail; onChanged: () => void }) {
  const trpc = useTRPC();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ website: c.website ?? '', phone: c.phone ? formatPhone(c.phone) : '', email: c.email ?? '' });
  const update = useMutation(
    trpc.customers.update.mutationOptions({
      onSuccess: () => {
        setEditing(false);
        onChanged();
      },
    }),
  );
  if (!editing)
    return (
      <Card withBorder radius="lg" padding="lg">
        <Group justify="space-between" mb="xs">
          <Text fw={700}>Kontakty firmy</Text>
          {c.canEdit && (
            <Button size="xs" variant="subtle" onClick={() => setEditing(true)}>
              Upravit
            </Button>
          )}
        </Group>
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <Field label="Web">
            {c.website && (
              <Anchor href={/^https?:/.test(c.website) ? c.website : `https://${c.website}`} target="_blank" rel="noreferrer">
                {c.website}
              </Anchor>
            )}
          </Field>
          <Field label="Telefon">{c.phone && <Anchor href={`tel:${c.phone}`}>{formatPhone(c.phone)}</Anchor>}</Field>
          <Field label="E-mail">{c.email && <Anchor href={`mailto:${c.email}`}>{c.email}</Anchor>}</Field>
        </SimpleGrid>
      </Card>
    );
  return (
    <Card withBorder radius="lg" padding="lg">
      <Stack>
        <Text fw={700}>Kontakty firmy</Text>
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <TextInput label="Web" value={form.website} onChange={(e) => setForm({ ...form, website: e.currentTarget.value })} />
          <TextInput label="Telefon" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.currentTarget.value })} />
          <TextInput label="E-mail" value={form.email} onChange={(e) => setForm({ ...form, email: e.currentTarget.value })} />
        </SimpleGrid>
        {update.error && <Alert color="red">{errorMessage(update.error)}</Alert>}
        <Group>
          <Button loading={update.isPending} onClick={() => update.mutate({ id: c.id, ...form })}>
            {cs.common.save}
          </Button>
          <Button variant="default" onClick={() => setEditing(false)}>
            {cs.common.cancel}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}

function InternalNoteCard({ company: c, onChanged }: { company: CompanyDetail; onChanged: () => void }) {
  const trpc = useTRPC();
  const [note, setNote] = useState(c.internalNote ?? '');
  const update = useMutation(
    trpc.customers.update.mutationOptions({
      onSuccess: () => {
        onChanged();
        notifications.show({ color: 'green', message: 'Poznámka uložena.' });
      },
    }),
  );
  return (
    <Card withBorder radius="lg" padding="lg">
      <Text fw={700}>{cs.customers.internalNote}</Text>
      <Text size="xs" c="dimmed" mb="xs">
        {cs.customers.internalNoteHint}
      </Text>
      <Textarea autosize minRows={2} value={note} onChange={(e) => setNote(e.currentTarget.value)} readOnly={!c.canEdit} />
      {c.canEdit && note !== (c.internalNote ?? '') && (
        <Button mt="xs" size="xs" loading={update.isPending} onClick={() => update.mutate({ id: c.id, internalNote: note })}>
          {cs.common.save}
        </Button>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- Kontakty

function ContactsTab({ company: c, onChanged }: { company: CompanyDetail; onChanged: () => void }) {
  const trpc = useTRPC();
  const [editing, setEditing] = useState<ContactDto | 'new' | null>(null);
  const del = useMutation(trpc.customers.deleteContact.mutationOptions({ onSuccess: onChanged }));
  return (
    <Stack>
      {c.canEdit && (
        <Button w="fit-content" onClick={() => setEditing('new')}>
          {cs.contacts.add}
        </Button>
      )}
      {c.contacts.length === 0 && <Text c="dimmed">{cs.contacts.empty}</Text>}
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        {c.contacts.map((ct) => (
          <Card key={ct.id} withBorder radius="lg" padding="md" data-testid="contact-card">
            <Group justify="space-between" wrap="nowrap">
              <Text fw={700}>
                {[ct.firstName, ct.lastName].filter(Boolean).join(' ')}
              </Text>
              {ct.isPrimary && <Badge size="sm">{cs.contacts.primary}</Badge>}
            </Group>
            {ct.position && (
              <Text size="sm" c="dimmed">
                {ct.position}
              </Text>
            )}
            {ct.phone && (
              <Anchor href={`tel:${ct.phone}`} size="sm">
                {formatPhone(ct.phone)}
              </Anchor>
            )}
            {ct.email && (
              <Anchor href={`mailto:${ct.email}`} size="sm">
                {ct.email}
              </Anchor>
            )}
            {ct.note && <Text size="sm" mt={4}>{ct.note}</Text>}
            {c.canEdit && (
              <Group gap="xs" mt="xs">
                <Button size="xs" variant="default" onClick={() => setEditing(ct)}>
                  Upravit
                </Button>
                <Button size="xs" variant="subtle" color="red" onClick={() => del.mutate({ id: ct.id })}>
                  Smazat
                </Button>
              </Group>
            )}
          </Card>
        ))}
      </SimpleGrid>
      {editing && (
        <ContactForm
          companyId={c.id}
          contact={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChanged();
          }}
        />
      )}
    </Stack>
  );
}

// ---------------------------------------------------------------- Služby

function ServicesTab({ company: c, onChanged }: { company: CompanyDetail; onChanged: () => void }) {
  const trpc = useTRPC();
  const mobile = useMediaQuery('(max-width: 48em)');
  const [editing, setEditing] = useState<ServiceDto | 'new' | null>(null);
  const del = useMutation(trpc.services.remove.mutationOptions({ onSuccess: onChanged }));
  const total = c.services.reduce((sum, s) => sum + (s.monthlyPrice ?? 0), 0);
  const sims = c.services.filter((s) => s.type === 'mobile' || s.type === 'data').length;
  const competitor = c.services.filter((s) => s.operator !== 'vodafone').length;
  const operator = (s: ServiceDto) => (s.operator === 'other' ? s.operatorOther || OPERATOR_LABELS.other : OPERATOR_LABELS[s.operator]);

  return (
    <Stack>
      <Group justify="space-between">
        <Group gap="lg">
          <Text size="sm">
            <b>{sims}</b> SIM
          </Text>
          <Text size="sm">
            {cs.services.total}: <b>{formatCzk(total)}</b>
          </Text>
          {competitor > 0 && (
            <Badge color="orange" variant="light">
              {competitor} {cs.services.competitor}
            </Badge>
          )}
        </Group>
        {c.canEdit && <Button onClick={() => setEditing('new')}>{cs.services.add}</Button>}
      </Group>
      {c.services.length === 0 ? (
        <Text c="dimmed">{cs.services.empty}</Text>
      ) : mobile ? (
        <Stack gap="sm">
          {c.services.map((s) => {
            const b = commitmentBadge(s.commitmentEnd);
            return (
              <Card key={s.id} withBorder radius="lg" padding="md" data-testid="service-row">
                <Group justify="space-between" wrap="nowrap">
                  <Text fw={700}>{s.phoneNumber ? formatPhone(s.phoneNumber) : SERVICE_TYPE_LABELS[s.type]}</Text>
                  <Badge variant="light" color={s.operator === 'vodafone' ? 'brand' : 'gray'}>
                    {operator(s)}
                  </Badge>
                </Group>
                <Text size="sm" c="dimmed">
                  {[SERVICE_TYPE_LABELS[s.type], s.tariff, s.userLabel].filter(Boolean).join(' · ')}
                </Text>
                <Group justify="space-between" mt={4}>
                  <Text size="sm" fw={600}>
                    {s.monthlyPrice != null ? `${formatCzk(s.monthlyPrice)} / měs.` : '—'}
                  </Text>
                  {s.commitmentEnd && (
                    <Group gap={6}>
                      <Text size="sm">do {formatDate(s.commitmentEnd)}</Text>
                      {b.label && (
                        <Badge size="xs" color={b.color} variant="light">
                          {b.label}
                        </Badge>
                      )}
                    </Group>
                  )}
                </Group>
                {c.canEdit && (
                  <Group gap="xs" mt="xs">
                    <Button size="xs" variant="default" onClick={() => setEditing(s)}>
                      Upravit
                    </Button>
                    <Button size="xs" variant="subtle" color="red" onClick={() => del.mutate({ id: s.id })}>
                      Smazat
                    </Button>
                  </Group>
                )}
              </Card>
            );
          })}
        </Stack>
      ) : (
        <Card withBorder radius="lg" padding={0}>
          <Table.ScrollContainer minWidth={900}>
            <Table verticalSpacing="sm" horizontalSpacing="md">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{cs.services.type}</Table.Th>
                  <Table.Th>{cs.services.number}</Table.Th>
                  <Table.Th>{cs.services.tariff}</Table.Th>
                  <Table.Th>{cs.services.user}</Table.Th>
                  <Table.Th>{cs.services.operator}</Table.Th>
                  <Table.Th ta="right">Měsíčně</Table.Th>
                  <Table.Th>{cs.services.commitmentEnd}</Table.Th>
                  {c.canEdit && <Table.Th />}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {c.services.map((s) => {
                  const b = commitmentBadge(s.commitmentEnd);
                  return (
                    <Table.Tr key={s.id} data-testid="service-row">
                      <Table.Td>{SERVICE_TYPE_LABELS[s.type]}</Table.Td>
                      <Table.Td>{s.phoneNumber ? formatPhone(s.phoneNumber) : '—'}</Table.Td>
                      <Table.Td>{s.tariff ?? '—'}</Table.Td>
                      <Table.Td>{s.userLabel ?? '—'}</Table.Td>
                      <Table.Td>
                        <Badge variant="light" color={s.operator === 'vodafone' ? 'brand' : 'gray'}>
                          {operator(s)}
                        </Badge>
                      </Table.Td>
                      <Table.Td ta="right">{s.monthlyPrice != null ? formatCzk(s.monthlyPrice) : '—'}</Table.Td>
                      <Table.Td>
                        {s.commitmentEnd ? (
                          <Group gap={6} wrap="nowrap">
                            <Text size="sm">{formatDate(s.commitmentEnd)}</Text>
                            {b.label && (
                              <Badge size="xs" color={b.color} variant="light">
                                {b.label}
                              </Badge>
                            )}
                          </Group>
                        ) : (
                          '—'
                        )}
                      </Table.Td>
                      {c.canEdit && (
                        <Table.Td>
                          <Group gap={4} wrap="nowrap">
                            <Button size="compact-xs" variant="default" onClick={() => setEditing(s)}>
                              Upravit
                            </Button>
                            <Button size="compact-xs" variant="subtle" color="red" onClick={() => del.mutate({ id: s.id })}>
                              Smazat
                            </Button>
                          </Group>
                        </Table.Td>
                      )}
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Card>
      )}
      {editing && (
        <ServiceForm
          companyId={c.id}
          service={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChanged();
          }}
        />
      )}
    </Stack>
  );
}
