import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { renderWithProviders } from '../../../test/render'
import * as api from './api'
import { SettingsPage } from './SettingsPage'

// Keep the real mock API, but wrap its two functions so a test can count the calls
// and make one call fail on purpose. State is still stored inside the real api.ts.
vi.mock('./api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api')>()
  return {
    ...actual,
    fetchSettings: vi.fn(actual.fetchSettings),
    saveSettings: vi.fn(actual.saveSettings),
  }
})

let user: ReturnType<typeof userEvent.setup>

beforeEach(() => {
  vi.clearAllMocks() // forget calls counted in the previous test
  api.resetMockSettings() // every test starts from the original values
  user = userEvent.setup()
})

/** Render the page and wait until the form has loaded. */
async function renderPage() {
  const view = renderWithProviders(<SettingsPage />)
  await screen.findByLabelText(/sla target/i)
  return view
}

function saveButton() {
  return screen.getByRole('button', { name: 'Save changes' })
}

/** Fill both shift times. These are made-up test values, not real business hours. */
function fillTimes(start: string, end: string) {
  fireEvent.change(screen.getByLabelText(/shift start/i), { target: { value: start } })
  fireEvent.change(screen.getByLabelText(/shift end/i), { target: { value: end } })
}

async function addHoliday(date: string) {
  fireEvent.change(screen.getByLabelText('Add a holiday'), { target: { value: date } })
  await user.click(screen.getByRole('button', { name: 'Add date' }))
}

