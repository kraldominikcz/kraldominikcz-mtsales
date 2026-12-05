import { ActionIcon, Alert, Badge, Button, Card, Center, Group, Loader, NumberInput, SimpleGrid, Stack, Switch, Text, TextInput, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate } from 'react-router';
import { cs, type DisciplineSettingsDto, type LostReasonDto, type StageDto } from '@mtsales/shared';
import { errorMessage, useTRPC } from '../lib/trpc';
import { useMe } from '../lib/useMe';

type Row = { id?: string; name: string; isActive: boolean; kind: StageDto['kind'] };

const saved = () => notifications.show({ color: 'green', message: 'Uloženo.' });

/** Řádkový editor seznamu (fáze, důvody prohry): název, zapnuto/vypnuto, pořadí. */
function ListEditor(props: {
  title: string;
  hint: string;
  rows: Row[];
  addLabel: string;
  saving: boolean;
  error: unknown;
  onSave: (rows: Row[]) => void;
}) {
  const [rows, setRows] = useState(props.rows);
  const set = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const swap = (i: number, j: number) => {
    const next = [...rows];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setRows(next);
  };
  const editable = rows.filter((r) => r.kind === 'open').length;
  return (
    <Card withBorder radius="lg" padding="lg">
      <Text fw={700}>{props.title}</Text>
      <Text size="sm" c="dimmed" mb="sm">
        {props.hint}
      </Text>
      <Stack gap="xs">
        {rows.map((r, i) => (
          <Group key={r.id ?? `new-${i}`} gap="xs" wrap="nowrap">
            <TextInput value={r.name} onChange={(e) => set(i, { name: e.currentTarget.value })} style={{ flex: 1 }} aria-label="Název" />
            {r.kind === 'open' ? (
              <>
                <ActionIcon variant="default" disabled={i === 0} onClick={() => swap(i, i - 1)} aria-label="Nahoru">
                  ↑
                </ActionIcon>
                <ActionIcon variant="default" disabled={i >= editable - 1} onClick={() => swap(i, i + 1)} aria-label="Dolů">
                  ↓
                </ActionIcon>
                <Switch checked={r.isActive} onChange={(e) => set(i, { isActive: e.currentTarget.checked })} aria-label="Používat" />
              </>
            ) : (
              <Badge color={r.kind === 'won' ? 'green' : 'gray'} variant="light" w={96}>
                {r.kind === 'won' ? 'výhra' : 'prohra'}
              </Badge>
            )}
          </Group>
        ))}
        {props.error ? <Alert color="red">{errorMessage(props.error)}</Alert> : null}
        <Group>
          <Button
            variant="default"
            size="xs"
            onClick={() => {
              const next = [...rows];
              next.splice(editable, 0, { name: '', isActive: true, kind: 'open' });
              setRows(next);
            }}
          >
            {props.addLabel}
          </Button>
          <Button size="xs" loading={props.saving} disabled={rows.some((r) => !r.name.trim())} onClick={() => props.onSave(rows)}>
            {cs.common.save}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}

function StagesCard({ stages }: { stages: StageDto[] }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const save = useMutation(
    trpc.pipeline.saveStages.mutationOptions({
      onSuccess: () => {
        saved();
        void qc.invalidateQueries({ queryKey: trpc.pipeline.pathKey() });
      },
    }),
  );
  return (
    <ListEditor
      title="Fáze obchodu"
      hint="Pořadí fází na kanbanu. Fázi s otevřenými obchody nejde vypnout. Vyhráno a Prohráno jsou vždy na konci."
      rows={stages.map((s) => ({ id: s.id, name: s.name, isActive: s.isActive, kind: s.kind }))}
      addLabel="Přidat fázi"
      saving={save.isPending}
      error={save.error}
      onSave={(rows) =>
        save.mutate({
          stages: rows.map((r, i) => ({
            ...(r.id ? { id: r.id } : {}),
            name: r.name.trim(),
            sortOrder: r.kind === 'open' ? (i + 1) * 10 : r.kind === 'won' ? 90 : 100,
            isActive: r.isActive,
          })),
        })
      }
    />
  );
}

function ReasonsCard({ reasons }: { reasons: LostReasonDto[] }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const save = useMutation(
    trpc.pipeline.saveLostReasons.mutationOptions({
      onSuccess: () => {
        saved();
        void qc.invalidateQueries({ queryKey: trpc.pipeline.pathKey() });
      },
    }),
  );
  return (
    <ListEditor
      title="Důvody prohry"
      hint="Nabízí se při uzavření obchodu jako prohraného. Vypnutý důvod zůstane u starých obchodů."
      rows={reasons.map((r) => ({ id: r.id, name: r.name, isActive: r.isActive, kind: 'open' }))}
      addLabel="Přidat důvod"
      saving={save.isPending}
      error={save.error}
      onSave={(rows) =>
        save.mutate({
          reasons: rows.map((r, i) => ({ ...(r.id ? { id: r.id } : {}), name: r.name.trim(), sortOrder: (i + 1) * 10, isActive: r.isActive })),
        })
      }
    />
  );
}

type Targets = { calls: number | string; meetings: number | string; offers: number | string };
const num = (v: number | string) => (typeof v === 'number' ? v : Number(v) || 0);

function TargetInputs({ value, onChange, placeholder }: { value: Targets; onChange: (v: Targets) => void; placeholder?: Targets }) {
  return (
    <SimpleGrid cols={3} spacing="xs">
      <NumberInput label={cs.discipline.calls} min={0} value={value.calls} placeholder={String(placeholder?.calls ?? '')} onChange={(v) => onChange({ ...value, calls: v })} />
      <NumberInput label={cs.discipline.meetings} min={0} value={value.meetings} placeholder={String(placeholder?.meetings ?? '')} onChange={(v) => onChange({ ...value, meetings: v })} />
      <NumberInput label={cs.discipline.offers} min={0} value={value.offers} placeholder={String(placeholder?.offers ?? '')} onChange={(v) => onChange({ ...value, offers: v })} />
    </SimpleGrid>
  );
}

function DisciplineCard({ settings }: { settings: DisciplineSettingsDto }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const [threshold, setThreshold] = useState<number | string>(settings.overdueBlockThreshold);
  const [targets, setTargets] = useState<Targets>(settings.defaultTargets);
  const save = useMutation(
    trpc.discipline.saveSettings.mutationOptions({
      onSuccess: () => {
        saved();
        void qc.invalidateQueries({ queryKey: trpc.discipline.pathKey() });
      },
    }),
  );
  return (
    <Card withBorder radius="lg" padding="lg">
      <Text fw={700} mb="sm">
        {cs.discipline.settings}
      </Text>
      <Stack>
        <NumberInput
          label={cs.discipline.threshold}
          description="Kdo má víc úkolů po termínu, nemůže zakládat nové obchody."
          min={0}
          max={100}
          value={threshold}
          onChange={setThreshold}
          maw={360}
        />
        <div>
          <Text size="sm" fw={500}>
            {cs.discipline.defaultTargets}
          </Text>
          <TargetInputs value={targets} onChange={setTargets} />
        </div>
        {save.error && <Alert color="red">{errorMessage(save.error)}</Alert>}
        <Button
          w="fit-content"
          loading={save.isPending}
          onClick={() =>
            save.mutate({
              overdueBlockThreshold: num(threshold),
              defaultTargets: { calls: num(targets.calls), meetings: num(targets.meetings), offers: num(targets.offers) },
            })
          }
        >
          {cs.common.save}
        </Button>
      </Stack>
    </Card>
  );
}

function UserTargetsRow(props: { userId: string; name: string; current?: Targets; defaults: Targets }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const [value, setValue] = useState<Targets>(props.current ?? props.defaults);
  const save = useMutation(
    trpc.discipline.setUserTargets.mutationOptions({
      onSuccess: () => {
        saved();
        void qc.invalidateQueries({ queryKey: trpc.discipline.pathKey() });
      },
    }),
  );
  return (
    <Stack gap={4}>
      <Group gap="xs">
        <Text fw={600}>{props.name}</Text>
        {!props.current && (
          <Badge size="xs" variant="light" color="gray">
            výchozí
          </Badge>
        )}
      </Group>
      <Group align="flex-end" wrap="nowrap" gap="xs">
        <div style={{ flex: 1 }}>
          <TargetInputs value={value} onChange={setValue} />
        </div>
        <Button
          variant="default"
          loading={save.isPending}
          onClick={() => save.mutate({ userId: props.userId, calls: num(value.calls), meetings: num(value.meetings), offers: num(value.offers) })}
        >
          {cs.common.save}
        </Button>
      </Group>
    </Stack>
  );
}

export function SettingsPage() {
  const trpc = useTRPC();
  const { can, isLoading } = useMe();
  const allowed = can('settings.manage');
  const stages = useQuery({ ...trpc.pipeline.stages.queryOptions({ includeInactive: true }), enabled: allowed });
  const reasons = useQuery({ ...trpc.pipeline.lostReasons.queryOptions({ includeInactive: true }), enabled: allowed });
  const settings = useQuery({ ...trpc.discipline.settings.queryOptions(), enabled: allowed });
  const users = useQuery({ ...trpc.users.list.queryOptions(), enabled: allowed });

  if (isLoading) return null;
  if (!allowed) return <Navigate to="/" replace />;
  if (stages.isLoading || reasons.isLoading || settings.isLoading || users.isLoading)
    return (
      <Center p="xl">
        <Loader />
      </Center>
    );
  const s = settings.data;
  const sales = (users.data ?? []).filter((u) => u.isActive && u.roles.includes('sales'));
  return (
    <Stack>
      <Title order={1}>{cs.nav.settings}</Title>
      <SimpleGrid cols={{ base: 1, md: 2 }}>
        {stages.data && <StagesCard key={stages.dataUpdatedAt} stages={stages.data} />}
        {reasons.data && <ReasonsCard key={reasons.dataUpdatedAt} reasons={reasons.data} />}
      </SimpleGrid>
      {s && <DisciplineCard key={settings.dataUpdatedAt} settings={s} />}
      {s && sales.length > 0 && (
        <Card withBorder radius="lg" padding="lg">
          <Text fw={700}>Týdenní cíle podle obchodníka</Text>
          <Text size="sm" c="dimmed" mb="sm">
            Bez vlastního nastavení platí výchozí cíle.
          </Text>
          <Stack>
            {sales.map((u) => {
              const t = s.userTargets.find((x) => x.userId === u.id);
              return <UserTargetsRow key={`${u.id}-${settings.dataUpdatedAt}`} userId={u.id} name={u.name} current={t} defaults={s.defaultTargets} />;
            })}
          </Stack>
        </Card>
      )}
    </Stack>
  );
}
