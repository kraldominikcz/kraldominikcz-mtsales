import { Alert, Button, Card, Group, List, Stack, Switch, Text } from '@mantine/core';
import { notifications as toast } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { cs, type NotificationPrefsDto } from '@mtsales/shared';
import { formatDateTime } from '../lib/format';
import { disablePush, enablePush, existingSubscription, installPrompt, isIos, isStandalone, PushDeniedError, pushSupport } from '../lib/push';
import { errorMessage, useTRPC } from '../lib/trpc';

/** Návod na instalaci na plochu (iPhone: jen tak fungují upozornění). */
export function InstallCard() {
  const canPrompt = useSyncExternalStore(installPrompt.subscribe, installPrompt.available);
  if (isStandalone())
    return (
      <Card withBorder radius="lg" padding="lg">
        <Text fw={700}>{cs.notifications.install}</Text>
        <Text size="sm" c="green">
          {cs.notifications.installed}
        </Text>
      </Card>
    );
  return (
    <Card withBorder radius="lg" padding="lg" data-testid="install-card">
      <Text fw={700} mb="xs">
        {cs.notifications.install}
      </Text>
      <List size="sm" spacing={6}>
        <List.Item fw={isIos() ? 700 : undefined}>{cs.notifications.installIos}</List.Item>
        <List.Item>{cs.notifications.installChrome}</List.Item>
      </List>
      {canPrompt && (
        <Button mt="sm" onClick={() => void installPrompt.show()}>
          {cs.notifications.installButton}
        </Button>
      )}
    </Card>
  );
}

