import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '../../../../App'
import { renderWithProviders } from '../../../../test/render'
import { ToastProvider } from '../ui'
import { SlaHoursPage } from './SlaHoursPage'

beforeEach(() => {
  // The Settings layout scrolls to the top on a page change, and jsdom does not implement scrolling.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

function renderPage() {
  return render(
    <ToastProvider>
      <SlaHoursPage />
    </ToastProvider>,
  )
}

describe('SlaHoursPage', () => {
  it('shows the title, the description and the six labels of the form', () => {
    renderPage()

    expect(screen.getByRole('heading', { level: 1, name: 'SLA & hours' })).toBeInTheDocument()
    expect(
      screen.getByText('When a request becomes overdue. Used by the Queue and Metrics.'),
    ).toBeInTheDocument()
    for (const label of ['SLA', 'Business days', 'Business hours', 'Time zone', 'Holidays']) {
      expect(screen.getByText(label, { selector: 'label, div' })).toBeInTheDocument()
    }
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })

  it('starts the SLA at 1 business day, with 1 as the lowest number', () => {
    renderPage()

    const sla = screen.getByRole('spinbutton')
    expect(sla).toHaveValue(1)
    expect(sla).toHaveAttribute('min', '1')
    expect(screen.getByText('business day(s) from when the request is raised')).toBeInTheDocument()
  })

  it('ticks Monday to Friday as business days, and leaves Saturday and Sunday off', () => {
    renderPage()

    const boxes = screen.getAllByRole('checkbox')
    expect(boxes.map((box) => box.parentElement?.textContent?.trim())).toEqual([
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
    ])
    expect(boxes.map((box) => (box as HTMLInputElement).checked)).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
      false,
    ])
  })

  it('starts the business hours at 09:00 to 18:00', () => {
    const { container } = renderPage()

    const times = container.querySelectorAll<HTMLInputElement>('input[type="time"]')
    expect(Array.from(times).map((input) => input.value)).toEqual(['09:00', '18:00'])
    expect(screen.getByText('Business hours').parentElement).toHaveTextContent('to')
  })

  it('offers three time zones, starts on America/New_York and explains what it is used for', () => {
    renderPage()

    const zone = screen.getByRole('combobox')
    expect(
      within(zone)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['America/New_York', 'Asia/Manila', 'America/Chicago'])
    expect(zone).toHaveValue('America/New_York')
    expect(screen.getByText('Dates, weeks and due times use this time zone. [A] default')).toBeInTheDocument()
  })

  it('shows the two holidays and an empty date box with an Add date button', () => {
    renderPage()

    expect(screen.getByText('25 Dec 2026 ✕')).toBeInTheDocument()
    expect(screen.getByText('01 Jan 2027 ✕')).toBeInTheDocument()
    expect(screen.getByLabelText('Add holiday')).toHaveValue('')
    expect(screen.getByRole('button', { name: '+ Add date' })).toBeInTheDocument()
  })

  it('does nothing when you click + Add date or a holiday ✕, as in the reference', async () => {
    const user = userEvent.setup()
    renderPage()
    const before = document.body.innerHTML

    await user.click(screen.getByRole('button', { name: '+ Add date' }))
    await user.click(screen.getByText('25 Dec 2026 ✕'))

    expect(document.body.innerHTML).toBe(before)
    expect(screen.getByRole('status')).toHaveTextContent('')
  })

  it('lets you change the boxes without checking them, and Save shows its message', async () => {
    const user = userEvent.setup()
    renderPage()
    const sla = screen.getByRole('spinbutton')

    await user.clear(sla)
    await user.type(sla, '3')
    await user.click(screen.getByRole('checkbox', { name: 'Sat' }))
    await user.selectOptions(screen.getByRole('combobox'), 'Asia/Manila')

    expect(sla).toHaveValue(3)
    expect(screen.getByRole('checkbox', { name: 'Sat' })).toBeChecked()
    expect(screen.getByRole('combobox')).toHaveValue('Asia/Manila')
    expect(screen.getByRole('status')).toHaveTextContent('')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(screen.getByRole('status')).toHaveTextContent('Saved. New due times use these hours.')
  })
})

describe('SLA & hours inside the Settings layout', () => {
  it('opens at /admin/settings/sla-hours with SLA & hours highlighted in the sidebar', () => {
    renderWithProviders(<App />, { route: '/admin/settings/sla-hours' })

    expect(screen.getByRole('heading', { level: 1, name: 'SLA & hours' })).toBeInTheDocument()
    const subs = within(screen.getByTestId('nav-subs'))
    expect(subs.getByRole('link', { name: 'SLA & hours' })).toHaveAttribute('aria-current', 'page')
  })

  it('looks the same in the Agent and Admin views; only the sidebar changes', async () => {
    const user = userEvent.setup()
    renderWithProviders(<App />, { route: '/admin/settings/sla-hours' })
    // The white card around the form: the Save button sits in a <div> inside it.
    const formCard = () => screen.getByRole('button', { name: 'Save' }).parentElement?.parentElement
    const formBefore = formCard()?.innerHTML
    expect(formBefore).toContain('Business days')

    await user.click(screen.getByRole('button', { name: 'Agent' }))
    expect(screen.getByRole('heading', { level: 1, name: 'SLA & hours' })).toBeInTheDocument()
    expect(formCard()?.innerHTML).toBe(formBefore)

    await user.click(screen.getByRole('button', { name: 'Admin' }))
    expect(formCard()?.innerHTML).toBe(formBefore)
  })
})
