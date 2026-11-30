import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  NumberInput,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent, type ReactNode } from 'react'

import { fetchSettings, saveSettings } from './api'
import { HolidayList } from './HolidayList'
import classes from './settings.module.css'
import type { SettingsValues } from './types'

/** TanStack Query remembers the loaded settings under this name. */
const SETTINGS_KEY = ['admin-settings']

/** The timezones the dropdown offers. Only UK time for now. */
const TIMEZONE_OPTIONS = [{ value: 'Europe/London', label: 'Europe/London (UK time)' }]

/** What the form holds while the admin types. The SLA box can be empty, so it allows ''. */
type FormState = Omit<SettingsValues, 'slaBusinessDays'> & { slaBusinessDays: number | '' }

type Problems = {
  /** Message shown under the SLA box. */
  sla?: string
  /** Message shown under the shift-end box. */
  shiftEnd?: string
  /** Everything still to fix, listed under the Save button. Empty means the form is valid. */
  all: string[]
}

/** Check the form. This is what decides whether Save is enabled. */
function findProblems(form: FormState): Problems {
  const problems: Problems = { all: [] }
  const sla = form.slaBusinessDays

  if (sla === '' || !Number.isInteger(sla) || sla < 1) {
    problems.sla = 'Enter a whole number of business days, 1 or more.'
    problems.all.push('Enter the SLA target (a whole number, 1 or more).')
  }

  if (form.shiftStart === '') problems.all.push('Enter the shift start time.')
  if (form.shiftEnd === '') problems.all.push('Enter the shift end time.')

  // Our schedule is always overnight, so the end time must be EARLIER than the start time.
  // Times look like "21:30", so comparing them as text also orders them in time.
  if (form.shiftStart !== '' && form.shiftEnd !== '' && form.shiftEnd >= form.shiftStart) {
    problems.shiftEnd =
      form.shiftEnd === form.shiftStart
        ? 'The end time can’t be the same as the start time. The shift must end on the following day, so choose an earlier end time.'
        : 'The shift must end on the following day, so the end time must be earlier than the start time.'
    problems.all.push(
      'Choose a shift end time earlier than the start time. The shift must end on the following day.',
    )
  }

  if (form.timezone === '') problems.all.push('Choose a timezone.')

  return problems
}

/** A section: a small heading on top and a white card underneath. */
function Section({ title, badge, children }: { title: string; badge?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <Group gap="sm" mb="sm">
        <Title order={3} className={classes.sectionHeading}>
          {title}
        </Title>
        {badge}
      </Group>
      <Card withBorder padding="lg" radius="lg">
        <Stack gap="md">{children}</Stack>
      </Card>
    </section>
  )
}

/** One row of the form: the label on the left, the input on the right. */
function SettingRow({
  label,
  htmlFor,
  required,
  description,
  children,
}: {
  label: string
  htmlFor: string
  required?: boolean
  description?: string
  children: ReactNode
}) {
  return (
    <div className={classes.row}>
      <div className={classes.rowLabel}>
        <label htmlFor={htmlFor} className={classes.label}>
          {label}
          {required && (
            <span className={classes.required} aria-hidden="true">
              {' '}
              *
            </span>
          )}
        </label>
        {description && (
          <Text size="sm" c="dimmed">
            {description}
          </Text>
        )}
      </div>
      <div className={classes.rowControl}>{children}</div>
    </div>
  )
}

