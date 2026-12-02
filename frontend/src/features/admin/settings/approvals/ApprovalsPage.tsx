import { useState } from 'react'
import { Link } from 'react-router'

import {
  errorMessage,
  useDecideProposal,
  useMe,
  useProposal,
  useProposals,
  type Proposal,
  type ProposalDetail,
  type ProposalStatus,
} from '../api'
import { SETTINGS_SCREENS } from '../layout/navConfig'
import { useSettingsPath } from '../layout/useSettingsPath'
import {
  Badge,
  Button,
  Callout,
  Field,
  Modal,
  ModalActions,
  ModalTitle,
  PageHead,
  Select,
  TableCard,
  Textarea,
  ui,
  useToast,
  type BadgeTone,
} from '../ui'

const STATUS_TONE: Record<ProposalStatus, BadgeTone> = {
  pending: 'amber',
  approved: 'green',
  rejected: 'slate',
  withdrawn: 'slate',
}
const STATUS_LABEL: Record<ProposalStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
}
const FILTERS: Array<ProposalStatus | 'all'> = ['pending', 'approved', 'rejected', 'withdrawn', 'all']

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

type Rec = Record<string, unknown>

/** One readable line per setting, for the current and the proposed values side by side. */
function settingLines(values: Rec | null): Array<[string, string]> {
  if (!values) return []
  const sla = values.sla as { value: number; unit: string }
  const hours = values.business_hours as { days: string[]; start: string; end: string }
  const holidays = values.holidays as string[]
  return [
    ['SLA', `${sla.value} ${sla.unit.replace('_', ' ')}`],
    ['Business days', hours.days.join(', ')],
    ['Business hours', `${hours.start} to ${hours.end}`],
    ['Time zone', String(values.timezone)],
    ['Holidays', holidays.length ? holidays.join(', ') : 'None'],
  ]
}

type Definition = { fields: Array<{ label: string; input: string }>; actions: Rec[] }

function describeAction(action: Rec): string {
  if (action.kind === 'attach_files') return `Attach files from "${action.from}" to the Lead`
  if (action.kind === 'set_value') return `Set ${action.zoho_field} to "${action.value}"`
  return `Write "${action.from}" to ${action.zoho_field}`
}

function definitionLines(definition: Definition | null | undefined): string[] {
  if (!definition) return ['Nothing yet']
  return [
    ...definition.fields.map((f) => `Form field: ${f.label} (${f.input})`),
    ...definition.actions.map(describeAction),
  ]
}

function Lines({ lines }: { lines: string[] }) {
  return (
    <ul>
      {lines.map((line, i) => (
        <li key={i}>{line}</li>
      ))}
    </ul>
  )
}

/** What the proposal would change: the current value next to the proposed one. */
function Comparison({ detail }: { detail: ProposalDetail }) {
  const proposed = detail.proposed
  const current = detail.current
  if (detail.entity_type === 'settings') {
    const now = settingLines(current)
    const next = settingLines(proposed)
    return (
      <TableCard>
        <thead>
          <tr>
            <th>Setting</th>
            <th>Now</th>
            <th>Proposed</th>
          </tr>
        </thead>
        <tbody>
          {next.map(([name, value], i) => (
            <tr key={name}>
              <td>{name}</td>
              <td className={ui.muted}>{now[i]?.[1]}</td>
              <td>
                <b>{value}</b>
                {now[i]?.[1] !== value && ' (changed)'}
              </td>
            </tr>
          ))}
        </tbody>
      </TableCard>
    )
  }
  if (detail.action === 'create') {
    return (
      <Lines
        lines={[
          `Name: ${proposed.name}`,
          `Key: ${proposed.key}`,
          `Description: ${proposed.description || 'None'}`,
          'It starts turned off, as a draft with no form fields.',
        ]}
      />
    )
  }
  if (detail.action === 'save_draft') {
    const shown = (current?.draft ?? current?.current_definition) as Definition | null | undefined
    return (
      <TableCard>
        <thead>
          <tr>
            <th>Now</th>
            <th>Proposed draft</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className={ui.muted}>
              <Lines lines={definitionLines(shown)} />
            </td>
            <td>
              <Lines lines={definitionLines(proposed.definition as Definition)} />
            </td>
          </tr>
        </tbody>
      </TableCard>
    )
  }
  if (detail.action === 'publish') {
    return (
      <>
        <p>Publishes this saved draft as the next version:</p>
        <Lines lines={definitionLines(current?.draft as Definition | null)} />
      </>
    )
  }
  return <p>{detail.summary}. Requests already raised are not affected.</p>
}

