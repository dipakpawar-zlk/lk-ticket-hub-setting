import { Link } from 'react-router'

import { cx } from '../ui'
import { groupBadge, subBadge, visibleGroups, withBase, type GroupId, type NavGroup } from './navConfig'
import styles from './SideNav.module.css'

type SideNavProps = {
  /** The permissions of the signed-in user, from GET /me. Empty while loading or signed out. */
  permissions: string[]
  /** The person shown at the bottom, or undefined while loading or signed out. */
  profile: { name: string; label: string } | undefined
  /** /admin/settings or /team_leader/settings: where this role's Settings links point. */
  base: string
  /** The id of the Settings link for the page you are on, so it can be highlighted. */
  activeSub: string | undefined
  /** The group that is open, or null when all are closed. */
  openGroup: GroupId | null
  onToggleGroup: (id: GroupId) => void
}

type SubLinksProps = { group: NavGroup; activeSub: string | undefined; base: string }

/** The links inside one group. Settings links are real; the others are placeholders. */
function SubLinks({ group, activeSub, base }: SubLinksProps) {
  return (
    <>
      {group.subs.map((sub) => {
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
              to={withBase(sub.path, base)}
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
export function SideNav({ permissions, profile, base, activeSub, openGroup, onToggleGroup }: SideNavProps) {
  const groups = visibleGroups(permissions)
  const open = groups.find((group) => group.id === openGroup)

  return (
    <nav className={styles.side} aria-label="Main">
      <div className={styles.brand}>LK Ticket Hub</div>
      <div className={styles.brandSub}>Service requests</div>

      <div className={styles.navGroups}>
        {groups.map((group) => {
          const isOpen = group.id === open?.id
          const badge = isOpen ? 0 : groupBadge(group)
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
                  <SubLinks group={group} activeSub={activeSub} base={base} />
                </div>
              )}
            </div>
          )
        })}
      </div>

      {open && (
        <div className={styles.navSubrow} data-testid="nav-subrow">
          <SubLinks group={open} activeSub={activeSub} base={base} />
        </div>
      )}

      {profile && (
        <div className={styles.me}>
          <b>{profile.name}</b>
          {profile.label} ·{' '}
          <a href="#" className={styles.signOut} onClick={(event) => event.preventDefault()}>
            Sign out
          </a>
        </div>
      )}
    </nav>
  )
}
