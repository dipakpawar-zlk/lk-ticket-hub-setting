import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

import {
  errorMessage,
  useCreateType,
  useMe,
  useRequestTypes,
  useSetActive,
  useSubmitProposal,
  type TypeSummary,
} from '../api'
import { SETTINGS_SCREENS } from '../layout/navConfig'
import { useSettingsPath } from '../layout/useSettingsPath'
import {
  Badge,
  Button,
  buttonClass,
  Callout,
  ConfirmModal,
  Field,
  Modal,
  ModalActions,
  ModalTitle,
  PageHead,
  TableCard,
  TextInput,
  Toggle,
  ui,
  useToast,
} from '../ui'
import styles from './RequestTypes.module.css'

const KEY_PATTERN = /^[a-z][a-z0-9_]{0,39}$/

/** Turns "Name change" into "name_change", as a starting point for the key. */
function suggestKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^[^a-z]+/, '')
    .slice(0, 40)
}

/** The "New request type" box. It only exists while open, so its fields start empty every time. */
function NewTypeModal({ onClose, proposing }: { onClose: () => void; proposing: boolean }) {
  const toast = useToast()
  const navigate = useNavigate()
  const path = useSettingsPath()
  const create = useCreateType()
  const propose = useSubmitProposal()
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [keyEdited, setKeyEdited] = useState(false)
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')

  async function submit() {
    const finalKey = key || suggestKey(name)
    if (!name.trim()) return setError('Enter a name.')
    if (!KEY_PATTERN.test(finalKey))
      return setError('The key must start with a letter and use only a-z, 0-9 and _ (at most 40).')
    setError('')
    try {
      const payload = { key: finalKey, name: name.trim(), description }
      if (proposing) {
        await propose.mutateAsync({ entity_type: 'request_type', action: 'create', payload })
        toast('Sent for approval. The type is created when a Main Admin approves it.')
        onClose()
        return
      }
      const created = await create.mutateAsync(payload)
      toast(`${created.name} created as a draft`)
      onClose()
      void navigate(path(`${SETTINGS_SCREENS.typeEdit.path}/${created.id}`))
    } catch (apiError) {
      setError(errorMessage(apiError))
    }
  }

  return (
    <Modal open onClose={onClose}>
      <ModalTitle>New request type</ModalTitle>
      <Field label="Name">
        <TextInput
          type="text"
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            if (!keyEdited) setKey(suggestKey(event.target.value))
          }}
        />
      </Field>
      <Field label="Key" help="A short code that never changes, for example name_change.">
        <TextInput
          type="text"
          aria-label="Key"
          value={key}
          onChange={(event) => {
            setKey(event.target.value)
            setKeyEdited(true)
          }}
        />
      </Field>
      <Field label="Description">
        <TextInput type="text" value={description} onChange={(event) => setDescription(event.target.value)} />
      </Field>
      <div role="alert" style={{ color: 'var(--coral-ink)', fontWeight: 700, fontSize: 13 }}>
        {error}
      </div>
      <ModalActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={create.isPending} onClick={() => void submit()}>
          {proposing ? 'Send for approval' : 'Create'}
        </Button>
      </ModalActions>
    </Modal>
  )
}

/**
 * Settings → Request types (reference screen W7). The list, the On/Off switch and "New request type"
 * all go through the backend. Only users with `request_types.manage` (the Main Admin) can change anything.
 */
export function RequestTypesPage() {
  const toast = useToast()
  const types = useRequestTypes()
  const path = useSettingsPath()
  const me = useMe()
  const setActive = useSetActive()
  const propose = useSubmitProposal()
  const permissions = me.data?.permissions ?? []
  const canManage = permissions.includes('request_types.manage')
  const canPropose = permissions.includes('settings.propose')
  const canChange = canManage || canPropose
  const [creating, setCreating] = useState(false)
  const [switching, setSwitching] = useState<{ type: TypeSummary; active: boolean } | null>(null)

  async function toggle(type: TypeSummary, active: boolean) {
    try {
      if (canManage) {
        await setActive.mutateAsync({ id: type.id, active })
        toast(`${type.name} turned ${active ? 'on' : 'off'}`)
      } else {
        await propose.mutateAsync({
          entity_type: 'request_type',
          action: active ? 'activate' : 'deactivate',
          entity_id: type.id,
        })
        toast('Sent for approval. Nothing changes until a Main Admin approves it.')
      }
    } catch (error) {
      toast(errorMessage(error))
    }
  }

  let body
  if (types.isPending) {
    body = <p role="status">Loading…</p>
  } else if (types.isError) {
    body = (
      <>
        <Callout tone="warn" icon="!" title="Can’t load the request types">
          <div>{errorMessage(types.error)}</div>
        </Callout>
        <div>
          <Button onClick={() => void types.refetch()}>Try again</Button>
        </div>
      </>
    )
  } else {
    body = (
      <TableCard>
        <thead>
          <tr>
            <th>Name</th>
            <th>What it does in Zoho</th>
            <th className={ui.num}>Form fields</th>
            <th>Version</th>
            <th>Active</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {types.data.map((type) => (
            <tr key={type.id}>
              <td>
                <b>{type.name}</b>
                <div className={`${ui.muted} ${styles.desc}`}>{type.description}</div>
              </td>
              <td>{type.actions_summary}</td>
              <td className={ui.num}>{type.field_count}</td>
              <td className={ui.nowrap}>
                {type.current_version === null ? 'Not published' : `v${type.current_version} published`}
                {type.has_draft && (
                  <>
                    {' · '}
                    <Badge tone="amber">Draft has changes</Badge>
                  </>
                )}
              </td>
              <td>
                <Toggle
                  on={type.is_active}
                  disabled={!canChange || setActive.isPending || propose.isPending}
                  onChange={
                    canChange
                      ? (on) =>
                          on && canManage ? void toggle(type, true) : setSwitching({ type, active: on })
                      : undefined
                  }
                >
                  {type.is_active ? 'On' : 'Off'}
                </Toggle>
              </td>
              <td>
                <Link
                  to={path(`${SETTINGS_SCREENS.typeEdit.path}/${type.id}`)}
                  className={buttonClass({ small: true })}
                >
                  {canChange ? 'Edit' : 'View'}
                </Link>
              </td>
            </tr>
          ))}
          {types.data.length === 0 && (
            <tr>
              <td colSpan={6} className={ui.muted}>
                There are no request types yet.
              </td>
            </tr>
          )}
        </tbody>
      </TableCard>
    )
  }

  return (
    <>
      <PageHead
        title="Request types"
        description="What agents can raise, and what each type changes in Zoho. No code changes needed."
        actions={
          canChange && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              + New request type
            </Button>
          )
        }
      />
      {body}
      {creating && <NewTypeModal proposing={!canManage} onClose={() => setCreating(false)} />}
      <ConfirmModal
        open={switching !== null}
        title={`${canManage ? 'Turn' : 'Ask to turn'} ${switching?.active ? 'on' : 'off'} ${switching?.type.name ?? ''}?`}
        text={
          canManage
            ? 'Agents can no longer raise new requests of this type. Requests already raised stay visible and can still be resolved.'
            : 'A Main Admin will review it. Nothing changes until it is approved.'
        }
        actionLabel={canManage ? 'Turn off' : 'Send for approval'}
        onConfirm={() => {
          if (switching) void toggle(switching.type, switching.active)
          setSwitching(null)
        }}
        onCancel={() => setSwitching(null)}
      />
    </>
  )
}
