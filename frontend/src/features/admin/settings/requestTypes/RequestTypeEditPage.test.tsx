import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'

import { ToastProvider } from '../ui'
import { RequestTypeEditPage } from './RequestTypeEditPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <RequestTypeEditPage />
      </ToastProvider>
    </MemoryRouter>,
  )
}

const rowOf = (label: string) => screen.getByText(label).parentElement as HTMLElement
const optionTexts = (select: HTMLElement) =>
  within(select)
    .getAllByRole('option')
    .map((option) => option.textContent)

describe('RequestTypeEditPage', () => {
  it('shows the back link, the title, the version line and the Active switch', () => {
    renderPage()

    expect(screen.getByRole('link', { name: '← Request types' })).toHaveAttribute(
      'href',
      '/admin/settings/request-types',
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Request type: Name change' })).toBeInTheDocument()
    expect(screen.getByText("v2 published · the draft has changes that aren't live yet")).toBeInTheDocument()
    expect(screen.getByText('Active')).toBeInTheDocument()
  })

  it('fills the Name and Description boxes with the sample values, and lets you type in them', async () => {
    const user = userEvent.setup()
    renderPage()
    const name = screen.getByLabelText('Name')
    const description = screen.getByLabelText('Description')
    expect(name).toHaveValue('Name change')
    expect(description).toHaveValue('Customer legal name change')

    await user.clear(name)
    await user.type(name, 'Surname change')

    expect(name).toHaveValue('Surname change')
  })

  it('lists the three form fields with where each answer goes', () => {
    renderPage()

    expect(
      screen.getByText(
        'What the agent fills in, and where each answer goes in Zoho when a team lead clicks Apply & Complete.',
      ),
    ).toBeInTheDocument()

    const first = within(rowOf('First name'))
    expect(first.getByText('text')).toBeInTheDocument()
    expect(first.getByText('required')).toBeInTheDocument()
    expect(first.getByText('→ Update Lead field')).toBeInTheDocument()
    expect(optionTexts(first.getByRole('combobox', { name: 'Lead field' }))).toEqual([
      'First Name · First_Name',
      'Mobile · Mobile',
      'Street · Street',
    ])

    const last = within(rowOf('Last name'))
    expect(last.getByText('text')).toBeInTheDocument()
    expect(last.getByText('required')).toBeInTheDocument()
    expect(optionTexts(last.getByRole('combobox', { name: 'Lead field' }))).toEqual([
      'Last Name · Last_Name',
      'Mobile · Mobile',
      'Street · Street',
    ])

    // Proof is a file: it is attached to the Lead, so it has no Lead field dropdown.
    const proof = within(rowOf('Proof'))
    expect(proof.getByText('file')).toBeInTheDocument()
    expect(proof.getByText('optional')).toBeInTheDocument()
    expect(proof.getByText('→ Attach files to Lead')).toBeInTheDocument()
    expect(proof.queryByRole('combobox')).not.toBeInTheDocument()

    expect(screen.getAllByRole('combobox', { name: 'Lead field' })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Remove field' })).toHaveLength(3)
  })

  it('shows None under Fixed values on complete', () => {
    renderPage()

    expect(screen.getByText('Fixed values on complete')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Set a Lead field to the same value every time, for example Lead Status for Do Not Contact.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('None')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ Add fixed value' })).toBeInTheDocument()
  })

  it('does nothing when you click Remove, + Add field or + Add fixed value', async () => {
    const user = userEvent.setup()
    renderPage()
    const before = document.body.innerHTML

    await user.click(screen.getAllByRole('button', { name: 'Remove field' })[0])
    await user.click(screen.getByRole('button', { name: '+ Add field' }))
    await user.click(screen.getByRole('button', { name: '+ Add fixed value' }))

    expect(document.body.innerHTML).toBe(before)
    expect(screen.getAllByRole('button', { name: 'Remove field' })).toHaveLength(3)
    expect(screen.getByRole('status')).toHaveTextContent('')
  })

  it('shows the green check box with its four ticks', () => {
    renderPage()

    expect(screen.getByText('Checked against the live Zoho Lead fields')).toBeInTheDocument()
    for (const text of [
      'All fields exist in Zoho',
      'All can be written',
      'Types match',
      'A Zoho Task is always created on the Lead',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
  })

  it.each([
    ['Preview agent form', 'Shows the agent form as agents will see it'],
    ['Save draft', 'Not saved: saving drafts is not built yet.'],
    ['Publish v3', 'Not published: publishing is not built yet.'],
  ])('shows a message when you click %s', async (button, message) => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: button }))

    expect(screen.getByRole('status')).toHaveTextContent(message)
  })
})
