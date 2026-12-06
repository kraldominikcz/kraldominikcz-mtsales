import { Button, Card, Center, Loader, Stack, Text, Title } from '@mantine/core';
import { cs, ROLE_LABELS } from '@mtsales/shared';
import { InstallCard, NotificationsCard } from '../components/NotificationsCard';
import { PasskeysCard } from '../components/PasskeysCard';
import { session } from '../lib/session';
import { useNavigate } from 'react-router';
import { useMe } from '../lib/useMe';

export function AccountPage() {
  const { me, isLoading, can } = useMe();
  const navigate = useNavigate();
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
      <NotificationsCard />
      <InstallCard />
      <PasskeysCard />
      {can('settings.manage') && (
        <Button variant="default" onClick={() => navigate('/nastaveni')}>
          {cs.nav.settings}
        </Button>
      )}
      <Button variant="default" onClick={() => void session.signOut()}>
        {cs.auth.logout}
      </Button>
    </Stack>
  );
}
