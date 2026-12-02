import { useDebouncedValue } from '@mantine/hooks'
import { useState } from 'react'

import {
  errorMessage,
  ROLE_LABEL,
  useCreateInvite,
  useInvites,
  useRevokeInvite,
  useUpdateUser,
  useUsers,
  type AdminUser,
  type Invite,
  type InviteStatus,
  type Role,
  type UserStatus,
} from '../api'
import { useSettingsState } from '../layout/useSettingsState'
import {
  Badge,
  Button,
  Callout,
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

const STATUS_LABEL: Record<UserStatus | InviteStatus, string> = {
  active: 'Active',
  pending: 'Pending',
  deactivated: 'Disabled',
  revoked: 'Revoked',
  expired: 'Expired',
  used: 'Used',
}

const STATUS_TONE: Record<UserStatus | InviteStatus, BadgeTone> = {
  active: 'green',
  pending: 'amber',
  deactivated: 'slate',
  revoked: 'slate',
  expired: 'slate',
  used: 'blue',
}

const ROLES: Role[] = ['admin', 'team_lead', 'agent']

function isRole(value: string): value is Role {
  return (ROLES as string[]).includes(value)
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** A question waiting for "Change role" or "Disable" to be clicked. */
type Confirm = { kind: 'role'; user: AdminUser; to: Role } | { kind: 'disable'; user: AdminUser }

function RoleOptions() {
  return ROLES.map((role) => (
    <option key={role} value={role}>
      {ROLE_LABEL[role]}
    </option>
  ))
}

/**
 * Settings → Users (reference screen W6a): the people who can use the app, and the invites sent to
 * them. The data and every rule come from the backend. This page only shows it and sends changes.
 */
export function UsersPage() {
  const { usersTab, setUsersTab } = useSettingsState()
  const toast = useToast()
  const [filter, setFilter] = useState('')
  const [debounced] = useDebouncedValue(filter.trim(), 250)
  // The role chosen for each pending user, before Approve is clicked.
  const [picked, setPicked] = useState<Record<string, Role | ''>>({})
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [inviteOpen, setInviteOpen] = useState(false)

  const users = useUsers(debounced)
  const invites = useInvites(debounced)
  const updateUser = useUpdateUser()
  const revokeInvite = useRevokeInvite()

  const query = usersTab === 'users' ? users : invites

  // mutateAsync, not mutate with callbacks: mutate's own callbacks only fire for the latest call,
  // so a second quick click would swallow the first change's message.
  async function change(
    user: AdminUser,
    change: { role?: Role; status?: 'active' | 'deactivated' },
    done: string,
  ) {
    try {
      await updateUser.mutateAsync({ id: user.id, change })
      toast(done)
    } catch (error) {
      toast(errorMessage(error))
    }
  }

  async function revoke(invite: Invite) {
    try {
      await revokeInvite.mutateAsync(invite.id)
      toast('Invite revoked')
    } catch (error) {
      toast(errorMessage(error))
    }
  }

  function pickRole(id: string, value: string) {
    setPicked((current) => ({ ...current, [id]: isRole(value) ? value : '' }))
  }

  function approve(user: AdminUser) {
    const role = picked[user.id] || user.suggested_role
    if (!role) return
    change(user, { role, status: 'active' }, `${user.email} approved as ${ROLE_LABEL[role]}`)
  }

  function runConfirmed() {
    if (!confirm) return
    if (confirm.kind === 'role') change(confirm.user, { role: confirm.to }, 'Role changed')
    else change(confirm.user, { status: 'deactivated' }, 'User disabled')
    setConfirm(null)
  }

  function renderUserRow(user: AdminUser) {
    let roleCell
    let action
    if (user.status === 'pending') {
      const chosen = picked[user.id] || user.suggested_role || ''
      roleCell = (
        <Select
          aria-label={`Role for ${user.email}`}
          value={chosen}
          onChange={(event) => pickRole(user.id, event.target.value)}
        >
          <option value="">Pick role</option>
          <RoleOptions />
        </Select>
      )
      action = (
        <Button
          small
          variant="primary"
          disabled={!chosen || updateUser.isPending}
          onClick={() => approve(user)}
        >
          Approve
        </Button>
      )
    } else if (user.status === 'deactivated') {
      roleCell = user.role ? ROLE_LABEL[user.role] : '—'
      action = (
        <LinkButton onClick={() => change(user, { status: 'active' }, 'User enabled')}>Enable</LinkButton>
      )
    } else {
      roleCell = (
        <Select
          aria-label={`Role for ${user.email}`}
          value={user.role ?? ''}
          disabled={user.is_me}
          title={user.is_me ? 'You can’t change your own role' : undefined}
          onChange={(event) => {
            if (isRole(event.target.value)) setConfirm({ kind: 'role', user, to: event.target.value })
          }}
        >
          <RoleOptions />
        </Select>
      )
      action = user.is_me ? (
        <span className={ui.muted} title="You can’t disable yourself">
          —
        </span>
      ) : (
        <LinkButton danger onClick={() => setConfirm({ kind: 'disable', user })}>
          Disable
        </LinkButton>
      )
    }
    return (
      <tr key={user.id}>
        <td>{user.email}</td>
        <td>{user.is_me ? `${user.name} (you)` : user.name}</td>
        <td>{roleCell}</td>
        <td>
          <Badge tone={STATUS_TONE[user.status]}>{STATUS_LABEL[user.status]}</Badge>
        </td>
        <td>{action}</td>
      </tr>
    )
  }

  function renderInviteRow(invite: Invite) {
    return (
      <tr key={invite.id}>
        <td>{invite.email}</td>
        <td>{ROLE_LABEL[invite.role]}</td>
        <td>
          <Badge tone={STATUS_TONE[invite.status]}>{STATUS_LABEL[invite.status]}</Badge>
        </td>
        <td className={`${ui.nowrap} ${ui.muted}`}>
          {invite.status === 'pending' ? formatDate(invite.expires_at) : '—'}
        </td>
        <td>
          {invite.status === 'pending' ? (
            <LinkButton danger disabled={revokeInvite.isPending} onClick={() => void revoke(invite)}>
              Revoke
            </LinkButton>
          ) : (
            <span className={ui.muted}>—</span>
          )}
        </td>
      </tr>
    )
  }

  const usersList = users.data?.items ?? []
  const invitesList = invites.data?.items ?? []
  const rows = usersTab === 'users' ? usersList : invitesList

  let body
  if (query.isPending) {
    body = <p role="status">Loading…</p>
  } else if (query.isError) {
    body = (
      <>
        <Callout tone="warn" icon="!" title="Can’t load this list">
          <div>{errorMessage(query.error)}</div>
        </Callout>
        <div>
          <Button onClick={() => void query.refetch()}>Try again</Button>
        </div>
      </>
    )
  } else {
    body = (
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
            <tbody>
              {usersList.map(renderUserRow)}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className={ui.muted}>
                    {debounced ? 'No users match this filter.' : 'There are no users yet.'}
                  </td>
                </tr>
              )}
            </tbody>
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
            <tbody>
              {invitesList.map(renderInviteRow)}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className={ui.muted}>
                    {debounced ? 'No invites match this filter.' : 'No invites have been sent.'}
                  </td>
                </tr>
              )}
            </tbody>
          </>
        )}
      </TableCard>
    )
  }

  return (
    <>
      <PageHead crumb="Settings" title="Users" description="Who can use the app, and their role." />
      <Filters style={{ justifyContent: 'space-between' }}>
        <Tabs
          items={[
            { id: 'users', label: `Users (${users.data?.total ?? '…'})` },
            { id: 'invites', label: `Invites (${invites.data?.total ?? '…'})` },
          ]}
          value={usersTab}
          onChange={setUsersTab}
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
      {body}
      <PanelCaption>
        {usersTab === 'users'
          ? 'New sign-ins without an invite wait here as Pending. Pick a role, then approve. You can’t disable yourself or the last active admin.'
          : 'Invites last 7 days [A]. The app doesn’t email them yet: tell the person to sign in with Zoho using this email.'}
      </PanelCaption>

      <ConfirmModal
        open={confirm !== null}
        title={
          confirm?.kind === 'role'
            ? `Change ${confirm.user.email} to ${ROLE_LABEL[confirm.to]}?`
            : `Disable ${confirm?.user.email ?? ''}?`
        }
        text={
          confirm?.kind === 'role'
            ? 'They get the new permissions on their next request.'
            : 'They can’t use the app until an admin enables them again.'
        }
        actionLabel={confirm?.kind === 'role' ? 'Change role' : 'Disable'}
        onConfirm={runConfirmed}
        onCancel={() => setConfirm(null)}
      />
      {inviteOpen && <InviteModal onClose={() => setInviteOpen(false)} />}
    </>
  )
}

/** The "Invite user" box. It is only mounted while open, so its fields start empty every time. */
function InviteModal({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const createInvite = useCreateInvite()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('agent')
  const [error, setError] = useState('')

  function send() {
    const address = email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) {
      setError('Enter a valid email.')
      return
    }
    setError('')
    // The server checks again (format, duplicates, who may invite) and sets the real expiry date.
    createInvite.mutate(
      { email: address, role },
      {
        onSuccess: () => {
          toast(`Invite created for ${address}`)
          onClose()
        },
        onError: (apiError) => setError(errorMessage(apiError)),
      },
    )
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
        <Select value={role} onChange={(event) => isRole(event.target.value) && setRole(event.target.value)}>
          <option value="agent">Agent (team member)</option>
          <option value="team_lead">Team Leader</option>
          <option value="admin">Main Admin</option>
        </Select>
      </Field>
      <PanelCaption style={{ margin: 0 }}>
        They get this role the first time they sign in with Zoho using this email. The invite lasts 7 days.
      </PanelCaption>
      <div className={styles.error} role="alert">
        {error}
      </div>
      <ModalActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={createInvite.isPending} onClick={send}>
          Send invite
        </Button>
      </ModalActions>
    </Modal>
  )
}
