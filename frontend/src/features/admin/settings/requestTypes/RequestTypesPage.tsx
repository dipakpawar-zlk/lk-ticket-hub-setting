import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { errorMessage, useCreateType, useMe, useRequestTypes, useSetActive, type TypeSummary } from '../api'
import { SETTINGS_SCREENS } from '../layout/navConfig'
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
function NewTypeModal({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const create = useCreateType()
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
      const created = await create.mutateAsync({ key: finalKey, name: name.trim(), description })
      toast(`${created.name} created as a draft`)
      onClose()
      void navigate(`${SETTINGS_SCREENS.typeEdit.path}/${created.id}`)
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
          Create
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
  const me = useMe()
  const setActive = useSetActive()
  const canManage = me.data?.permissions.includes('request_types.manage') ?? false
  const [creating, setCreating] = useState(false)
  const [turningOff, setTurningOff] = useState<TypeSummary | null>(null)

  async function toggle(type: TypeSummary, active: boolean) {
    try {
      await setActive.mutateAsync({ id: type.id, active })
      toast(`${type.name} turned ${active ? 'on' : 'off'}`)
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
                  disabled={!canManage || setActive.isPending}
                  onChange={
                    canManage ? (on) => (on ? void toggle(type, true) : setTurningOff(type)) : undefined
                  }
                >
                  {type.is_active ? 'On' : 'Off'}
                </Toggle>
              </td>
              <td>
                <Link
                  to={`${SETTINGS_SCREENS.typeEdit.path}/${type.id}`}
                  className={buttonClass({ small: true })}
                >
                  {canManage ? 'Edit' : 'View'}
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
          canManage && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              + New request type
            </Button>
          )
        }
      />
      {body}
      {creating && <NewTypeModal onClose={() => setCreating(false)} />}
      <ConfirmModal
        open={turningOff !== null}
        title={`Turn off ${turningOff?.name ?? ''}?`}
        text="Agents can no longer raise new requests of this type. Requests already raised stay visible and can still be resolved."
        actionLabel="Turn off"
        onConfirm={() => {
          if (turningOff) void toggle(turningOff, false)
          setTurningOff(null)
        }}
        onCancel={() => setTurningOff(null)}
      />
    </>
  )
}
