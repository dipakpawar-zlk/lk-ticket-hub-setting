import { Link } from 'react-router'

import { cx } from '../ui'
import {
  groupBadge,
  NAV_GROUPS,
  PROFILES,
  subBadge,
  type GroupId,
  type NavGroup,
  type Role,
} from './navConfig'
import styles from './SideNav.module.css'

type SideNavProps = {
  role: Role
  /** The id of the Settings link for the page you are on, so it can be highlighted. */
  activeSub: string | undefined
  /** The group that is open, or null when all are closed. */
  openGroup: GroupId | null
  onToggleGroup: (id: GroupId) => void
}

type SubLinksProps = { group: NavGroup; role: Role; activeSub: string | undefined }

/** The links inside one group. Settings links are real; the others are placeholders. */
function SubLinks({ group, role, activeSub }: SubLinksProps) {
  return (
    <>
      {group.subs
        .filter((sub) => sub.roles.includes(role))
        .map((sub) => {
          const badge = subBadge(sub.id)
          const content = (
            <>
              {sub.label}
              {badge > 0 && <span className={styles.count}>{badge}</span>}
            </>
          )
          if (sub.path) {
            const active = sub.id === activeSub
            return (
              <Link
                key={sub.id}
                to={sub.path}
                className={cx(styles.navLink, styles.navSub, active && styles.active)}
                aria-current={active ? 'page' : undefined}
              >
                {content}
              </Link>
            )
          }
          return (
            <a
              key={sub.id}
              href="#"
              aria-disabled="true"
              className={cx(styles.navLink, styles.navSub)}
              onClick={(event) => event.preventDefault()}
            >
              {content}
            </a>
          )
        })}
    </>
  )
}

/**
 * The reference's sidebar. On a computer the open group lists its links under it. On a phone the
 * sidebar becomes a top bar: the groups are tabs, and the open group's links are pills below them.
 * The reference draws both lists and lets CSS show one, so this does too.
 */
export function SideNav({ role, activeSub, openGroup, onToggleGroup }: SideNavProps) {
  const groups = NAV_GROUPS.filter((group) => group.roles.includes(role))
  const open = groups.find((group) => group.id === openGroup)
  const profile = PROFILES[role]

  return (
    <nav className={styles.side} aria-label="Main">
      <div className={styles.brand}>LK Ticket Hub</div>
      <div className={styles.brandSub}>Service requests</div>

      <div className={styles.navGroups}>
        {groups.map((group) => {
          const isOpen = group.id === open?.id
          const badge = isOpen ? 0 : groupBadge(group.id, role)
          return (
            <div key={group.id} className={cx(styles.navGroup, isOpen && styles.open)}>
              <button
                type="button"
                className={styles.navMain}
                aria-expanded={isOpen}
                onClick={() => onToggleGroup(group.id)}
              >
                <span className={styles.navIco} aria-hidden="true">
                  {group.icon}
                </span>
                <span className={styles.navLabel}>{group.label}</span>
                {badge > 0 && <span className={styles.count}>{badge}</span>}
                <span className={styles.chev} aria-hidden="true">
                  {isOpen ? '▾' : '▸'}
                </span>
              </button>
              {isOpen && (
                <div className={styles.navSubs} data-testid="nav-subs">
                  <SubLinks group={group} role={role} activeSub={activeSub} />
                </div>
              )}
            </div>
          )
        })}
      </div>

      {open && (
        <div className={styles.navSubrow} data-testid="nav-subrow">
          <SubLinks group={open} role={role} activeSub={activeSub} />
        </div>
      )}

      <div className={styles.me}>
        <b>{profile.name}</b>
        {profile.label} ·{' '}
        <a href="#" className={styles.signOut} onClick={(event) => event.preventDefault()}>
          Sign out
        </a>
      </div>
    </nav>
  )
}
