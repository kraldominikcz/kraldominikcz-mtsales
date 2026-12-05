import { Group, Text } from '@mantine/core';

export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const box = size === 'lg' ? 48 : 32;
  return (
    <Group gap="xs" wrap="nowrap">
      <div
        aria-hidden
        style={{
          width: box,
          height: box,
          borderRadius: box * 0.22,
          background: 'var(--mantine-color-brand-8)',
          color: '#fff',
          display: 'grid',
          placeItems: 'center',
          fontWeight: 800,
          fontSize: box * 0.5,
          letterSpacing: -1,
        }}
      >
        mt
      </div>
      <Text fw={800} size={size === 'lg' ? 'xl' : 'lg'} c="brand.8">
        mt<span style={{ color: 'var(--mantine-color-accent-5)' }}>SALES</span>
      </Text>
    </Group>
  );
}
