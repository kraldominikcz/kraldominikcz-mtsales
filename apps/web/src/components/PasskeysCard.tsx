import { Alert, Button, Card, Group, Stack, Text } from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cs } from '@mtsales/shared';
import { usePlatformAuthenticator, useRegisterPasskey } from '../lib/passkeys';
import { errorMessage, useTRPC } from '../lib/trpc';
import { DEVICE_NAME } from '../pages/LoginPage';

const fmt = (iso: string) => new Date(iso).toLocaleString('cs-CZ', { dateStyle: 'short', timeStyle: 'short' });

/** Účet: přihlašování Face ID / otiskem prstu na jednotlivých zařízeních. */
export function PasskeysCard() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const platform = usePlatformAuthenticator();
  const list = useQuery(trpc.passkeys.list.queryOptions());
  const register = useRegisterPasskey(DEVICE_NAME);
  const remove = useMutation(
    trpc.passkeys.remove.mutationOptions({
      onSuccess: () => qc.invalidateQueries({ queryKey: trpc.passkeys.list.queryKey() }),
    }),
  );

  return (
    <Card withBorder radius="lg" padding="lg">
      <Stack gap="sm">
        <Text fw={700} size="lg">
          {cs.auth.passkeyTitle}
        </Text>
        <Text c="dimmed" size="sm">
          {cs.auth.passkeyHint}
        </Text>
        {remove.error && <Alert color="red">{errorMessage(remove.error)}</Alert>}
        {(list.data ?? []).length === 0 ? (
          <Text size="sm">{cs.auth.passkeyNone}</Text>
        ) : (
          (list.data ?? []).map((p) => (
            <Group key={p.id} justify="space-between" wrap="nowrap" data-testid="passkey-row">
              <div>
                <Text fw={600}>{p.deviceName ?? 'Zařízení'}</Text>
                <Text size="xs" c="dimmed">
                  Zapnuto {fmt(p.createdAt)}
                  {p.lastUsedAt ? ` · ${cs.auth.passkeyLastUsed} ${fmt(p.lastUsedAt)}` : ''}
                </Text>
              </div>
              <Button size="xs" variant="subtle" color="gray" loading={remove.isPending} onClick={() => remove.mutate({ id: p.id })}>
                {cs.auth.passkeyRemove}
              </Button>
            </Group>
          ))
        )}
        {platform === false ? (
          <Text size="sm" c="dimmed">
            {cs.auth.passkeyUnsupported}
          </Text>
        ) : (
          <Button onClick={() => register.mutate()} loading={register.isPending} disabled={platform === null}>
            {cs.auth.passkeyAdd}
          </Button>
        )}
      </Stack>
    </Card>
  );
}

const OFFER_KEY = 'mtsales.passkeyOfferDismissed';
const readDismissed = () => {
  try {
    return localStorage.getItem(OFFER_KEY) === '1';
  } catch {
    return false;
  }
};

/** Po přihlášení nabídne zapnutí Face ID / otisku, pokud ho uživatel ještě nemá a zařízení ho umí. */
export function PasskeyOffer() {
  const trpc = useTRPC();
  const platform = usePlatformAuthenticator();
  const list = useQuery(trpc.passkeys.list.queryOptions());
  const register = useRegisterPasskey(DEVICE_NAME);
  const dismissed = readDismissed();
  if (!platform || dismissed || !list.data || list.data.length > 0 || register.isSuccess) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(OFFER_KEY, '1');
    } catch {
      /* úložiště nedostupné – nabídka se ukáže znovu */
    }
    void list.refetch();
  };
  return (
    <Alert color="brand" variant="light" title={cs.auth.passkeyOffer}>
      <Stack gap="xs">
        <Text size="sm">{cs.auth.passkeyHint}</Text>
        <Group gap="xs">
          <Button size="xs" onClick={() => register.mutate()} loading={register.isPending}>
            {cs.auth.passkeyAdd}
          </Button>
          <Button size="xs" variant="subtle" color="gray" onClick={dismiss}>
            {cs.auth.passkeyLater}
          </Button>
        </Group>
      </Stack>
    </Alert>
  );
}