describe('SettingsPage', () => {
  describe('loading and starting values', () => {
    it('shows a loading message first', async () => {
      renderWithProviders(<SettingsPage />)

      expect(screen.getByText('Loading settings…')).toBeInTheDocument()
      expect(await screen.findByLabelText(/sla target/i)).toBeInTheDocument()
      expect(screen.queryByText('Loading settings…')).not.toBeInTheDocument()
    })

    it('starts the SLA at 1 business day', async () => {
      await renderPage()

      expect(screen.getByLabelText(/sla target/i)).toHaveDisplayValue('1')
      expect(screen.getByText('business day(s)')).toBeInTheDocument()
    })

    it('shows the timezone as UK time', async () => {
      await renderPage()

      expect(screen.getByLabelText(/timezone/i)).toHaveDisplayValue('Europe/London (UK time)')
    })

    it('starts with empty shift times', async () => {
      await renderPage()

      expect(screen.getByLabelText(/shift start/i)).toHaveValue('')
      expect(screen.getByLabelText(/shift end/i)).toHaveValue('')
    })

    it('starts with no holidays and shows the empty message', async () => {
      await renderPage()

      expect(screen.getByText('No holidays added yet.')).toBeInTheDocument()
      expect(screen.queryByRole('list', { name: 'Added holidays' })).not.toBeInTheDocument()
    })

    it('shows the demo notice and the provisional badge', async () => {
      await renderPage()

      expect(screen.getByText(/sample data only/)).toBeInTheDocument()
      expect(screen.getByText('Provisional, exact times not confirmed')).toBeInTheDocument()
    })
  })

  describe('required fields and the Save button', () => {
    it('keeps Save disabled until the shift times are entered', async () => {
      await renderPage()

      expect(saveButton()).toBeDisabled()
      expect(screen.getByText('Before you can save:')).toBeInTheDocument()
      expect(screen.getByText('Enter the shift start time.')).toBeInTheDocument()
      expect(screen.getByText('Enter the shift end time.')).toBeInTheDocument()
    })

    it('lists only the time that is still missing', async () => {
      await renderPage()

      fireEvent.change(screen.getByLabelText(/shift start/i), { target: { value: '21:30' } })

      expect(screen.queryByText('Enter the shift start time.')).not.toBeInTheDocument()
      expect(screen.getByText('Enter the shift end time.')).toBeInTheDocument()
      expect(saveButton()).toBeDisabled()
    })

    it('blocks saving when the SLA box is cleared', async () => {
      await renderPage()
      fillTimes('21:30', '06:00')
      expect(saveButton()).toBeEnabled()

      await user.clear(screen.getByLabelText(/sla target/i))

      // Mantine's NumberInput reports an empty box as '' (never 0 or null).
      expect(screen.getByLabelText(/sla target/i)).toHaveDisplayValue('')
      expect(screen.getByText('Enter a whole number of business days, 1 or more.')).toBeInTheDocument()
      expect(screen.getByText('Enter the SLA target (a whole number, 1 or more).')).toBeInTheDocument()
      expect(saveButton()).toBeDisabled()
    })

    // Regression test for the leading-zero typing bug.
    it('keeps what you type when a leading zero comes first (0 then 5)', async () => {
      await renderPage()
      fillTimes('21:30', '06:00')
      const sla = screen.getByLabelText(/sla target/i)

      await user.clear(sla)
      await user.type(sla, '05') // Mantine reports the text "05" after the second key

      // Before the fix this emptied the box and showed an error. Now it is the number 5.
      expect(sla).toHaveDisplayValue(/^0?5$/)
      expect(screen.queryByText('Enter a whole number of business days, 1 or more.')).not.toBeInTheDocument()
      expect(saveButton()).toBeEnabled()

      await user.click(saveButton())
      await screen.findByText('Settings saved (demo mode)')
      // TanStack Query also passes its own context as a second argument, so check only the first.
      expect(vi.mocked(api.saveSettings).mock.calls[0][0]).toMatchObject({ slaBusinessDays: 5 })
    })
  })

  describe('overnight shift rules', () => {
    it('accepts an overnight shift and shows the next-day badge', async () => {
      await renderPage()

      fillTimes('21:30', '06:00')

      expect(screen.getByText('+1 day · ends the next day')).toBeInTheDocument()
      expect(screen.getByText(/the following day \(UK time\)/)).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByText('Before you can save:')).not.toBeInTheDocument()
      expect(saveButton()).toBeEnabled()
    })

    it('rejects an end time equal to the start time', async () => {
      await renderPage()

      fillTimes('21:30', '21:30')

      expect(screen.getByText(/be the same as the start time/)).toBeInTheDocument()
      expect(screen.queryByText('+1 day · ends the next day')).not.toBeInTheDocument()
      expect(saveButton()).toBeDisabled()
    })

    it('rejects an end time later than the start time (a same-day shift)', async () => {
      await renderPage()

      fillTimes('21:30', '23:00')

      expect(
        screen.getByText('The shift must end on the following day, so the end time must be earlier than the start time.'),
      ).toBeInTheDocument()
      expect(screen.queryByText('+1 day · ends the next day')).not.toBeInTheDocument()
      expect(saveButton()).toBeDisabled()
    })

    it('clears the error and enables Save once the end time is fixed', async () => {
      await renderPage()
      fillTimes('21:30', '23:00')
      expect(saveButton()).toBeDisabled()

      fireEvent.change(screen.getByLabelText(/shift end/i), { target: { value: '06:00' } })

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByText('+1 day · ends the next day')).toBeInTheDocument()
      expect(saveButton()).toBeEnabled()
    })
  })

  describe('holidays', () => {
    it('adds a holiday to the list', async () => {
      await renderPage()

      await addHoliday('2026-12-25')

      const time = screen.getByText('25 Dec 2026')
      expect(time).toHaveAttribute('datetime', '2026-12-25')
      expect(screen.queryByText('No holidays added yet.')).not.toBeInTheDocument()
      expect(screen.getByLabelText('Add a holiday')).toHaveValue('') // the box is cleared
    })

    it('keeps the list in order, oldest first', async () => {
      await renderPage()

      await addHoliday('2027-01-01')
      await addHoliday('2026-12-25')

      const items = within(screen.getByRole('list', { name: 'Added holidays' })).getAllByRole('listitem')
      expect(items).toHaveLength(2)
      expect(items[0]).toHaveTextContent('25 Dec 2026')
      expect(items[1]).toHaveTextContent('1 Jan 2027')
    })

    it('blocks a duplicate date', async () => {
      await renderPage()
      await addHoliday('2026-12-25')

      await addHoliday('2026-12-25')

      expect(screen.getByText('That date is already in the list.')).toBeInTheDocument()
      const items = within(screen.getByRole('list', { name: 'Added holidays' })).getAllByRole('listitem')
      expect(items).toHaveLength(1)
    })

    it('asks for a date when the box is empty', async () => {
      await renderPage()

      await user.click(screen.getByRole('button', { name: 'Add date' }))

      expect(screen.getByText('Choose a date to add.')).toBeInTheDocument()
      expect(screen.getByText('No holidays added yet.')).toBeInTheDocument()
    })

    it('removes a holiday', async () => {
      await renderPage()
      await addHoliday('2026-12-25')

      await user.click(screen.getByRole('button', { name: 'Remove 25 Dec 2026' }))

      expect(screen.queryByText('25 Dec 2026')).not.toBeInTheDocument()
      expect(screen.getByText('No holidays added yet.')).toBeInTheDocument()
    })

    it('adds the date when Enter is pressed, without saving the form', async () => {
      await renderPage()
      fillTimes('21:30', '06:00') // the form is valid, so a stray submit WOULD save
      fireEvent.change(screen.getByLabelText('Add a holiday'), { target: { value: '2026-12-25' } })

      await user.click(screen.getByLabelText('Add a holiday'))
      await user.keyboard('{Enter}')

      expect(screen.getByText('25 Dec 2026')).toBeInTheDocument()
      expect(api.saveSettings).not.toHaveBeenCalled()
    })
  })

  describe('saving', () => {
    it('saves the settings and shows the demo-mode message', async () => {
      await renderPage()
      fillTimes('21:30', '06:00')
      await addHoliday('2026-12-25')

      await user.click(saveButton())

      expect(await screen.findByText('Settings saved (demo mode)')).toBeInTheDocument()
      expect(screen.getByText(/Nothing was sent to a server/)).toBeInTheDocument()
      expect(api.saveSettings).toHaveBeenCalledTimes(1)
      // TanStack Query also passes its own context as a second argument, so check only the first.
      expect(vi.mocked(api.saveSettings).mock.calls[0][0]).toEqual({
        slaBusinessDays: 1,
        shiftStart: '21:30',
        shiftEnd: '06:00',
        timezone: 'Europe/London',
        holidays: ['2026-12-25'],
      })
    })

    it('hides the saved message when you edit, and loads the saved values again on reopen', async () => {
      const firstVisit = await renderPage()
      fillTimes('21:30', '06:00')
      await addHoliday('2026-12-25')
      await user.click(saveButton())
      await screen.findByText('Settings saved (demo mode)')
      expect(api.fetchSettings).toHaveBeenCalledTimes(1)

      // Editing after a save hides the old message. This edit is never saved.
      fireEvent.change(screen.getByLabelText(/shift end/i), { target: { value: '05:00' } })
      expect(screen.queryByText('Settings saved (demo mode)')).not.toBeInTheDocument()

      // Leave the page and open it again. A new page makes a new request to the mock API.
      firstVisit.unmount()
      renderWithProviders(<SettingsPage />)
      expect(screen.getByText('Loading settings…')).toBeInTheDocument()
      await screen.findByLabelText(/sla target/i)

      expect(api.fetchSettings).toHaveBeenCalledTimes(2)
      expect(screen.getByLabelText(/shift start/i)).toHaveValue('21:30')
      expect(screen.getByLabelText(/shift end/i)).toHaveValue('06:00') // saved value, not the unsaved 05:00
      expect(screen.getByText('25 Dec 2026')).toBeInTheDocument()
    })
  })

  describe('errors', () => {
    it('shows an error when the settings cannot be loaded, and recovers on Try again', async () => {
      vi.mocked(api.fetchSettings).mockRejectedValueOnce(new Error('boom'))
      renderWithProviders(<SettingsPage />)

      expect(await screen.findByText(/load the settings/)).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Try again' }))

      expect(await screen.findByLabelText(/sla target/i)).toBeInTheDocument()
    })

    it('shows an error when saving fails, and Save can be used again', async () => {
      await renderPage()
      fillTimes('21:30', '06:00')
      vi.mocked(api.saveSettings).mockRejectedValueOnce(new Error('boom'))

      await user.click(saveButton())

      expect(await screen.findByText(/save the settings/)).toBeInTheDocument()
      expect(screen.queryByText('Settings saved (demo mode)')).not.toBeInTheDocument()
      expect(saveButton()).toBeEnabled()
    })
  })
})
