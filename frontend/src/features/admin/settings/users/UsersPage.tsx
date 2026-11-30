import { useState } from 'react'

import type { Invite, InviteStatus } from '../data/invites'
import type { User, UserStatus } from '../data/users'
import { useDemo } from '../layout/useDemo'
import type { Role } from '../layout/navConfig'
import {
  Badge,
  Button,
  ConfirmModal,
  Field,
  Filters,
  LinkButton,
  Modal,
  ModalActions,
  ModalTitle,
  PageHead,
  PanelCaption,
  Select,
  TableCard,
  Tabs,
  TextInput,
  ui,
  useToast,
  type BadgeTone,
} from '../ui'
import styles from './UsersPage.module.css'

const ROLE_LABEL: Record<Role, string> = { agent: 'Agent', admin: 'Admin' }

const STATUS_TONE: Record<UserStatus | InviteStatus, BadgeTone> = {
  active: 'green',
  pending: 'amber',
  disabled: 'slate',
  revoked: 'slate',
  expired: 'slate',
  used: 'blue',
}

const capitalise = (word: string) => word[0].toUpperCase() + word.slice(1)

/** How many active admins there are. Disabled users and users still waiting for a role do not count. */
function countActiveAdmins(users: User[]): number {
  return users.filter((user) => user.role === 'admin' && user.status === 'active').length
}

/** A question waiting for "Change role" or "Disable" to be clicked. */
type Confirm = { kind: 'role'; email: string; to: Role } | { kind: 'disable'; email: string }

