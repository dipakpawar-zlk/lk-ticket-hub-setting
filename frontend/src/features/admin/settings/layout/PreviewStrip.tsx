import { Link } from 'react-router'

import { cx, ui } from '../ui'
import type { Role } from './navConfig'
import styles from './PreviewStrip.module.css'

type PreviewStripProps = {
  /** For example "Settings › Users". */
  crumb: string
  /** For example "W6a · E1". */
  tag: string
  role: Role
  onRoleChange: (role: Role) => void
}

/**
 * The reference's dashed "Preview for approval" strip, with the "View as" switch.
 * The "← System status" link is not in the reference: it is the way back to the System status page,
 * which the Settings sidebar leaves out. It sits here because this strip is a preview aid, not part of
 * the approved product UI.
 */
export function PreviewStrip({ crumb, tag, role, onRoleChange }: PreviewStripProps) {
  return (
    <div className={styles.topbar}>
      <span>
        Preview for approval · made-up sample data · <b>{crumb}</b>{' '}
        <span className={styles.screenTag}>({tag})</span>
      </span>
      <span className={styles.right}>
        <span>View as</span>
        <span className={styles.roleSwitch} role="group" aria-label="View as role">
          <button
            type="button"
            className={cx(role === 'agent' && styles.on)}
            aria-pressed={role === 'agent'}
            onClick={() => onRoleChange('agent')}
          >
            Agent
          </button>
          <button
            type="button"
            className={cx(role === 'admin' && styles.on)}
            aria-pressed={role === 'admin'}
            onClick={() => onRoleChange('admin')}
          >
            Admin
          </button>
        </span>
        <Link to="/system-status" className={ui.link}>
          ← System status
        </Link>
        <a href="#" className={ui.link} onClick={(event) => event.preventDefault()}>
          Sign-in screens
        </a>
      </span>
    </div>
  )
}
