import { Alert, Badge, Button, Card, Center, Chip, Code, Group, Loader, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { cs, ROLE_LABELS, ROLES, type Role, type UserDto } from '@mtsales/shared';
import { errorMessage, useTRPC } from '../lib/trpc';
import { useMe } from '../lib/useMe';
import { ScoreRing, WeeklyBars } from '../components/Discipline';

const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('cs-CZ', { dateStyle: 'short', timeStyle: 'short' }) : cs.users.never;

export function TeamPage() {
  const trpc = useTRPC();
  const { can } = useMe();
  const users = useQuery(trpc.users.list.queryOptions());
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState<{ name: string; password: string } | null>(null);
  const canManage = can('users.manage');

  if (users.isLoading)
    return (
      <Center p="xl">
        <Loader />
      </Center>
    );
  const list = users.data ?? [];

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={1}>{cs.users.title}</Title>
        {canManage && !adding && <Button onClick={() => setAdding(true)}>{cs.users.add}</Button>}
      </Group>
      <TeamDiscipline />
      <Title order={2} size="h3" mt="md">
        Uživatelé
      </Title>
      {users.error && <Alert color="red">{errorMessage(users.error)}</Alert>}
      {secret && <TempPasswordCard {...secret} onClose={() => setSecret(null)} />}
      {canManage && adding && (
        <AddUserForm
          users={list}
          onCancel={() => setAdding(false)}
          onCreated={(name, password) => {
            setAdding(false);
            setSecret({ name, password });
          }}
        />
      )}
      {list.map((u) => (
        <UserCard key={u.id} user={u} users={list} canManage={canManage} onSecret={setSecret} />
      ))}
    </Stack>
  );
}

function TempPasswordCard(props: { name: string; password: string; onClose: () => void }) {
  return (
    <Card withBorder radius="lg" padding="lg">
      <Stack gap="sm">
        <Text fw={700}>
          {cs.users.tempPasswordTitle}: {props.name}
        </Text>
        <Code fz="lg" data-testid="temp-password">
          {props.password}
        </Code>
        <Alert color="yellow" variant="light">
          {cs.users.tempPasswordHint}
        </Alert>
        <Button variant="default" onClick={props.onClose}>
          Hotovo
        </Button>
      </Stack>
    </Card>
  );
}

function RolePicker({ value, onChange }: { value: Role[]; onChange: (r: Role[]) => void }) {
  return (
    <Chip.Group multiple value={value} onChange={(v) => onChange(v as Role[])}>
      <Group gap="xs">
        {ROLES.map((r) => (
          <Chip key={r} value={r}>
            {ROLE_LABELS[r]}
          </Chip>
        ))}
      </Group>
    </Chip.Group>
  );
}

function SupervisorPicker(props: { users: UserDto[]; exceptId?: string; value: string | null; onChange: (id: string | null) => void }) {
  const candidates = props.users.filter((u) => u.isActive && u.id !== props.exceptId && u.roles.includes('manager'));
  return (
    <Chip.Group value={props.value ?? 'none'} onChange={(v) => props.onChange(v === 'none' ? null : (v as string))}>
      <Group gap="xs">
        <Chip value="none">{cs.users.noSupervisor}</Chip>
        {candidates.map((u) => (
          <Chip key={u.id} value={u.id}>
            {u.name}
          </Chip>
        ))}
      </Group>
    </Chip.Group>
  );
}