/** Settings → Users (reference screen W6a): the people who can use the app, and the invites sent to them. */
export function UsersPage() {
  const { users, setUsers, invites, setInvites, usersTab, setUsersTab } = useDemo()
  const toast = useToast()
  const [filter, setFilter] = useState('')
  // The role chosen for each pending user, before Approve is clicked.
  const [picked, setPicked] = useState<Record<string, Role | ''>>({})
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [inviteOpen, setInviteOpen] = useState(false)

  const activeAdmins = countActiveAdmins(users)
  const needle = filter.trim().toLowerCase()

  // The reference redraws the whole page after an action, so the filter box and every "Pick role" dropdown start over.
  function redraw() {
    setFilter('')
    setPicked({})
  }

  function changeUser(email: string, change: Partial<User>) {
    setUsers((current) => current.map((user) => (user.email === email ? { ...user, ...change } : user)))
  }

  function pickRole(email: string, value: string) {
    setPicked((current) => ({ ...current, [email]: value === 'agent' || value === 'admin' ? value : '' }))
  }

  function approve(user: User) {
    const role = picked[user.email]
    if (!role) return
    changeUser(user.email, { role, status: 'active' })
    toast(`${user.email} approved as ${ROLE_LABEL[role]}`)
    redraw()
  }

  function askToChangeRole(user: User, value: string) {
    if (value !== 'agent' && value !== 'admin') return
    if (user.role === 'admin' && value === 'agent' && activeAdmins <= 1) {
      toast('There must always be at least one admin')
      redraw()
      return
    }
    setConfirm({ kind: 'role', email: user.email, to: value })
  }

  function runConfirmed() {
    if (!confirm) return
    if (confirm.kind === 'role') {
      changeUser(confirm.email, { role: confirm.to })
      toast('Role changed')
    } else {
      changeUser(confirm.email, { status: 'disabled' })
      toast('User disabled')
    }
    setConfirm(null)
    redraw()
  }

  // The reference redraws the page when a role change is cancelled (so the filter clears), but not for Disable.
  function cancelConfirm() {
    if (confirm?.kind === 'role') redraw()
    setConfirm(null)
  }

  function revoke(email: string) {
    setInvites((current) =>
      current.map((invite) =>
        invite.email === email && invite.status === 'pending'
          ? { ...invite, status: 'revoked', expires: '—' }
          : invite,
      ),
    )
    toast('Invite revoked')
    redraw()
  }

  function switchTab(tab: 'users' | 'invites') {
    setUsersTab(tab)
    redraw()
  }

  // Pending users go first. The sort keeps everyone else in their original order.
  const sortedUsers = [...users].sort(
    (a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'),
  )
  const visibleUsers = sortedUsers.filter((user) =>
    `${user.email} ${user.name} ${user.role} ${user.status}`.toLowerCase().includes(needle),
  )
  const visibleInvites = invites.filter((invite) =>
    `${invite.email} ${invite.role} ${invite.status}`.toLowerCase().includes(needle),
  )

  function renderUserRow(user: User) {
    const lastAdmin = user.role === 'admin' && user.status === 'active' && activeAdmins <= 1
    let roleCell
    let action
    if (user.status === 'pending') {
      roleCell = (
        <Select
          aria-label={`Role for ${user.email}`}
          value={picked[user.email] ?? ''}
          onChange={(event) => pickRole(user.email, event.target.value)}
        >
          <option value="">Pick role</option>
          <option value="agent">Agent</option>
          <option value="admin">Admin</option>
        </Select>
      )
      action = (
        <Button small variant="primary" disabled={!picked[user.email]} onClick={() => approve(user)}>
          Approve
        </Button>
      )
    } else if (user.status === 'disabled') {
      roleCell = user.role === 'admin' ? 'Admin' : 'Agent'
      action = (
        <LinkButton
          onClick={() => {
            changeUser(user.email, { status: 'active' })
            toast('User enabled')
            redraw()
          }}
        >
          Enable
        </LinkButton>
      )
    } else {
      roleCell = (
        <Select
          aria-label={`Role for ${user.email}`}
          value={user.role}
          disabled={user.me}
          title={user.me ? 'You can’t change your own role' : undefined}
          onChange={(event) => askToChangeRole(user, event.target.value)}
        >
          <option value="agent">Agent</option>
          <option value="admin">Admin</option>
        </Select>
      )
      action =
        user.me || lastAdmin ? (
          <span className={ui.muted} title="You can’t disable yourself or the last admin">
            —
          </span>
        ) : (
          <LinkButton danger onClick={() => setConfirm({ kind: 'disable', email: user.email })}>
            Disable
          </LinkButton>
        )
    }
    return (
      <tr key={user.email}>
        <td>{user.email}</td>
        <td>{user.name}</td>
        <td>{roleCell}</td>
        <td>
          <Badge tone={STATUS_TONE[user.status]}>{capitalise(user.status)}</Badge>
        </td>
        <td>{action}</td>
      </tr>
    )
  }

  function renderInviteRow(invite: Invite) {
    return (
      <tr key={invite.email}>
        <td>{invite.email}</td>
        <td>{ROLE_LABEL[invite.role]}</td>
        <td>
          <Badge tone={STATUS_TONE[invite.status]}>{capitalise(invite.status)}</Badge>
        </td>
        <td className={`${ui.nowrap} ${ui.muted}`}>{invite.expires}</td>
        <td>
          {invite.status === 'pending' ? (
            <LinkButton danger onClick={() => revoke(invite.email)}>
              Revoke
            </LinkButton>
          ) : (
            <span className={ui.muted}>—</span>
          )}
        </td>
      </tr>
    )
  }

  return (
    <>
      <PageHead crumb="Settings" title="Users" description="Who can use the app, and their role." />
      <Filters style={{ justifyContent: 'space-between' }}>
        <Tabs
          items={[
            { id: 'users', label: `Users (${users.length})` },
            { id: 'invites', label: `Invites (${invites.length})` },
          ]}
          value={usersTab}
          onChange={switchTab}
        />
        <Filters>
          {usersTab === 'invites' && (
            <Button variant="primary" onClick={() => setInviteOpen(true)}>
              + Invite user
            </Button>
          )}
          <TextInput
            type="search"
            placeholder="Filter by email, name, role…"
            aria-label="Filter"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        </Filters>
      </Filters>
      <TableCard>
        {usersTab === 'users' ? (
          <>
            <thead>
              <tr>
                <th>Email</th>
                <th>Name</th>
                <th>Role</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>{visibleUsers.map(renderUserRow)}</tbody>
          </>
        ) : (
          <>
            <thead>
              <tr>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Expires</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>{visibleInvites.map(renderInviteRow)}</tbody>
          </>
        )}
      </TableCard>
      <PanelCaption>
        {usersTab === 'users'
          ? "New sign-ins without an invite wait here as Pending. Approve stays off until you pick a role. You can't disable yourself or the last admin."
          : "Invites last 7 days [A]. The app doesn't email them yet: tell the person to sign in with Zoho using this email."}
      </PanelCaption>

      <ConfirmModal
        open={confirm !== null}
        title={
          confirm?.kind === 'role'
            ? `Change ${confirm.email} to ${ROLE_LABEL[confirm.to]}?`
            : `Disable ${confirm?.email ?? ''}?`
        }
        text={
          confirm?.kind === 'role'
            ? 'They get the new permissions the next time a page loads.'
            : "They're signed out and can't use the app until an admin enables them again."
        }
        actionLabel={confirm?.kind === 'role' ? 'Change role' : 'Disable'}
        onConfirm={runConfirmed}
        onCancel={cancelConfirm}
      />
      {inviteOpen && (
        <InviteModal
          users={users}
          invites={invites}
          onClose={() => setInviteOpen(false)}
          onCreate={(invite) => {
            setInvites((current) => [invite, ...current])
            setInviteOpen(false)
            toast(`Invite created for ${invite.email}`)
            redraw()
          }}
        />
      )}
    </>
  )
}

type InviteModalProps = {
  users: User[]
  invites: Invite[]
  onClose: () => void
  onCreate: (invite: Invite) => void
}

/** The "Invite user" box. It is only mounted while open, so its fields start empty every time. */
function InviteModal({ users, invites, onClose, onCreate }: InviteModalProps) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('agent')
  const [error, setError] = useState('')

  function send() {
    const address = email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) {
      setError('Enter a valid email.')
      return
    }
    if (
      users.some((user) => user.email === address) ||
      invites.some((invite) => invite.email === address && invite.status === 'pending')
    ) {
      setError('This email already has a user or a pending invite.')
      return
    }
    // TODO(backend): POST /api/v1/admin/invites. The server sets the real expiry date.
    onCreate({ email: address, role, status: 'pending', expires: '03 Dec 2026' })
  }

  return (
    <Modal open onClose={onClose}>
      <ModalTitle>Invite user</ModalTitle>
      <Field label="Email">
        <TextInput
          type="email"
          placeholder="name@zlk.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field>
      <Field label="Role">
        <Select
          value={role}
          onChange={(event) => setRole(event.target.value === 'admin' ? 'admin' : 'agent')}
        >
          <option value="agent">Agent (team member)</option>
          <option value="admin">Admin (team lead)</option>
        </Select>
      </Field>
      <PanelCaption style={{ margin: 0 }}>
        They get this role the first time they sign in with Zoho using this email. The invite lasts 7 days.
      </PanelCaption>
      <div className={styles.error}>{error}</div>
      <ModalActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={send}>
          Send invite
        </Button>
      </ModalActions>
    </Modal>
  )
}
