import { ActionIcon, Badge, Button, Drawer, Group, Indicator, Popover, ScrollArea, Stack, Text, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { cs, type NotificationDto } from '@mtsales/shared';
import { formatDateTime } from '../lib/format';
import { useTRPC } from '../lib/trpc';

const KIND_COLORS: Record<NotificationDto['kind'], string> = {
  digest: 'blue',
  escalation: 'red',
  task_due: 'orange',
  call_unlogged: 'grape',
  info: 'gray',
};
const KIND_LABELS: Record<NotificationDto['kind'], string> = {
  digest: 'Přehled',
  escalation: 'Eskalace',
  task_due: 'Úkol',
  call_unlogged: 'Hovor',
  info: 'Info',
};

export function BellIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

function List({ onPick }: { onPick: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const list = useQuery(trpc.notifications.list.queryOptions());
  const markRead = useMutation(trpc.notifications.markRead.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.notifications.pathKey() }) }));
  const items = list.data ?? [];
  const open = (n: NotificationDto) => {
    if (!n.read) markRead.mutate({ ids: [n.id] });
    onPick();
    if (n.url) navigate(n.url);
  };
  return (
    <Stack gap="xs">
      <Group justify="space-between">
        <Text fw={700}>{cs.notifications.title}</Text>
        {items.some((n) => !n.read) && (
          <Button size="compact-xs" variant="subtle" onClick={() => markRead.mutate({})}>
            {cs.notifications.markAllRead}
          </Button>
        )}
      </Group>
      {items.length === 0 && (
        <Text size="sm" c="dimmed">
          {cs.notifications.empty}
        </Text>
      )}
      {items.map((n) => (
        <UnstyledButton
          key={n.id}
          onClick={() => open(n)}
          data-testid="notification"
          p="xs"
          style={{ borderRadius: 8, background: n.read ? undefined : 'var(--mantine-color-brand-0)' }}
        >
          <Group gap={6} wrap="nowrap" align="flex-start">
            <Badge size="xs" variant="light" color={KIND_COLORS[n.kind]} w={72} style={{ flexShrink: 0, marginTop: 2 }}>
              {KIND_LABELS[n.kind]}
            </Badge>
            <div style={{ minWidth: 0 }}>
              <Text size="sm" fw={n.read ? 500 : 700}>
                {n.title}
              </Text>
              <Text size="xs" c="dimmed" lineClamp={2}>
                {n.body}
              </Text>
              <Text size="xs" c="dimmed">
                {formatDateTime(n.createdAt)}
              </Text>
            </div>
          </Group>
        </UnstyledButton>
      ))}
    </Stack>
  );
}

/** Zvonek v horní liště: počet nepřečtených a seznam upozornění. */
export function NotificationBell() {
  const trpc = useTRPC();
  const mobile = useMediaQuery('(max-width: 48em)');
  const [opened, setOpened] = useState(false);
  const unread = useQuery({ ...trpc.notifications.unreadCount.queryOptions(), refetchInterval: 60_000, refetchOnWindowFocus: true });
  const count = unread.data ?? 0;
  const button = (
    <Indicator label={count > 9 ? '9+' : count} size={18} disabled={count === 0} color="red" offset={4}>
      <ActionIcon variant="subtle" color="dark" size="lg" aria-label={`${cs.notifications.title} (${count})`} onClick={() => setOpened((o) => !o)} data-testid="bell">
        <BellIcon />
      </ActionIcon>
    </Indicator>
  );
  if (mobile)
    return (
      <>
        {button}
        <Drawer opened={opened} onClose={() => setOpened(false)} position="right" size="100%" title={null} withCloseButton>
          {opened && <List onPick={() => setOpened(false)} />}
        </Drawer>
      </>
    );
  return (
    <Popover opened={opened} onChange={setOpened} width={380} position="bottom-end" shadow="md" radius="md">
      <Popover.Target>{button}</Popover.Target>
      <Popover.Dropdown p="sm">
        <ScrollArea.Autosize mah={480}>{opened && <List onPick={() => setOpened(false)} />}</ScrollArea.Autosize>
      </Popover.Dropdown>
    </Popover>
  );
}
