import { Badge, Button, Card, Group, Loader, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'

import { fetchHealth } from './api'

type Tone = 'ok' | 'bad' | 'neutral'

const toneColor: Record<Tone, string> = { ok: 'green', bad: 'red', neutral: 'gray' }

function StatusCard({
  label,
  value,
  tone,
  hint,
}: {
  label: string
  value: string
  tone: Tone
  hint: string
}) {
  return (
    <Card withBorder padding="md" radius="md">
      <Stack gap={6}>
        <Text size="xs" tt="uppercase" fw={600} c="dimmed" style={{ letterSpacing: '0.06em' }}>
          {label}
        </Text>
        <Badge color={toneColor[tone]} variant="light" size="lg" w="fit-content">
          {value}
        </Badge>
        <Text size="sm" c="dimmed">
          {hint}
        </Text>
      </Stack>
    </Card>
  )
}

export function StatusPage() {
  const health = useQuery({ queryKey: ['health'], queryFn: fetchHealth, retry: false })

  const apiReachable = health.isSuccess
  const dbOk = health.data?.database === 'ok'

  return (
    <Stack gap="lg" maw={900}>
      <Group justify="space-between" align="flex-end">
        <div>
          <Title order={2}>System status</Title>
          <Text c="dimmed">Checks that the app’s parts are running and can talk to each other.</Text>
        </div>
        <Button variant="default" onClick={() => void health.refetch()} loading={health.isFetching}>
          Check again
        </Button>
      </Group>

      {health.isPending ? (
        <Group gap="sm">
          <Loader size="sm" />
          <Text>Checking…</Text>
        </Group>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
          <StatusCard
            label="Backend"
            value={apiReachable ? 'OK' : 'Unreachable'}
            tone={apiReachable ? 'ok' : 'bad'}
            hint={apiReachable ? 'The API answered.' : 'Start it with “make up”, then check again.'}
          />
          <StatusCard
            label="Database"
            value={!apiReachable ? 'Unknown' : dbOk ? 'OK' : 'Unavailable'}
            tone={!apiReachable ? 'neutral' : dbOk ? 'ok' : 'bad'}
            hint={
              !apiReachable
                ? 'Shown once the backend answers.'
                : dbOk
                  ? 'PostgreSQL answered a test query.'
                  : 'The API can’t reach PostgreSQL. Is the database container running?'
            }
          />
          <StatusCard
            label="Environment"
            value={health.data?.app_env ?? 'Unknown'}
            tone="neutral"
            hint="Which settings the backend is running with."
          />
          <StatusCard
            label="Zoho connection"
            value={health.data ? `Zoho: ${health.data.zoho_mode}` : 'Unknown'}
            tone="neutral"
            hint="“fake” means the local stand-in; real Zoho is never used in development."
          />
        </SimpleGrid>
      )}
    </Stack>
  )
}