/** Upozornění: zapnutí v tomto zařízení, co posílat, seznam zařízení, zkouška (SPEC 6.4). */
export function NotificationsCard() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const setup = useQuery(trpc.notifications.setup.queryOptions());
  const [thisEndpoint, setThisEndpoint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const support = pushSupport();

  const refresh = (data: unknown) => qc.setQueryData(trpc.notifications.setup.queryKey(), data as never);
  const subscribe = useMutation(trpc.notifications.subscribe.mutationOptions({ onSuccess: refresh }));
  const vapidKey = setup.data?.vapidPublicKey ?? null;
  const resync = subscribe.mutate;

  // Odběr v prohlížeči znovu uložit na server (stejný telefon, jiný přihlášený uživatel; smazaný záznam).
  useEffect(() => {
    if (!vapidKey || support !== 'supported') return;
    void existingSubscription(vapidKey).then((sub) => {
      setThisEndpoint(sub?.endpoint ?? null);
      if (sub) resync(sub);
    });
  }, [vapidKey, support, resync]);

  const unsubscribe = useMutation(trpc.notifications.unsubscribe.mutationOptions({ onSuccess: refresh }));
  const removeDevice = useMutation(trpc.notifications.removeDevice.mutationOptions({ onSuccess: refresh }));
  const remove = async (id: string, endpoint: string) => {
    if (endpoint === thisEndpoint) await turnOff();
    else removeDevice.mutate({ id });
  };
  // Okamžitě přepnout (bez čekání na server), aby dvě rychlá klepnutí neuložila stejnou hodnotu.
  const savePrefs = useMutation(
    trpc.notifications.savePrefs.mutationOptions({
      onMutate: (prefs) => {
        qc.setQueryData(trpc.notifications.setup.queryKey(), (old) => (old ? { ...old, prefs } : old));
      },
      onSuccess: refresh,
      onError: () => void qc.invalidateQueries({ queryKey: trpc.notifications.setup.queryKey() }),
    }),
  );
  const sendTest = useMutation(
    trpc.notifications.sendTest.mutationOptions({
      onSuccess: (r) => toast.show({ color: r.delivered > 0 ? 'green' : 'yellow', message: cs.notifications.testSent(r.delivered) }),
      onError: (e) => toast.show({ color: 'red', message: errorMessage(e) }),
    }),
  );

  if (!setup.data) return null;
  const s = setup.data;
  // Zapnuto v tomto zařízení = prohlížeč má odběr a server ho zná.
  const activeHere = !!thisEndpoint;

  const turnOn = async () => {
    setProblem(null);
    if (!s.vapidPublicKey) return setProblem(cs.notifications.pushNotConfigured);
    setBusy(true);
    try {
      const sub = await enablePush(s.vapidPublicKey);
      await subscribe.mutateAsync(sub);
      setThisEndpoint(sub.endpoint);
    } catch (e) {
      setProblem(e instanceof PushDeniedError ? cs.notifications.pushDenied : e instanceof TRPCClientError ? errorMessage(e) : cs.notifications.pushFailed);
    } finally {
      setBusy(false);
    }
  };
  const turnOff = async () => {
    setBusy(true);
    try {
      const endpoint = await disablePush();
      if (endpoint) await unsubscribe.mutateAsync({ endpoint });
      setThisEndpoint(null);
    } finally {
      setBusy(false);
    }
  };
  const pref = (key: keyof NotificationPrefsDto) => (
    <Switch
      label={
        key === 'push' ? cs.notifications.prefPush : key === 'email' ? cs.notifications.prefEmail : key === 'morningDigest' ? cs.notifications.prefMorning : cs.notifications.prefEvening
      }
      checked={s.prefs[key]}
      onChange={(e) => savePrefs.mutate({ ...s.prefs, [key]: e.currentTarget.checked })}
    />
  );

  return (
    <Card withBorder radius="lg" padding="lg" data-testid="notifications-card">
      <Stack gap="sm">
        <Text fw={700}>{cs.notifications.settings}</Text>
        <Text size="sm" c="dimmed">
          {cs.notifications.settingsHint}
        </Text>

        <div>
          <Text size="sm" fw={600} mb={4}>
            {cs.notifications.push}
          </Text>
          {!s.vapidPublicKey ? (
            <Alert color="yellow">{cs.notifications.pushNotConfigured}</Alert>
          ) : support === 'supported' ? (
            <Group gap="xs">
              {activeHere ? (
                <>
                  <Text size="sm" c="green" fw={600}>
                    {cs.notifications.pushActive}
                  </Text>
                  <Button size="xs" variant="default" onClick={() => void turnOff()} loading={busy}>
                    {cs.notifications.pushOff}
                  </Button>
                </>
              ) : (
                <Button size="xs" onClick={() => void turnOn()} loading={busy}>
                  {cs.notifications.pushOn}
                </Button>
              )}
              <Button size="xs" variant="subtle" onClick={() => sendTest.mutate()} loading={sendTest.isPending}>
                {cs.notifications.test}
              </Button>
            </Group>
          ) : (
            <Alert color="yellow">{cs.notifications.pushUnsupported}</Alert>
          )}
          {problem && (
            <Alert color="red" mt="xs">
              {problem}
            </Alert>
          )}
        </div>

        <Stack gap={6}>
          {pref('push')}
          {pref('email')}
          {!s.emailConfigured && (
            <Text size="xs" c="dimmed">
              {cs.notifications.emailNotConfigured}
            </Text>
          )}
          {pref('morningDigest')}
          {pref('eveningDigest')}
          <Text size="xs" c="dimmed">
            {cs.notifications.prefDigestHint}
          </Text>
        </Stack>

        <div>
          <Text size="sm" fw={600} mb={4}>
            {cs.notifications.devices}
          </Text>
          {s.devices.length === 0 && (
            <Text size="sm" c="dimmed">
              {cs.notifications.noDevices}
            </Text>
          )}
          {s.devices.map((d) => (
            <Group key={d.id} justify="space-between" wrap="nowrap" data-testid="push-device">
              <div>
                <Text size="sm">
                  {d.label ?? '—'}
                  {d.endpoint === thisEndpoint ? ` (${cs.notifications.thisDevice})` : ''}
                </Text>
                <Text size="xs" c="dimmed">
                  {d.lastSuccessAt ? `naposledy doručeno ${formatDateTime(d.lastSuccessAt)}` : `přidáno ${formatDateTime(d.createdAt)}`}
                </Text>
              </div>
              <Button size="compact-xs" variant="subtle" color="red" onClick={() => void remove(d.id, d.endpoint)}>
                {cs.notifications.removeDevice}
              </Button>
            </Group>
          ))}
        </div>
      </Stack>
    </Card>
  );
}
