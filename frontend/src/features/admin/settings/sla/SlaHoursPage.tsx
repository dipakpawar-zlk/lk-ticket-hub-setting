import { useState } from 'react'

import {
  errorMessage,
  useMe,
  useSaveSettings,
  useSettings,
  type Day,
  type SettingsData,
  type SlaUnit,
} from '../api'
import {
  Button,
  Callout,
  Chip,
  ConfirmModal,
  Field,
  LinkButton,
  PageHead,
  Panel,
  Select,
  TextInput,
  useToast,
} from '../ui'
import styles from './SlaHoursPage.module.css'

const DAYS: Array<{ id: Day; name: string }> = [
  { id: 'mon', name: 'Mon' },
  { id: 'tue', name: 'Tue' },
  { id: 'wed', name: 'Wed' },
  { id: 'thu', name: 'Thu' },
  { id: 'fri', name: 'Fri' },
  { id: 'sat', name: 'Sat' },
  { id: 'sun', name: 'Sun' },
]

const UNIT_LABEL: Record<SlaUnit, string> = {
  business_days: 'business day(s) from when the request is raised',
  business_hours: 'business hour(s) from when the request is raised',
}
const MAX_VALUE: Record<SlaUnit, number> = { business_days: 60, business_hours: 720 }

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/**
 * The form. It starts from the saved values, and is remounted (see `key` below) whenever the saved
 * version changes, so after a save it shows exactly what the server stored.
 */
