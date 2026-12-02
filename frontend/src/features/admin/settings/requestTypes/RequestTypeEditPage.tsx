import { useState } from 'react'
import { Link, useParams } from 'react-router'

import { ApiError } from '../../../../api/client'
import {
  errorMessage,
  useLeadFields,
  useMe,
  usePublishType,
  useRequestType,
  useSaveDraft,
  useSetActive,
  useSubmitProposal,
  useValidateType,
  type ActionDef,
  type Definition,
  type FieldDef,
  type InputType,
  type LeadField,
  type Problem,
  type TypeDetail,
} from '../api'
import { SETTINGS_SCREENS } from '../layout/navConfig'
import { useSettingsPath } from '../layout/useSettingsPath'
import {
  Badge,
  Button,
  Callout,
  ConfirmModal,
  Field,
  LinkButton,
  PageHead,
  Panel,
  PanelCaption,
  SectionTitle,
  Select,
  TableCard,
  TextInput,
  Toggle,
  ui,
  useToast,
} from '../ui'
import styles from './RequestTypes.module.css'

const INPUT_LABEL: Record<InputType, string> = {
  text: 'Text',
  textarea: 'Long text',
  number: 'Number',
  date: 'Date',
  select: 'Choice list',
  file: 'File',
}
const KEY_PATTERN = /^[a-z][a-z0-9_]{0,39}$/
const SENT = 'Sent for approval. Nothing changes until a Main Admin approves it.'
const EMPTY: Definition = { fields: [], actions: [] }

function isInputType(value: string): value is InputType {
  return value in INPUT_LABEL
}

/** The problems the server found, from a failed publish (400 publish_validation_failed). */
function problemsFrom(error: unknown): Problem[] | null {
  if (error instanceof ApiError && error.code === 'publish_validation_failed') {
    return (error.details.problems as Problem[] | undefined) ?? []
  }
  return null
}

/** The field-by-field messages from a 400 validation_failed, as one readable line each. */
function validationLines(error: unknown): string[] {
  if (error instanceof ApiError && error.code === 'validation_failed') {
    const fields = (error.details.fields as Array<{ field: string; message: string }> | undefined) ?? []
    return fields.map((f) => `${f.field.replace(/^body\./, '')}: ${f.message}`)
  }
  return [errorMessage(error)]
}

function checkShape(name: string, definition: Definition): string[] {
  const found: string[] = []
  if (!name.trim()) found.push('Enter a name.')
  const keys = new Set<string>()
  for (const field of definition.fields) {
    if (!field.label.trim()) found.push('Every form field needs a label.')
    if (!KEY_PATTERN.test(field.key))
      found.push(`The key "${field.key}" must start with a letter and use only a-z, 0-9 and _.`)
    if (keys.has(field.key)) found.push(`The key "${field.key}" is used twice.`)
    keys.add(field.key)
    if (field.input === 'select' && field.options.length === 0)
      found.push(`"${field.label}" needs at least one choice.`)
  }
  definition.actions.forEach((action, index) => {
    const n = index + 1
    if (action.kind !== 'set_value' && !action.from) found.push(`Action ${n}: pick a form field.`)
    if (action.kind !== 'attach_files' && !action.zoho_field) found.push(`Action ${n}: pick a Lead field.`)
  })
  return found
}

/** manage: a Main Admin changes things directly. propose: a Team Leader sends changes for approval. */
type Mode = 'manage' | 'propose' | 'view'
type EditorProps = { detail: TypeDetail; mode: Mode }

