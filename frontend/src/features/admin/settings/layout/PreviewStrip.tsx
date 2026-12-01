import { Link } from 'react-router'

import { ui } from '../ui'
import styles from './PreviewStrip.module.css'

type PreviewStripProps = {
  /** For example "Settings › Users". */
  crumb: string
  /** For example "W6a · E1". */
  tag: string
}

/**
 * The reference's dashed "Preview for approval" strip. The "View as" switch is gone: the role now
 * comes from the signed-in user (GET /me). The "← System status" link is not in the reference: it
 * is the way back to the System status page, which the Settings sidebar leaves out.
 */
export function PreviewStrip({ crumb, tag }: PreviewStripProps) {
  return (
    <div className={styles.topbar}>
      <span>
        Preview for approval · <b>{crumb}</b> <span className={styles.screenTag}>({tag})</span>
      </span>
      <span className={styles.right}>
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
