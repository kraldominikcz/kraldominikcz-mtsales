import { Group, Text } from '@mantine/core';

/** Logo manageTOGETHER + název aplikace. */
export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const height = size === 'lg' ? 56 : 32;
  return (
    <Group gap="sm" wrap="nowrap">
      <img src="/brand/managetogether.png" alt="manageTOGETHER" height={height} style={{ display: 'block' }} />
      <Text fw={800} size={size === 'lg' ? 'xl' : 'lg'} c="dark.7">
        mt<span style={{ color: 'var(--mantine-color-brand-6)' }}>SALES</span>
      </Text>
    </Group>
  );
}
