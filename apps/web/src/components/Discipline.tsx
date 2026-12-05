import { Group, Progress, RingProgress, Stack, Text } from '@mantine/core';
import { cs, type WeeklyProgressDto } from '@mtsales/shared';

export const scoreColor = (score: number) => (score >= 80 ? 'green' : score >= 50 ? 'yellow' : 'red');

export function ScoreRing({ score, size = 120 }: { score: number; size?: number }) {
  return (
    <RingProgress
      size={size}
      thickness={size / 10}
      roundCaps
      sections={[{ value: score, color: scoreColor(score) }]}
      label={
        <Text ta="center" fw={800} size={size > 80 ? 'xl' : 'sm'} data-testid="score">
          {score}
        </Text>
      }
    />
  );
}

export function WeeklyBars({ weekly, compact = false }: { weekly: WeeklyProgressDto; compact?: boolean }) {
  const rows = [
    { key: 'calls', label: cs.discipline.calls, ...weekly.calls },
    { key: 'meetings', label: cs.discipline.meetings, ...weekly.meetings },
    { key: 'offers', label: cs.discipline.offers, ...weekly.offers },
  ];
  return (
    <Stack gap={compact ? 4 : 'xs'}>
      {rows.map((r) => {
        const pct = r.target ? Math.min(100, (r.done / r.target) * 100) : 100;
        return (
          <div key={r.key}>
            <Group justify="space-between" gap={4}>
              <Text size={compact ? 'xs' : 'sm'}>{r.label}</Text>
              <Text size={compact ? 'xs' : 'sm'} fw={600}>
                {r.done} / {r.target}
              </Text>
            </Group>
            <Progress value={pct} color={pct >= 100 ? 'green' : 'brand'} size={compact ? 'sm' : 'md'} radius="xl" />
          </div>
        );
      })}
    </Stack>
  );
}
