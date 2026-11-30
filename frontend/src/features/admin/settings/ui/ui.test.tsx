import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  Badge,
  Button,
  Callout,
  Chip,
  ConfirmModal,
  Field,
  Modal,
  PageHead,
  Select,
  TableCard,
  Tabs,
  TextInput,
  ToastProvider,
  Toggle,
  useToast,
} from './index'

afterEach(() => {
  vi.useRealTimers()
})

function TabsDemo() {
  const [tab, setTab] = useState<'users' | 'invites'>('users')
  return (
    <>
      <Tabs
        items={[
          { id: 'users', label: 'Users (6)' },
          { id: 'invites', label: 'Invites (4)' },
        ]}
        value={tab}
        onChange={setTab}
      />
      <p>Showing {tab}</p>
    </>
  )
}

function ModalDemo() {
  const [text, setText] = useState('')
  return (
    <Modal open onClose={() => setText('closed')}>
      <label>
        First
        <TextInput />
      </label>
      <label>
        Second
        <TextInput value={text} onChange={(event) => setText(event.target.value)} />
      </label>
    </Modal>
  )
}

function ToastDemo() {
  const toast = useToast()
  return (
    <button type="button" onClick={() => toast('Saved.')}>
      Save
    </button>
  )
}

describe('Tabs', () => {
  it('marks the chosen tab and changes it on click', async () => {
    const user = userEvent.setup()
    render(<TabsDemo />)

    expect(screen.getByRole('tablist')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Users (6)' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Invites (4)' })).toHaveAttribute('aria-selected', 'false')

    await user.click(screen.getByRole('tab', { name: 'Invites (4)' }))

    expect(screen.getByRole('tab', { name: 'Invites (4)' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Users (6)' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByText('Showing invites')).toBeInTheDocument()
  })
})

describe('Modal', () => {
  it('renders nothing while closed', () => {
    render(
      <Modal open={false} onClose={vi.fn()}>
        <p>Hello</p>
      </Modal>,
    )

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows a dialog and focuses its first field', () => {
    render(
      <Modal open onClose={vi.fn()}>
        <label>
          Email
          <TextInput />
        </label>
        <button type="button">OK</button>
      </Modal>,
    )

    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByLabelText('Email')).toHaveFocus()
  })

  it('closes on a backdrop click and on Escape, but not on a click inside', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <Modal open onClose={onClose}>
        <p>Inside</p>
      </Modal>,
    )

    await user.click(screen.getByText('Inside'))
    expect(onClose).not.toHaveBeenCalled()

    await user.click(screen.getByRole('dialog').parentElement as HTMLElement)
    expect(onClose).toHaveBeenCalledTimes(1)

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('keeps the focus where you are typing when the page re-renders, and uses the latest onClose', async () => {
    const user = userEvent.setup()
    render(<ModalDemo />)
    const second = screen.getByLabelText('Second')

    await user.click(second)
    await user.type(second, 'ab')
    expect(second).toHaveFocus()
    expect(second).toHaveValue('ab')

    await user.keyboard('{Escape}')
    expect(second).toHaveValue('closed')
  })
})

describe('ConfirmModal', () => {
  it('confirms on the action button; Cancel, the backdrop and Escape all cancel', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(
      <ConfirmModal
        open
        title="Disable sam.t@zlk.com?"
        text="They're signed out."
        actionLabel="Disable"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    )

    expect(screen.getByRole('heading', { name: 'Disable sam.t@zlk.com?' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Disable' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onCancel).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('dialog').parentElement as HTMLElement)
    expect(onCancel).toHaveBeenCalledTimes(2)

    await user.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(3)
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})

describe('Toast', () => {
  it('shows a message for exactly 2.2 seconds', () => {
    vi.useFakeTimers()
    render(
      <ToastProvider>
        <ToastDemo />
      </ToastProvider>,
    )
    const status = screen.getByRole('status')
    expect(status).toHaveAttribute('data-visible', 'false')

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(status).toHaveTextContent('Saved.')
    expect(status).toHaveAttribute('data-visible', 'true')

    act(() => {
      vi.advanceTimersByTime(2199)
    })
    expect(status).toHaveAttribute('data-visible', 'true')

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(status).toHaveAttribute('data-visible', 'false')
  })

  it('restarts the timer when a new message arrives', () => {
    vi.useFakeTimers()
    render(
      <ToastProvider>
        <ToastDemo />
      </ToastProvider>,
    )
    const status = screen.getByRole('status')

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(status).toHaveAttribute('data-visible', 'true')

    act(() => {
      vi.advanceTimersByTime(700)
    })
    expect(status).toHaveAttribute('data-visible', 'false')
  })
})

describe('Button', () => {
  it('is a plain button by default and ignores clicks when disabled', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    render(
      <>
        <Button onClick={onClick}>Go</Button>
        <Button disabled onClick={onClick}>
          Stop
        </Button>
      </>,
    )

    expect(screen.getByRole('button', { name: 'Go' })).toHaveAttribute('type', 'button')

    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(onClick).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})

describe('static pieces from 2a', () => {
  it('PageHead shows the crumb, title, description and actions', () => {
    render(
      <PageHead
        crumb="Settings"
        title="Users"
        description="Who can use the app, and their role."
        actions={<button type="button">Act</button>}
      />,
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
    expect(screen.getByText('Settings')).toBeInTheDocument()
    expect(screen.getByText('Who can use the app, and their role.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Act' })).toBeInTheDocument()
  })

  it('Field connects its label to the control and shows the help text', () => {
    render(
      <Field label="Time zone" help="Dates use this zone.">
        <Select>
          <option>America/New_York</option>
        </Select>
      </Field>,
    )

    expect(screen.getByLabelText(/Time zone/)).toHaveDisplayValue('America/New_York')
    expect(screen.getByText('Dates use this zone.')).toBeInTheDocument()
  })

  it('TableCard, Badge, Chip, Callout and Toggle render their content', () => {
    render(
      <>
        <TableCard>
          <thead>
            <tr>
              <th>Email</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>sam.t@zlk.com</td>
            </tr>
          </tbody>
        </TableCard>
        <Badge tone="green">Active</Badge>
        <Chip>25 Dec 2026 ✕</Chip>
        <Callout tone="ok" icon="✓" title="Checked">
          All fields exist
        </Callout>
        <Toggle on={false}>Off</Toggle>
      </>,
    )

    expect(screen.getByRole('columnheader', { name: 'Email' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'sam.t@zlk.com' })).toBeInTheDocument()
    expect(screen.getByText('Active')).toBeInTheDocument()
    expect(screen.getByText('25 Dec 2026 ✕')).toBeInTheDocument()
    expect(screen.getByText('Checked')).toBeInTheDocument()
    expect(screen.getByText(/All fields exist/)).toBeInTheDocument()
    expect(screen.getByText('Off')).toBeInTheDocument()
  })
})