function SlaForm({ data, canEdit }: { data: SettingsData; canEdit: boolean }) {
  const toast = useToast()
  const save = useSaveSettings()
  const [value, setValue] = useState(String(data.sla.value))
  const [unit, setUnit] = useState<SlaUnit>(data.sla.unit)
  const [days, setDays] = useState<Day[]>(data.business_hours.days)
  const [start, setStart] = useState(data.business_hours.start)
  const [end, setEnd] = useState(data.business_hours.end)
  const [timezone, setTimezone] = useState(data.timezone)
  const [holidays, setHolidays] = useState<string[]>(data.holidays)
  const [newHoliday, setNewHoliday] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [confirming, setConfirming] = useState(false)

  const readOnly = !canEdit

  function check(): string[] {
    const found: string[] = []
    const number = Number(value)
    if (!Number.isInteger(number) || number < 1) found.push('The SLA must be a whole number, at least 1.')
    else if (number > MAX_VALUE[unit])
      found.push(`The SLA can be at most ${MAX_VALUE[unit]} ${unit.replace('_', ' ')}.`)
    if (days.length === 0) found.push('Pick at least one business day.')
    if (!start || !end) found.push('Enter the business hours.')
    else if (start >= end) found.push('Business hours must start before they end.')
    return found
  }

  function askToSave() {
    const found = check()
    setErrors(found)
    if (found.length === 0) setConfirming(true)
  }

  async function saveConfirmed() {
    setConfirming(false)
    try {
      await save.mutateAsync({
        sla: { value: Number(value), unit },
        business_hours: { days, start, end },
        timezone,
        holidays,
      })
      setErrors([])
      toast('Settings saved')
    } catch (error) {
      setErrors([errorMessage(error)])
    }
  }

  function addHoliday() {
    if (newHoliday && !holidays.includes(newHoliday)) setHolidays([...holidays, newHoliday].sort())
    setNewHoliday('')
  }

  return (
    <>
      <Panel className={styles.form}>
        {readOnly && (
          <Callout tone="info" icon="i" title="View only">
            <div>Only a Main Admin can change these settings.</div>
          </Callout>
        )}
        <Field label="SLA">
          <span className={styles.inline}>
            <TextInput
              type="number"
              min={1}
              className={styles.number}
              aria-label="SLA value"
              value={value}
              disabled={readOnly}
              onChange={(event) => setValue(event.target.value)}
            />
            <Select
              aria-label="SLA unit"
              value={unit}
              disabled={readOnly}
              onChange={(event) =>
                setUnit(event.target.value === 'business_hours' ? 'business_hours' : 'business_days')
              }
            >
              <option value="business_days">{UNIT_LABEL.business_days}</option>
              <option value="business_hours">{UNIT_LABEL.business_hours}</option>
            </Select>
          </span>
        </Field>
        <Field as="div" label="Business days">
          <div className={styles.days}>
            {DAYS.map((day) => (
              <label key={day.id} className={styles.day}>
                <input
                  type="checkbox"
                  checked={days.includes(day.id)}
                  disabled={readOnly}
                  onChange={(event) =>
                    setDays(
                      event.target.checked
                        ? DAYS.map((d) => d.id).filter((id) => id === day.id || days.includes(id))
                        : days.filter((id) => id !== day.id),
                    )
                  }
                />{' '}
                {day.name}
              </label>
            ))}
          </div>
        </Field>
        <Field as="div" label="Business hours">
          <span className={styles.inline}>
            <TextInput
              type="time"
              aria-label="Start time"
              value={start}
              disabled={readOnly}
              onChange={(event) => setStart(event.target.value)}
            />{' '}
            to{' '}
            <TextInput
              type="time"
              aria-label="End time"
              value={end}
              disabled={readOnly}
              onChange={(event) => setEnd(event.target.value)}
            />
          </span>
        </Field>
        <Field label="Time zone" help="Dates, weeks and due times use this time zone. [A] default">
          <Select
            className={styles.zone}
            aria-label="Time zone"
            value={timezone}
            disabled={readOnly}
            onChange={(event) => setTimezone(event.target.value)}
          >
            {data.time_zones.map((zone) => (
              <option key={zone}>{zone}</option>
            ))}
          </Select>
        </Field>
        <Field as="div" label="Holidays">
          <div className={styles.holidays}>
            {holidays.length === 0 && <span>None</span>}
            {holidays.map((holiday) => (
              <Chip key={holiday}>
                {formatDate(holiday)}{' '}
                {!readOnly && (
                  <LinkButton
                    danger
                    aria-label={`Remove ${formatDate(holiday)}`}
                    onClick={() => setHolidays(holidays.filter((h) => h !== holiday))}
                  >
                    ✕
                  </LinkButton>
                )}
              </Chip>
            ))}
          </div>
          {!readOnly && (
            <span className={styles.inlineTop}>
              <TextInput
                type="date"
                aria-label="Add holiday"
                value={newHoliday}
                onChange={(event) => setNewHoliday(event.target.value)}
              />
              <Button small disabled={!newHoliday} onClick={addHoliday}>
                + Add date
              </Button>
            </span>
          )}
        </Field>
        {errors.length > 0 && (
          <div role="alert">
            {errors.map((message) => (
              <div key={message}>{message}</div>
            ))}
          </div>
        )}
        {!readOnly && (
          <div>
            <Button variant="primary" disabled={save.isPending} onClick={askToSave}>
              Save
            </Button>
          </div>
        )}
      </Panel>
      <ConfirmModal
        open={confirming}
        title="Save SLA and business hours?"
        text="New requests use these settings from now on. Requests already raised keep their due date."
        actionLabel="Save"
        onConfirm={() => void saveConfirmed()}
        onCancel={() => setConfirming(false)}
      />
    </>
  )
}

/**
 * Settings → SLA & hours (reference screen W8). Loads and saves through the backend
 * (GET and PUT /admin/settings). Only users with the `sla.manage` permission can edit.
 */
export function SlaHoursPage() {
  const settings = useSettings()
  const me = useMe()
  const canEdit = me.data?.permissions.includes('sla.manage') ?? false

  let body
  if (settings.isPending) {
    body = <p role="status">Loading…</p>
  } else if (settings.isError) {
    body = (
      <>
        <Callout tone="warn" icon="!" title="Can’t load the settings">
          <div>{errorMessage(settings.error)}</div>
        </Callout>
        <div>
          <Button onClick={() => void settings.refetch()}>Try again</Button>
        </div>
      </>
    )
  } else {
    body = <SlaForm key={settings.data.version} data={settings.data} canEdit={canEdit} />
  }

  return (
    <>
      <PageHead
        title="SLA & hours"
        description="When a request becomes overdue. Used by the Queue and Metrics."
      />
      {body}
    </>
  )
}
