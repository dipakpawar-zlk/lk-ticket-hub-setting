import { Button, Group, Stack, Text, TextInput } from '@mantine/core'
import { useState, type KeyboardEvent } from 'react'

import classes from './settings.module.css'

type HolidayListProps = {
  /** The holiday dates, each as "YYYY-MM-DD". */
  holidays: string[]
  /** Called with the new list whenever a date is added or removed. */
  onChange: (holidays: string[]) => void
}

/** "2026-12-25" becomes "25 Dec 2026". Built from numbers, so the time zone can't shift the day. */
function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function HolidayList({ holidays, onChange }: HolidayListProps) {
  // The date being typed, before it is added. "" means nothing chosen.
  const [date, setDate] = useState('')
  const [message, setMessage] = useState<string | undefined>(undefined)

  function addDate() {
    if (date === '') {
      setMessage('Choose a date to add.')
      return
    }
    if (holidays.includes(date)) {
      setMessage('That date is already in the list.')
      return
    }
    // "YYYY-MM-DD" dates sort correctly as plain text, so the list stays oldest to newest.
    onChange([...holidays, date].sort())
    setDate('')
    setMessage(undefined)
  }

  function removeDate(isoDate: string) {
    onChange(holidays.filter((existing) => existing !== isoDate))
    setMessage(undefined)
  }

  // This box sits inside the page's <form>. Without this, pressing Enter here would
  // submit (save) the whole form. We add the date instead.
  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      addDate()
    }
  }

  return (
    <>
      <div className={classes.row}>
        <div className={classes.rowLabel}>
          <label htmlFor="holiday-date" className={classes.label}>
            Add a holiday
          </label>
          <Text size="sm" c="dimmed">
            Dates that don’t count as business days.
          </Text>
        </div>
        <div className={classes.rowControl}>
          <Stack gap="xs">
            <Group gap="sm" wrap="wrap" align="flex-start">
              <TextInput
                id="holiday-date"
                type="date"
                w={180}
                value={date}
                onChange={(event) => {
                  setDate(event.currentTarget.value)
                  setMessage(undefined)
                }}
                onKeyDown={handleKeyDown}
                error={message !== undefined}
              />
              <Button type="button" variant="default" onClick={addDate}>
                Add date
              </Button>
            </Group>
            {message && (
              <Text size="sm" c="red" role="alert">
                {message}
              </Text>
            )}
          </Stack>
        </div>
      </div>

      <div className={classes.row}>
        <div className={classes.rowLabel}>
          <div className={classes.label}>Holidays added</div>
        </div>
        <div className={classes.rowControl}>
          {holidays.length === 0 ? (
            <Text c="dimmed">No holidays added yet.</Text>
          ) : (
            <ul className={classes.holidayList} aria-label="Added holidays">
              {holidays.map((isoDate) => (
                <li key={isoDate} className={classes.holidayItem}>
                  <time dateTime={isoDate}>{formatDate(isoDate)}</time>
                  <Button
                    type="button"
                    variant="subtle"
                    color="red"
                    size="compact-sm"
                    aria-label={`Remove ${formatDate(isoDate)}`}
                    onClick={() => removeDate(isoDate)}
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  )
}