function ReviewModal({ id, onClose }: { id: string; onClose: () => void }) {
  const toast = useToast()
  const me = useMe()
  const detail = useProposal(id)
  const path = useSettingsPath()
  const decide = useDecideProposal()
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')

  const permissions = me.data?.permissions ?? []
  const canReview = permissions.includes('settings.approve')
  const isMine = detail.data?.proposed_by.id === me.data?.id
  const pending = detail.data?.status === 'pending'

  async function run(decision: 'approve' | 'reject' | 'withdraw', message: string) {
    if (decision === 'reject' && !reason.trim()) {
      setError('Give a reason, so the proposer knows why.')
      return
    }
    setError('')
    try {
      await decide.mutateAsync({ id, decision, reason: reason.trim() })
      toast(message)
      onClose()
    } catch (apiError) {
      setError(errorMessage(apiError))
    }
  }

  return (
    <Modal open onClose={onClose}>
      <ModalTitle>{detail.data?.summary ?? 'Proposal'}</ModalTitle>
      {detail.isPending && <p role="status">Loading…</p>}
      {detail.isError && (
        <Callout tone="warn" icon="!" title="Can’t load this proposal">
          <div>{errorMessage(detail.error)}</div>
        </Callout>
      )}
      {detail.data && (
        <>
          <div className={ui.sub}>
            Proposed by <b>{detail.data.proposed_by.name}</b> on {formatTime(detail.data.proposed_at)} ·{' '}
            <Badge tone={STATUS_TONE[detail.data.status]}>{STATUS_LABEL[detail.data.status]}</Badge>
          </div>
          {detail.data.reviewed_by && detail.data.reviewed_at && (
            <div className={ui.sub}>
              {STATUS_LABEL[detail.data.status]} by <b>{detail.data.reviewed_by.name}</b> on{' '}
              {formatTime(detail.data.reviewed_at)}
              {detail.data.review_note && <> · Reason: {detail.data.review_note}</>}
            </div>
          )}
          {detail.data.entity_id && (
            <div className={ui.sub}>
              <Link
                className={ui.link}
                to={path(`${SETTINGS_SCREENS.typeEdit.path}/${detail.data.entity_id}`)}
                onClick={onClose}
              >
                Open the request type
              </Link>
            </div>
          )}
          {detail.data.stale && (
            <Callout tone="warn" icon="!" title="This changed after the proposal was made">
              <div>It can’t be approved any more. Reject it and ask for a new proposal.</div>
            </Callout>
          )}
          <Comparison detail={detail.data} />
          {rejecting && (
            <Field label="Reason for rejecting (required)">
              <Textarea
                aria-label="Reason for rejecting"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          )}
        </>
      )}
      <div role="alert" style={{ color: 'var(--coral-ink)', fontWeight: 700, fontSize: 13 }}>
        {error}
      </div>
      <ModalActions>
        <Button onClick={onClose}>Close</Button>
        {pending && canReview && !rejecting && (
          <>
            <Button onClick={() => setRejecting(true)}>Reject…</Button>
            <Button
              variant="primary"
              disabled={decide.isPending || detail.data?.stale}
              onClick={() => void run('approve', 'Approved. The change is now live.')}
            >
              Approve
            </Button>
          </>
        )}
        {pending && canReview && rejecting && (
          <Button
            variant="primary"
            disabled={decide.isPending}
            onClick={() => void run('reject', 'Proposal rejected')}
          >
            Reject proposal
          </Button>
        )}
        {pending && isMine && permissions.includes('settings.propose') && (
          <Button disabled={decide.isPending} onClick={() => void run('withdraw', 'Proposal withdrawn')}>
            Withdraw
          </Button>
        )}
      </ModalActions>
    </Modal>
  )
}

/**
 * Settings → Approvals (PRD E5). A Team Leader sees the changes they proposed. A Main Admin sees
 * every proposal and can approve it (the change is applied) or reject it with a reason.
 */
export function ApprovalsPage() {
  const me = useMe()
  const [filter, setFilter] = useState<ProposalStatus | 'all'>('pending')
  const [open, setOpen] = useState<string | null>(null)
  const proposals = useProposals(filter)
  const reviewer = me.data?.permissions.includes('settings.approve') ?? false

  let body
  if (proposals.isPending) {
    body = <p role="status">Loading…</p>
  } else if (proposals.isError) {
    body = (
      <>
        <Callout tone="warn" icon="!" title="Can’t load the proposals">
          <div>{errorMessage(proposals.error)}</div>
        </Callout>
        <div>
          <Button onClick={() => void proposals.refetch()}>Try again</Button>
        </div>
      </>
    )
  } else {
    body = (
      <TableCard>
        <thead>
          <tr>
            <th>Change</th>
            <th>Proposed by</th>
            <th>Submitted</th>
            <th>Status</th>
            <th>Reviewed</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {proposals.data.map((p: Proposal) => (
            <tr key={p.id}>
              <td>
                <b>{p.summary}</b>
              </td>
              <td>{p.proposed_by.name}</td>
              <td className={`${ui.nowrap} ${ui.muted}`}>{formatTime(p.proposed_at)}</td>
              <td>
                <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge>
              </td>
              <td className={ui.muted}>
                {p.reviewed_by && p.reviewed_at ? `${p.reviewed_by.name}, ${formatTime(p.reviewed_at)}` : '—'}
              </td>
              <td>
                <Button small onClick={() => setOpen(p.id)}>
                  {reviewer && p.status === 'pending' ? 'Review' : 'View'}
                </Button>
              </td>
            </tr>
          ))}
          {proposals.data.length === 0 && (
            <tr>
              <td colSpan={6} className={ui.muted}>
                {filter === 'pending' ? 'Nothing is waiting for approval.' : 'No proposals to show.'}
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
        crumb="Settings"
        title="Approvals"
        description={
          reviewer
            ? 'Changes proposed by Team Leaders. Approving applies the change.'
            : 'The changes you proposed, and what the Main Admin decided.'
        }
        actions={
          <Select
            aria-label="Show"
            value={filter}
            onChange={(event) => setFilter(event.target.value as ProposalStatus | 'all')}
          >
            {FILTERS.map((value) => (
              <option key={value} value={value}>
                {value === 'all' ? 'All' : STATUS_LABEL[value]}
              </option>
            ))}
          </Select>
        }
      />
      {body}
      {open && <ReviewModal key={open} id={open} onClose={() => setOpen(null)} />}
    </>
  )
}
