import { Button, Card, Center, Loader, Stack, Text, Title } from '@mantine/core';
import { cs, ROLE_LABELS } from '@mtsales/shared';
import { PasskeysCard } from '../components/PasskeysCard';
import { session } from '../lib/session';
import { useMe } from '../lib/useMe';

export function AccountPage() {
  const { me, isLoading } = useMe();
  if (isLoading || !me)
    return (
      <Center p="xl">
        <Loader />
      </Center>
    );
  return (
    <Stack>
      <Title order={1}>{cs.nav.account}</Title>
      <Card withBorder radius="lg" padding="lg">
        <Text fw={700} size="lg">
          {me.name}
        </Text>
        <Text c="dimmed">{me.email}</Text>
        <Text c="dimmed">{me.roles.map((r) => ROLE_LABELS[r]).join(' · ')}</Text>
      </Card>
      <PasskeysCard />
      <Button variant="default" onClick={() => void session.signOut()}>
        {cs.auth.logout}
      </Button>
    </Stack>
  );
}
