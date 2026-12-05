import {
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Center,
  Group,
  Loader,
  Modal,
  NumberInput,
  Select,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { cs, DEAL_ITEM_CATEGORIES, DEAL_ITEM_LABELS, formatCzk as fmtCzk, parseCzk, type DealDetail, type DealItemCategory } from '@mtsales/shared';
import { ActivityForm } from '../../components/ActivityForm';
import { TaskItem } from '../../components/TaskItem';
import { formatCzk, formatDate, formatDateTime, formatPragueDay } from '../../lib/format';
import { errorMessage, useTRPC } from '../../lib/trpc';

export function DealPage() {
  const { id = '' } = useParams();
  const trpc = useTRPC();
  const qc = useQueryClient();
  const deal = useQuery(trpc.pipeline.get.queryOptions({ id }));
  const stages = useQuery(trpc.pipeline.stages.queryOptions());
  const [logging, setLogging] = useState(false);
  const [closing, setClosing] = useState<'lost' | null>(null);
  const [editing, setEditing] = useState(false);
  const refresh = () => qc.invalidateQueries();
  const move = useMutation(
    trpc.pipeline.move.mutationOptions({
      onSuccess: () => {
        setClosing(null);
        void refresh();
      },
      onError: (e) => notifications.show({ color: 'red', title: 'Obchod nejde posunout', message: errorMessage(e), autoClose: 8000 }),
    }),
  );

  if (deal.isLoading || stages.isLoading)
    return (
      <Center p="xl">
        <Loader />
      </Center>
    );
  if (deal.error || !deal.data) return <Alert color="red">{errorMessage(deal.error)}</Alert>;
  const d = deal.data;
  const open = d.stageKind === 'open';
  const all = stages.data ?? [];
  const current = all.find((s) => s.id === d.stageId);
  const won = all.find((s) => s.kind === 'won');
  const lost = all.find((s) => s.kind === 'lost');

  return (
    <Stack>
      <Anchor component={Link} to="/obchody" size="sm">
        ← {cs.deals.title}
      </Anchor>
      <Group justify="space-between" align="flex-start">
        <div>
          <Title order={1}>{d.title}</Title>
          <Group gap="xs" mt={4}>
            <Anchor component={Link} to={`/zakaznici/${d.companyId}`} fw={600}>
              {d.companyName}
            </Anchor>
            <Badge variant="light" color={d.stageKind === 'won' ? 'green' : d.stageKind === 'lost' ? 'gray' : 'brand'}>
              {current?.name}
            </Badge>
            <Badge variant="outline" color="gray">
              {d.ownerName}
            </Badge>
            {d.expectedCloseDate && (
              <Text size="sm" c="dimmed">
                {cs.deals.expectedClose}: {formatDate(d.expectedCloseDate)}
              </Text>
            )}
            {open && (
              <Button size="compact-xs" variant="subtle" onClick={() => setEditing(true)}>
                Upravit
              </Button>
            )}
          </Group>
        </div>
        <Group gap="xs">
          <Button variant="default" onClick={() => setLogging(true)}>
            Zapsat aktivitu
          </Button>
          {open && won && (
            <Button color="green" loading={move.isPending} onClick={() => move.mutate({ id, stageId: won.id })}>
              {cs.deals.won}
            </Button>
          )}
          {open && lost && (
            <Button color="gray" variant="light" onClick={() => setClosing('lost')}>
              {cs.deals.lost}
            </Button>
          )}
        </Group>
      </Group>

      {open && (
        <Card withBorder radius="lg" padding="md">
          <Text size="sm" fw={600} mb="xs">
            {cs.deals.move}
          </Text>
          <Group gap="xs">
            {all
              .filter((s) => s.kind === 'open')
              .map((s) => (
                <Button
                  key={s.id}
                  size="xs"
                  variant={s.id === d.stageId ? 'filled' : 'default'}
                  onClick={() => s.id !== d.stageId && move.mutate({ id, stageId: s.id })}
                  data-testid="stage-button"
                >
                  {s.name}
                </Button>
              ))}
          </Group>
          {!d.hasActivitySinceStageChange && (
            <Text size="xs" c="dimmed" mt="xs">
              Pro posun vpřed nejdřív zapište aktivitu – od posledního posunu {formatPragueDay(d.stageChangedAt)} žádná není.
            </Text>
          )}
        </Card>
      )}
      {d.stageKind === 'lost' && (
        <Alert color="gray" title="Prohráno">
          {d.lostReason}
          {d.lostNote ? ` – ${d.lostNote}` : ''}
        </Alert>
      )}

      <Card withBorder radius="lg" padding="lg">
        <Text fw={700} mb="xs">
          {cs.deals.nextStep}
        </Text>
        <Stack gap="sm">
          {d.tasks.filter((t) => t.status === 'open').length === 0 && (
            <Text size="sm" c="dimmed">
              {open ? cs.deals.noNextStep : 'Obchod je uzavřený.'}
            </Text>
          )}
          {d.tasks
            .filter((t) => t.status === 'open')
            .map((t) => (
              <TaskItem key={t.id} task={t} showCompany={false} />
            ))}
        </Stack>
      </Card>

      <ItemsCard deal={d} onSaved={refresh} />

      <Card withBorder radius="lg" padding="lg">
        <Text fw={700} mb="xs">
          Historie fází
        </Text>
        {d.history.map((h, i) => (
          <Text size="sm" key={i}>
            {formatDateTime(h.changedAt)} – {h.fromStage ? `${h.fromStage} → ` : ''}
            <b>{h.toStage}</b> {h.changedBy && <Text span c="dimmed">({h.changedBy})</Text>}
          </Text>
        ))}
      </Card>

      {editing && <EditDealModal deal={d} onClose={() => setEditing(false)} />}
      {logging && <ActivityForm companyId={d.companyId} dealId={d.id} onClose={() => setLogging(false)} />}
      {closing === 'lost' && lost && <LostModal dealId={id} stageId={lost.id} onClose={() => setClosing(null)} move={move} />}
    </Stack>
  );
}

function EditDealModal({ deal, onClose }: { deal: DealDetail; onClose: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const [title, setTitle] = useState(deal.title);
  const [expected, setExpected] = useState(deal.expectedCloseDate ?? '');
  const save = useMutation(
    trpc.pipeline.update.mutationOptions({
      onSuccess: async () => {
        await qc.invalidateQueries({ queryKey: trpc.pipeline.pathKey() });
        onClose();
      },
    }),
  );
  return (
    <Modal opened onClose={onClose} title="Upravit obchod">
      <Stack>
        <TextInput label="Název obchodu" value={title} onChange={(e) => setTitle(e.currentTarget.value)} required />
        <TextInput label={cs.deals.expectedClose} type="date" value={expected} onChange={(e) => setExpected(e.currentTarget.value)} />
        {save.error && <Alert color="red">{errorMessage(save.error)}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {cs.common.cancel}
          </Button>
          <Button
            loading={save.isPending}
            disabled={title.trim().length < 2}
            onClick={() => save.mutate({ id: deal.id, title: title.trim(), expectedCloseDate: expected || null })}
          >
            {cs.common.save}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function LostModal(props: {
  dealId: string;
  stageId: string;
  onClose: () => void;
  move: { mutate: (v: { id: string; stageId: string; lostReasonId: string; lostNote: string }) => void; isPending: boolean };
}) {
  const trpc = useTRPC();
  const reasons = useQuery(trpc.pipeline.lostReasons.queryOptions());
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  return (
    <Modal opened onClose={props.onClose} title="Obchod prohrán">
      <Stack>
        <Select
          label={cs.deals.lostReason}
          data={(reasons.data ?? []).map((r) => ({ value: r.id, label: r.name }))}
          value={reason}
          onChange={setReason}
          required
        />
        <Textarea label={cs.deals.lostNote} value={note} onChange={(e) => setNote(e.currentTarget.value)} autosize minRows={2} />
        <Group justify="flex-end">
          <Button variant="default" onClick={props.onClose}>
            {cs.common.cancel}
          </Button>
          <Button
            color="gray"
            disabled={!reason}
            loading={props.move.isPending}
            onClick={() => reason && props.move.mutate({ id: props.dealId, stageId: props.stageId, lostReasonId: reason, lostNote: note })}
          >
            Uzavřít jako prohraný
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

type Row = { category: DealItemCategory; name: string; quantity: number | string; price: string };

function ItemsCard({ deal, onSaved }: { deal: DealDetail; onSaved: () => void }) {
  const trpc = useTRPC();
  const mobile = useMediaQuery('(max-width: 48em)');
  const toRows = (): Row[] =>
    deal.items.map((i) => ({ category: i.category, name: i.name ?? '', quantity: i.quantity, price: fmtCzk(i.unitPrice, { withUnit: false }) }));
  const [rows, setRows] = useState<Row[]>(toRows);
  const [editing, setEditing] = useState(false);
  const save = useMutation(
    trpc.pipeline.setItems.mutationOptions({
      onSuccess: () => {
        setEditing(false);
        onSaved();
      },
    }),
  );
  const parsed = rows.map((r) => ({ ...r, unitPrice: parseCzk(r.price || '0'), qty: Number(r.quantity) || 0 }));
  const invalid = parsed.some((r) => r.unitPrice === null || r.qty < 1);
  const total = parsed.reduce((s, r) => s + (r.unitPrice ?? 0) * r.qty, 0);
  const open = deal.stageKind === 'open';

  return (
    <Card withBorder radius="lg" padding="lg">
      <Group justify="space-between" mb="xs">
        <Text fw={700}>{cs.deals.items}</Text>
        <Text fw={700}>{formatCzk(editing ? total : deal.monthlyValue)} / měs.</Text>
      </Group>
      {!editing ? (
        <Stack gap={4}>
          {deal.items.length === 0 && (
            <Text size="sm" c="dimmed">
              Zatím žádné produkty.
            </Text>
          )}
          {deal.items.map((i) => (
            <Text size="sm" key={i.id}>
              {i.quantity}× {i.name || DEAL_ITEM_LABELS[i.category]} <Text span c="dimmed">({DEAL_ITEM_LABELS[i.category]})</Text> –{' '}
              {formatCzk(i.unitPrice)}
            </Text>
          ))}
          {open && (
            <Button
              size="xs"
              variant="subtle"
              w="fit-content"
              onClick={() => {
                setRows(toRows());
                setEditing(true);
              }}
            >
              Upravit produkty
            </Button>
          )}
        </Stack>
      ) : (
        <Stack gap="xs">
          <Table.ScrollContainer minWidth={mobile ? 560 : 0}>
            <Table>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Kategorie</Table.Th>
                  <Table.Th>Název / tarif</Table.Th>
                  <Table.Th w={90}>Ks</Table.Th>
                  <Table.Th w={130}>Kč/měs. za ks</Table.Th>
                  <Table.Th />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((r, idx) => {
                  const set = (patch: Partial<Row>) => setRows(rows.map((x, i) => (i === idx ? { ...x, ...patch } : x)));
                  return (
                    <Table.Tr key={idx}>
                      <Table.Td>
                        <Select
                          size="xs"
                          data={DEAL_ITEM_CATEGORIES.map((c) => ({ value: c, label: DEAL_ITEM_LABELS[c] }))}
                          value={r.category}
                          onChange={(v) => v && set({ category: v as DealItemCategory })}
                          allowDeselect={false}
                          aria-label="Kategorie"
                        />
                      </Table.Td>
                      <Table.Td>
                        <TextInput size="xs" value={r.name} onChange={(e) => set({ name: e.currentTarget.value })} aria-label="Název / tarif" />
                      </Table.Td>
                      <Table.Td>
                        <NumberInput size="xs" value={r.quantity} onChange={(v) => set({ quantity: v })} min={1} aria-label="Počet kusů" />
                      </Table.Td>
                      <Table.Td>
                        <TextInput
                          size="xs"
                          value={r.price}
                          onChange={(e) => set({ price: e.currentTarget.value })}
                          error={r.price && parseCzk(r.price) === null ? ' ' : null}
                          inputMode="decimal"
                          aria-label="Cena za kus"
                        />
                      </Table.Td>
                      <Table.Td>
                        <Button size="compact-xs" variant="subtle" color="red" onClick={() => setRows(rows.filter((_, i) => i !== idx))}>
                          ×
                        </Button>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          <Button
            size="xs"
            variant="default"
            w="fit-content"
            onClick={() => setRows([...rows, { category: 'mobile_tariff', name: '', quantity: 1, price: '' }])}
          >
            {cs.deals.addItem}
          </Button>
          {save.error && <Alert color="red">{errorMessage(save.error)}</Alert>}
          <Group>
            <Button
              loading={save.isPending}
              disabled={invalid}
              onClick={() =>
                save.mutate({
                  id: deal.id,
                  items: parsed.map((r) => ({ category: r.category, name: r.name || null, quantity: r.qty, unitPrice: r.unitPrice ?? 0 })),
                })
              }
            >
              {cs.common.save}
            </Button>
            <Button variant="default" onClick={() => setEditing(false)}>
              {cs.common.cancel}
            </Button>
          </Group>
        </Stack>
      )}
    </Card>
  );
}