function AddUserForm(props: { users: UserDto[]; onCancel: () => void; onCreated: (name: string, password: string) => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const create = useMutation(trpc.users.create.mutationOptions());
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [roles, setRoles] = useState<Role[]>(['sales']);
  const [supervisorId, setSupervisorId] = useState<string | null>(null);

  const submit = () =>
    create.mutate(
      { name, email, roles, supervisorId },
      {
        onSuccess: async (res) => {
          await qc.invalidateQueries({ queryKey: trpc.users.list.queryKey() });
          props.onCreated(res.user.name, res.temporaryPassword);
        },
      },
    );

  return (
    <Card withBorder radius="lg" padding="lg">
      <Stack>
        <Text fw={700} size="lg">
          {cs.users.add}
        </Text>
        {create.error && <Alert color="red">{errorMessage(create.error)}</Alert>}
        <TextInput label={cs.users.name} value={name} onChange={(e) => setName(e.currentTarget.value)} />
        <TextInput label={cs.auth.email} type="email" value={email} onChange={(e) => setEmail(e.currentTarget.value)} />
        <Text size="sm" fw={600}>
          {cs.users.roles}
        </Text>
        <RolePicker value={roles} onChange={setRoles} />
        <Text size="sm" fw={600}>
          {cs.users.supervisor}
        </Text>
        <SupervisorPicker users={props.users} value={supervisorId} onChange={setSupervisorId} />
        <Group grow>
          <Button variant="default" onClick={props.onCancel}>
            {cs.common.cancel}
          </Button>
          <Button
            onClick={submit}
            loading={create.isPending}
            disabled={name.trim().length < 2 || !email.includes('@') || roles.length === 0}
          >
            {cs.common.save}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}

function UserCard(props: {
  user: UserDto;
  users: UserDto[];
  canManage: boolean;
  onSecret: (s: { name: string; password: string }) => void;
}) {
  const { user } = props;
  const trpc = useTRPC();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: trpc.users.list.queryKey() });
  const update = useMutation(trpc.users.update.mutationOptions({ onSuccess: refresh }));
  const reset = useMutation(trpc.users.resetCredentials.mutationOptions({ onSuccess: refresh }));
  const [editing, setEditing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [roles, setRoles] = useState<Role[]>(user.roles);
  const [supervisorId, setSupervisorId] = useState<string | null>(user.supervisorId);
  const supervisor = props.users.find((u) => u.id === user.supervisorId);
  const error = update.error ?? reset.error;

  return (
    <Card withBorder radius="lg" padding="lg" opacity={user.isActive ? 1 : 0.6}>
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap">
          <Text fw={700} size="lg">
            {user.name}
          </Text>
          <Group gap={6}>
            {!user.isActive && <Badge color="gray">{cs.users.inactive}</Badge>}
            <Badge color={user.totpEnabled ? 'green' : 'yellow'} variant="light">
              {user.totpEnabled ? cs.users.totpOn : cs.users.totpOff}
            </Badge>
          </Group>
        </Group>
        <Text c="dimmed" size="sm">
          {user.email}
        </Text>
        <Text size="sm">
          {user.roles.map((r) => ROLE_LABELS[r]).join(' · ')}
          {supervisor ? ` · ${cs.users.supervisor}: ${supervisor.name}` : ''}
        </Text>
        <Text c="dimmed" size="sm">
          {cs.users.lastLogin}: {formatDate(user.lastLoginAt)}
        </Text>
        {error && <Alert color="red">{errorMessage(error)}</Alert>}

        {props.canManage && !editing && (
          <Group gap="xs" mt="xs">
            <Button size="xs" variant="default" onClick={() => setEditing(true)}>
              Upravit
            </Button>
            <Button
              size="xs"
              variant="subtle"
              loading={update.isPending}
              onClick={() => update.mutate({ id: user.id, isActive: !user.isActive })}
            >
              {user.isActive ? cs.users.deactivate : cs.users.activate}
            </Button>
            <Button
              size="xs"
              variant={confirmReset ? 'filled' : 'subtle'}
              color={confirmReset ? 'red' : undefined}
              loading={reset.isPending}
              onClick={() => {
                if (!confirmReset) return setConfirmReset(true);
                setConfirmReset(false);
                reset.mutate({ id: user.id }, { onSuccess: (r) => props.onSecret({ name: user.name, password: r.temporaryPassword }) });
              }}
            >
              {confirmReset ? 'Opravdu obnovit?' : cs.users.resetCredentials}
            </Button>
          </Group>
        )}
        {confirmReset && (
          <Text size="sm" c="dimmed">
            {cs.users.resetCredentialsHint}
          </Text>
        )}

        {props.canManage && editing && (
          <Stack gap="sm" mt="xs">
            <Text size="sm" fw={600}>
              {cs.users.roles}
            </Text>
            <RolePicker value={roles} onChange={setRoles} />
            <Text size="sm" fw={600}>
              {cs.users.supervisor}
            </Text>
            <SupervisorPicker users={props.users} exceptId={user.id} value={supervisorId} onChange={setSupervisorId} />
            <Group grow>
              <Button variant="default" onClick={() => setEditing(false)}>
                {cs.common.cancel}
              </Button>
              <Button
                loading={update.isPending}
                disabled={roles.length === 0}
                onClick={() => update.mutate({ id: user.id, roles, supervisorId }, { onSuccess: () => setEditing(false) })}
              >
                {cs.common.save}
              </Button>
            </Group>
          </Stack>
        )}
      </Stack>
    </Card>
  );
}

/** Disciplína týmu – vidí všichni, aby byl tlak stejný na všechny (SPEC 6.4.1). */
function TeamDiscipline() {
  const trpc = useTRPC();
  const team = useQuery(trpc.discipline.team.queryOptions());
  if (team.isLoading) return <Loader size="sm" />;
  if (team.error) return <Alert color="red">{errorMessage(team.error)}</Alert>;
  const list = team.data ?? [];
  if (list.length === 0) return null;
  return (
    <Stack gap="xs">
      <Title order={2} size="h3">
        {cs.discipline.team}
      </Title>
      <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
        {list.map((m) => (
          <Card key={m.userId} withBorder radius="lg" padding="md" data-testid="team-member">
            <Group wrap="nowrap" align="flex-start">
              <ScoreRing score={m.score} size={72} />
              <Stack gap={6} style={{ flex: 1 }}>
                <Text fw={700}>{m.name}</Text>
                <Group gap={6}>
                  {m.overdueTasks > 0 && (
                    <Badge color="red" variant={m.blocked ? 'filled' : 'light'} size="sm">
                      po termínu {m.overdueTasks}
                    </Badge>
                  )}
                  <Badge color="gray" variant="light" size="sm">
                    obchody {m.openDeals}
                  </Badge>
                </Group>
                <WeeklyBars weekly={m.weekly} compact />
              </Stack>
            </Group>
          </Card>
        ))}
      </SimpleGrid>
    </Stack>
  );
}