/** The editor. It starts from the draft (or the published version) and keeps your edits while you save. */
function Editor({ detail, mode }: EditorProps) {
  const toast = useToast()
  const path = useSettingsPath()
  const leadFields = useLeadFields()
  const saveDraft = useSaveDraft()
  const validate = useValidateType()
  const publish = usePublishType()
  const setActive = useSetActive()
  const propose = useSubmitProposal()

  const base = detail.draft ?? detail.current_definition ?? EMPTY
  const [name, setName] = useState(detail.name)
  const [description, setDescription] = useState(detail.description)
  const [definition, setDefinition] = useState<Definition>(base)
  const [messages, setMessages] = useState<string[]>([])
  const [problems, setProblems] = useState<Problem[] | null>(null)
  const [confirmPublish, setConfirmPublish] = useState(false)
  const [switchTo, setSwitchTo] = useState<boolean | null>(null)

  const canManage = mode === 'manage'
  const proposing = mode === 'propose'
  const readOnly = mode === 'view'
  const dirty =
    name !== detail.name ||
    description !== detail.description ||
    JSON.stringify(definition) !== JSON.stringify(base)
  const nextVersion = (detail.current_version ?? 0) + 1
  const fieldList: LeadField[] = leadFields.data ?? []
  const lead = (apiName: string) => fieldList.find((f) => f.api_name === apiName)
  const fileFields = definition.fields.filter((f) => f.input === 'file')
  const otherFields = definition.fields.filter((f) => f.input !== 'file')

  function setField(index: number, patch: Partial<FieldDef>) {
    setDefinition((current) => {
      const old = current.fields[index]
      const fields = current.fields.map((f, i) => (i === index ? { ...f, ...patch } : f))
      // Renaming a key keeps the actions that point at it.
      const actions = patch.key
        ? current.actions.map((a) =>
            a.kind !== 'set_value' && a.from === old.key ? { ...a, from: patch.key as string } : a,
          )
        : current.actions
      return { fields, actions }
    })
  }

  function addField() {
    setDefinition((current) => {
      let n = current.fields.length + 1
      while (current.fields.some((f) => f.key === `field_${n}`)) n += 1
      const field: FieldDef = {
        key: `field_${n}`,
        label: 'New field',
        input: 'text',
        required: false,
        help: '',
        options: [],
        accept: [],
        max_mb: 25,
        multiple: false,
      }
      return { ...current, fields: [...current.fields, field] }
    })
  }

  function removeField(index: number) {
    setDefinition((current) => {
      const key = current.fields[index].key
      return {
        fields: current.fields.filter((_, i) => i !== index),
        // Actions that used this field can't work without it, so they go too.
        actions: current.actions.filter((a) => a.kind === 'set_value' || a.from !== key),
      }
    })
  }

  function setAction(index: number, action: ActionDef) {
    setDefinition((current) => ({
      ...current,
      actions: current.actions.map((a, i) => (i === index ? action : a)),
    }))
  }

  function addAction(kind: ActionDef['kind']) {
    const action: ActionDef =
      kind === 'update_field'
        ? { kind, from: otherFields[0]?.key ?? '', zoho_field: '' }
        : kind === 'set_value'
          ? { kind, zoho_field: '', value: '' }
          : { kind, from: fileFields[0]?.key ?? '' }
    setDefinition((current) => ({ ...current, actions: [...current.actions, action] }))
  }

  /** Saves the draft. Returns false (and shows why) if the form or the server refuses it. */
  async function save(): Promise<boolean> {
    const found = checkShape(name, definition)
    setMessages(found)
    if (found.length > 0) return false
    try {
      await saveDraft.mutateAsync({ id: detail.id, name, description, definition, token: detail.token })
      return true
    } catch (error) {
      setMessages(validationLines(error))
      return false
    }
  }

  async function onSave() {
    if (await save()) toast('Draft saved')
  }

  async function onCheck() {
    setProblems(null)
    if (dirty && !(await save())) return
    try {
      const result = await validate.mutateAsync(detail.id)
      setProblems(result.problems)
      setMessages([])
      toast(result.ok ? 'Everything checks out against Zoho' : 'Zoho found problems. See the list.')
    } catch (error) {
      setMessages([errorMessage(error)])
    }
  }

  async function onPublish() {
    setConfirmPublish(false)
    setProblems(null)
    if (dirty && !(await save())) return
    try {
      await publish.mutateAsync(detail.id)
      setMessages([])
      toast(`v${nextVersion} published. New requests use it.`)
    } catch (error) {
      const found = problemsFrom(error)
      if (found) {
        setProblems(found)
        setMessages([])
      } else {
        setMessages([errorMessage(error)])
      }
    }
  }

  async function onActive(active: boolean) {
    try {
      if (canManage) {
        await setActive.mutateAsync({ id: detail.id, active })
        toast(`${detail.name} turned ${active ? 'on' : 'off'}`)
      } else {
        await propose.mutateAsync({
          entity_type: 'request_type',
          action: active ? 'activate' : 'deactivate',
          entity_id: detail.id,
        })
        toast(SENT)
      }
    } catch (error) {
      toast(errorMessage(error))
    }
  }

  /** A Team Leader sends the saved or the edited draft, or a request to publish it, for approval. */
  async function onPropose(action: 'save_draft' | 'publish') {
    setProblems(null)
    if (action === 'save_draft') {
      const found = checkShape(name, definition)
      setMessages(found)
      if (found.length > 0) return
    }
    try {
      await propose.mutateAsync({
        entity_type: 'request_type',
        action,
        entity_id: detail.id,
        payload: action === 'save_draft' ? { name, description, definition } : {},
      })
      setMessages([])
      toast(SENT)
    } catch (error) {
      const found = problemsFrom(error)
      if (found) setProblems(found)
      else setMessages(error instanceof ApiError ? validationLines(error) : [errorMessage(error)])
    }
  }

  const problemAt = (index: number) => problems?.filter((p) => p.action_index === index) ?? []

  return (
    <>
      <PageHead
        crumb={
          <Link to={path(SETTINGS_SCREENS.types.path)} className={ui.link}>
            ← Request types
          </Link>
        }
        title={`Request type: ${detail.name}`}
        description={
          detail.current_version === null
            ? 'Not published yet'
            : `v${detail.current_version} published${detail.has_draft ? " · the draft has changes that aren't live yet" : ''}`
        }
        actions={
          <Toggle
            on={detail.is_active}
            disabled={readOnly || setActive.isPending || propose.isPending}
            onChange={
              readOnly ? undefined : (on) => (on && canManage ? void onActive(true) : setSwitchTo(on))
            }
          >
            Active
          </Toggle>
        }
      />
      {readOnly && (
        <Callout tone="info" icon="i" title="View only">
          <div>Only a Main Admin can change request types.</div>
        </Callout>
      )}
      {proposing && (
        <Callout tone="info" icon="i" title="Changes need approval">
          <div>Your changes are sent to a Main Admin. Nothing changes until they approve.</div>
        </Callout>
      )}
      <Panel className={styles.details}>
        <Field label="Name">
          <TextInput
            type="text"
            value={name}
            disabled={readOnly}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Description">
          <TextInput
            type="text"
            value={description}
            disabled={readOnly}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
      </Panel>

      {leadFields.isError && (
        <Callout tone="warn" icon="!" title="Zoho’s Lead fields aren’t available">
          <div>{errorMessage(leadFields.error)} You can still edit, but Lead fields are typed by hand.</div>
        </Callout>
      )}

      <section>
        <SectionTitle>Form fields</SectionTitle>
        <Panel>
          <PanelCaption>
            What the agent fills in. The actions below say where each answer goes in Zoho.
          </PanelCaption>
          {definition.fields.length === 0 && <div className={ui.muted}>No form fields yet.</div>}
          {definition.fields.map((field, index) => (
            <div
              key={index}
              className={styles.fieldRow}
              style={{ gridTemplateColumns: 'repeat(6, minmax(0, 1fr)) 28px' }}
            >
              <TextInput
                aria-label={`Label of field ${index + 1}`}
                value={field.label}
                disabled={readOnly}
                onChange={(event) => setField(index, { label: event.target.value })}
              />
              <TextInput
                aria-label={`Key of field ${index + 1}`}
                value={field.key}
                disabled={readOnly}
                onChange={(event) => setField(index, { key: event.target.value })}
              />
              <Select
                aria-label={`Type of field ${index + 1}`}
                value={field.input}
                disabled={readOnly}
                onChange={(event) =>
                  isInputType(event.target.value) && setField(index, { input: event.target.value })
                }
              >
                {Object.entries(INPUT_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
              <label>
                <input
                  type="checkbox"
                  checked={field.required}
                  disabled={readOnly}
                  onChange={(event) => setField(index, { required: event.target.checked })}
                />{' '}
                Required
              </label>
              {field.input === 'select' ? (
                <TextInput
                  aria-label={`Choices of field ${index + 1}`}
                  placeholder="Choices, separated by commas"
                  value={field.options.join(', ')}
                  disabled={readOnly}
                  onChange={(event) =>
                    setField(index, {
                      options: event.target.value
                        .split(',')
                        .map((o) => o.trim())
                        .filter(Boolean),
                    })
                  }
                />
              ) : (
                <TextInput
                  aria-label={`Help text of field ${index + 1}`}
                  placeholder="Help text (optional)"
                  value={field.help}
                  disabled={readOnly}
                  onChange={(event) => setField(index, { help: event.target.value })}
                />
              )}
              <span />
              {!readOnly && (
                <LinkButton
                  danger
                  aria-label={`Remove field ${index + 1}`}
                  onClick={() => removeField(index)}
                >
                  ✕
                </LinkButton>
              )}
            </div>
          ))}
          {!readOnly && (
            <div className={styles.addRow}>
              <Button small onClick={addField}>
                + Add field
              </Button>
            </div>
          )}
        </Panel>
      </section>

      <section>
        <SectionTitle>What happens in Zoho when a team lead clicks Apply &amp; Complete</SectionTitle>
        <Panel>
          <PanelCaption>
            Write an answer to a Lead field, set a Lead field to a fixed value, or attach the uploaded files
            to the Lead.
          </PanelCaption>
          {definition.actions.length === 0 && <div className={ui.muted}>No actions yet.</div>}
          {definition.actions.map((action, index) => {
            const chosen = action.kind === 'attach_files' ? undefined : lead(action.zoho_field)
            return (
              <div
                key={index}
                className={styles.fieldRow}
                style={{ gridTemplateColumns: 'minmax(0, 1fr) repeat(2, minmax(0, 1.2fr)) 28px' }}
              >
                <span>
                  <b>
                    {action.kind === 'update_field'
                      ? 'Update Lead field'
                      : action.kind === 'set_value'
                        ? 'Set fixed value'
                        : 'Attach files'}
                  </b>
                </span>
                {action.kind !== 'set_value' ? (
                  <Select
                    aria-label={`Form field of action ${index + 1}`}
                    value={action.from}
                    disabled={readOnly}
                    onChange={(event) => setAction(index, { ...action, from: event.target.value })}
                  >
                    <option value="">Pick a form field</option>
                    {(action.kind === 'attach_files' ? fileFields : otherFields).map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span />
                )}
                {action.kind === 'attach_files' ? (
                  <span className={ui.muted}>→ the Lead’s attachments</span>
                ) : (
                  <span>
                    {leadFields.isError || leadFields.isPending ? (
                      <TextInput
                        aria-label={`Lead field of action ${index + 1}`}
                        placeholder="Lead field API name"
                        value={action.zoho_field}
                        disabled={readOnly}
                        onChange={(event) => setAction(index, { ...action, zoho_field: event.target.value })}
                      />
                    ) : (
                      <Select
                        aria-label={`Lead field of action ${index + 1}`}
                        value={action.zoho_field}
                        disabled={readOnly}
                        onChange={(event) => setAction(index, { ...action, zoho_field: event.target.value })}
                      >
                        <option value="">Pick a Lead field</option>
                        {fieldList.map((f) => (
                          <option key={f.api_name} value={f.api_name} disabled={f.read_only}>
                            {f.label} · {f.api_name}
                            {f.read_only ? ' (read-only)' : ''}
                          </option>
                        ))}
                      </Select>
                    )}{' '}
                    {action.kind === 'set_value' &&
                      (chosen && chosen.picklist.length > 0 ? (
                        <Select
                          aria-label={`Value of action ${index + 1}`}
                          value={action.value}
                          disabled={readOnly}
                          onChange={(event) => setAction(index, { ...action, value: event.target.value })}
                        >
                          <option value="">Pick a value</option>
                          {chosen.picklist.map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </Select>
                      ) : (
                        <TextInput
                          aria-label={`Value of action ${index + 1}`}
                          placeholder="Value"
                          value={action.value}
                          disabled={readOnly}
                          onChange={(event) => setAction(index, { ...action, value: event.target.value })}
                        />
                      ))}
                  </span>
                )}
                {!readOnly && (
                  <LinkButton
                    danger
                    aria-label={`Remove action ${index + 1}`}
                    onClick={() =>
                      setDefinition((c) => ({ ...c, actions: c.actions.filter((_, i) => i !== index) }))
                    }
                  >
                    ✕
                  </LinkButton>
                )}
                {problemAt(index).map((p) => (
                  <div
                    key={p.code + (p.zoho_field ?? '')}
                    role="alert"
                    style={{ gridColumn: '1 / -1', color: 'var(--coral-ink)' }}
                  >
                    {p.message}
                  </div>
                ))}
              </div>
            )
          })}
          {!readOnly && (
            <div className={styles.addRow}>
              <Button small onClick={() => addAction('update_field')}>
                + Update a Lead field
              </Button>{' '}
              <Button small onClick={() => addAction('set_value')}>
                + Set a fixed value
              </Button>{' '}
              <Button small onClick={() => addAction('attach_files')}>
                + Attach files
              </Button>
            </div>
          )}
        </Panel>
      </section>

      {problems && problems.length === 0 && (
        <Callout tone="ok" icon="✓" title="Checked against the live Zoho Lead fields">
          <div className={styles.checks}>
            <span>All fields exist in Zoho</span>
            <span>All can be written</span>
            <span>Types and values match</span>
          </div>
        </Callout>
      )}
      {problems && problems.length > 0 && (
        <Callout tone="warn" icon="!" title="Fix these before publishing">
          <ul>
            {problems.map((p, i) => (
              <li key={i}>{p.message}</li>
            ))}
          </ul>
        </Callout>
      )}
      {messages.length > 0 && (
        <div role="alert" style={{ color: 'var(--coral-ink)', fontWeight: 700, fontSize: 13 }}>
          {messages.map((m) => (
            <div key={m}>{m}</div>
          ))}
        </div>
      )}

      {proposing && (
        <div className={styles.actions}>
          <Button disabled={!dirty || propose.isPending} onClick={() => void onPropose('save_draft')}>
            Submit draft for approval
          </Button>
          <Button
            variant="primary"
            disabled={dirty || !detail.has_draft || propose.isPending}
            title={dirty ? 'Submit your draft changes first' : undefined}
            onClick={() => void onPropose('publish')}
          >
            Propose publishing v{nextVersion}
          </Button>
        </div>
      )}
      {canManage && (
        <div className={styles.actions}>
          <Button disabled={validate.isPending || saveDraft.isPending} onClick={() => void onCheck()}>
            Check against Zoho
          </Button>
          <Button disabled={!dirty || saveDraft.isPending} onClick={() => void onSave()}>
            Save draft
          </Button>
          <Button
            variant="primary"
            disabled={(!dirty && !detail.has_draft) || publish.isPending}
            onClick={() => setConfirmPublish(true)}
          >
            Publish v{nextVersion}
          </Button>
        </div>
      )}

      <section>
        <SectionTitle>Version history</SectionTitle>
        <TableCard>
          <thead>
            <tr>
              <th>Version</th>
              <th>Published</th>
              <th className={ui.num}>Form fields</th>
              <th className={ui.num}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {detail.versions.map((v) => (
              <tr key={v.version}>
                <td>
                  v{v.version} {v.version === detail.current_version && <Badge tone="green">Live</Badge>}
                </td>
                <td className={ui.muted}>{new Date(v.published_at).toLocaleString('en-GB')}</td>
                <td className={ui.num}>{v.field_count}</td>
                <td className={ui.num}>{v.action_count}</td>
              </tr>
            ))}
            {detail.versions.length === 0 && (
              <tr>
                <td colSpan={4} className={ui.muted}>
                  Nothing has been published yet.
                </td>
              </tr>
            )}
          </tbody>
        </TableCard>
      </section>

      <ConfirmModal
        open={confirmPublish}
        title={`Publish v${nextVersion}?`}
        text="It is checked against Zoho first. New requests use it. Requests already raised keep the version they were raised with."
        actionLabel={`Publish v${nextVersion}`}
        onConfirm={() => void onPublish()}
        onCancel={() => setConfirmPublish(false)}
      />
      <ConfirmModal
        open={switchTo !== null}
        title={`${canManage ? 'Turn' : 'Ask to turn'} ${switchTo ? 'on' : 'off'} ${detail.name}?`}
        text={
          canManage
            ? 'Agents can no longer raise new requests of this type. Requests already raised stay visible.'
            : 'A Main Admin will review it. Nothing changes until it is approved.'
        }
        actionLabel={canManage ? 'Turn off' : 'Send for approval'}
        onConfirm={() => {
          const target = switchTo
          setSwitchTo(null)
          if (target !== null) void onActive(target)
        }}
        onCancel={() => setSwitchTo(null)}
      />
    </>
  )
}

/**
 * Settings → Request types → one type (reference screen W7, edit). Everything is saved through the
 * backend: drafts, the Zoho check, publishing a new version, and turning the type on or off.
 */
export function RequestTypeEditPage() {
  const { typeId = '' } = useParams()
  const path = useSettingsPath()
  const detail = useRequestType(typeId)
  const me = useMe()
  const permissions = me.data?.permissions ?? []
  const mode: Mode = permissions.includes('request_types.manage')
    ? 'manage'
    : permissions.includes('settings.propose')
      ? 'propose'
      : 'view'

  if (detail.isPending) return <p role="status">Loading…</p>
  if (detail.isError) {
    return (
      <>
        <Callout tone="warn" icon="!" title="Can’t load this request type">
          <div>{errorMessage(detail.error)}</div>
        </Callout>
        <div>
          <Link to={path(SETTINGS_SCREENS.types.path)} className={ui.link}>
            ← Request types
          </Link>
        </div>
      </>
    )
  }
  return <Editor key={detail.data.id} detail={detail.data} mode={mode} />
}
