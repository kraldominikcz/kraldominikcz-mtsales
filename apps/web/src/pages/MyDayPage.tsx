import { Card, Center, Loader, Stack, Text, Title } from '@mantine/core';
import { cs, ROLE_LABELS } from '@mtsales/shared';
import { PasskeyOffer } from '../components/PasskeysCard';
import { useMe } from '../lib/useMe';

export function MyDayPage() {
  const { me, isLoading } = useMe();
  if (isLoading || !me)
    return (
      <Center p="xl">
        <Loader />
      </Center>
    );
  return (
    <Stack>
      <Title order={1}>{cs.myDay.greeting(me.name.split(' ')[0] ?? me.name)}</Title>
      <Text c="dimmed">{me.roles.map((r) => ROLE_LABELS[r]).join(' · ')}</Text>
      <PasskeyOffer />
      <Card withBorder radius="lg" padding="lg">
        <Text>{cs.myDay.placeholder}</Text>
      </Card>
    </Stack>
  );
}