function SettingsForm({ initial }: { initial: SettingsValues }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<FormState>(initial)

  const save = useMutation({
    mutationFn: saveSettings,
    // Keep the remembered copy up to date, so coming back to this page shows what was saved.
    onSuccess: (saved) => queryClient.setQueryData(SETTINGS_KEY, saved),
  })

  const problems = findProblems(form)
  const isValid = problems.all.length === 0

  // The end belongs to the following day when it is earlier than the start.
  const endsNextDay = form.shiftStart !== '' && form.shiftEnd !== '' && form.shiftEnd < form.shiftStart
  const timezoneLabel = TIMEZONE_OPTIONS.find((o) => o.value === form.timezone)?.label ?? form.timezone

  /** Every edit goes through here, so an old "Saved" message disappears when you edit again. */
  function updateForm(next: FormState) {
    setForm(next)
    if (!save.isIdle) save.reset()
  }

  function changeSla(value: string | number) {
    // Mantine normally gives a number, but gives text such as "05" while a leading zero is
    // being typed. Convert that text to a number instead of throwing the typing away.
    const number = value === '' ? Number.NaN : Number(value)
    updateForm({ ...form, slaBusinessDays: Number.isNaN(number) ? '' : number })
  }

  function changeTimezone(value: string | null) {
    if (value) updateForm({ ...form, timezone: value })
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const { slaBusinessDays } = form
    if (!isValid || slaBusinessDays === '') return
    save.mutate({ ...form, slaBusinessDays })
  }

  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="xl">
        <Section title="SLA">
          <SettingRow
            label="SLA target"
            htmlFor="sla-target"
            required
            description="How long a request can stay open before it counts as overdue."
          >
            <Group gap="sm" wrap="nowrap" align="flex-start">
              <NumberInput
                id="sla-target"
                w={120}
                min={1}
                allowDecimal={false}
                allowNegative={false}
                value={form.slaBusinessDays}
                onChange={changeSla}
                error={problems.sla}
              />
              <Text pt={6}>business day(s)</Text>
            </Group>
          </SettingRow>
        </Section>

        <Section
          title="Business hours · UK time"
          badge={
            <Badge variant="light" color="orange">
              Provisional, exact times not confirmed
            </Badge>
          }
        >
          <Text size="sm" c="dimmed">
            The working shift runs overnight, from the evening to the following morning. All times are in{' '}
            {timezoneLabel}.
          </Text>

          <SettingRow
            label="Shift start"
            htmlFor="shift-start"
            required
            description="When the working shift begins."
          >
            <TextInput
              id="shift-start"
              type="time"
              w={160}
              value={form.shiftStart}
              onChange={(event) => updateForm({ ...form, shiftStart: event.currentTarget.value })}
            />
          </SettingRow>

          <SettingRow
            label="Shift end"
            htmlFor="shift-end"
            required
            description="Must be earlier than the start time, because the shift ends the following day."
          >
            <Stack gap="xs">
              <Group gap="sm" wrap="wrap" align="flex-start">
                <TextInput
                  id="shift-end"
                  type="time"
                  w={160}
                  value={form.shiftEnd}
                  onChange={(event) => updateForm({ ...form, shiftEnd: event.currentTarget.value })}
                />
                {endsNextDay && (
                  <Badge variant="light" color="teal" mt={6}>
                    +1 day · ends the next day
                  </Badge>
                )}
              </Group>
              {problems.shiftEnd && (
                <Text size="sm" c="red" role="alert">
                  {problems.shiftEnd}
                </Text>
              )}
            </Stack>
          </SettingRow>

          {endsNextDay && (
            <Text size="sm">
              Each shift starts at <strong>{form.shiftStart}</strong> and ends at{' '}
              <strong>{form.shiftEnd}</strong> the following day (UK time).
            </Text>
          )}
        </Section>

        <Section title="Timezone">
          <SettingRow label="Timezone" htmlFor="timezone" required description="Shown as UK time.">
            <Select
              id="timezone"
              w={280}
              data={TIMEZONE_OPTIONS}
              value={form.timezone}
              onChange={changeTimezone}
              allowDeselect={false}
            />
          </SettingRow>
        </Section>

        <Section title="Holidays">
          <HolidayList holidays={form.holidays} onChange={(holidays) => updateForm({ ...form, holidays })} />
        </Section>

        <Stack gap="sm">
          <div>
            <Button type="submit" disabled={!isValid} loading={save.isPending} className={classes.saveButton}>
              Save changes
            </Button>
          </div>

          {!isValid && (
            <div>
              <Text size="sm" c="dimmed">
                Before you can save:
              </Text>
              <ul className={classes.problemList}>
                {problems.all.map((problem) => (
                  <li key={problem}>
                    <Text size="sm" c="dimmed" span>
                      {problem}
                    </Text>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {save.isSuccess && (
            <Alert color="teal" title="Settings saved (demo mode)">
              Saved in this browser tab only. Nothing was sent to a server, and the settings reset when you
              reload the page.
            </Alert>
          )}
          {save.isError && (
            <Alert color="red" title="Couldn’t save the settings">
              Something went wrong. Please try again.
            </Alert>
          )}
        </Stack>
      </Stack>
    </form>
  )
}

export function SettingsPage() {
  const settings = useQuery({ queryKey: SETTINGS_KEY, queryFn: fetchSettings })

  return (
    <Stack gap="lg" maw={900} className={classes.page}>
      <div>
        <Title order={2} className={classes.title}>
          Settings
        </Title>
        <Text c="dimmed">Control how the SLA clock works for service requests.</Text>
      </div>

      <div className={classes.demoStrip}>
        Demo mode · sample data only · changes are saved in memory and are not sent to a server
      </div>

      {settings.isPending && (
        <Group gap="sm">
          <Loader size="sm" />
          <Text>Loading settings…</Text>
        </Group>
      )}

      {settings.isError && (
        <Alert color="red" title="Couldn’t load the settings">
          <Stack gap="sm" align="flex-start">
            <Text size="sm">Something went wrong while loading the settings.</Text>
            <Button variant="default" onClick={() => void settings.refetch()}>
              Try again
            </Button>
          </Stack>
        </Alert>
      )}

      {settings.isSuccess && <SettingsForm initial={settings.data} />}
    </Stack>
  )
}
