import { Link } from 'react-router'

import { useMe } from '../api'
import { SETTINGS_SCREENS, settingsBase, visibleGroups, withBase } from '../layout/navConfig'
import { PageHead, Panel, PanelCaption, ui } from '../ui'

const DESCRIPTION: Record<string, string> = {
  roles: 'See the three roles and what each one can do.',
  types: 'See every request type, and propose new ones or changes to them.',
  sla: 'See the SLA and business hours, and propose a change.',
  approvals: 'Follow the changes you proposed and what the Main Admin decided.',
}

/**
 * The Team Leader's Settings home (/team_leader/settings). It lists only the Settings pages this
 * person's permissions allow. Changes made here are proposals that a Main Admin approves.
 */
export function SettingsHomePage() {
  const me = useMe()
  const base = settingsBase(me.data?.role)
  const links = visibleGroups(me.data?.permissions ?? [])
    .filter((group) => group.id === 'settings')
    .flatMap((group) => group.subs)
    .filter((sub) => sub.id !== 'overview' && sub.path)

  return (
    <>
      <PageHead
        crumb="Settings"
        title={SETTINGS_SCREENS.overview.label}
        description="What you can see and propose in Settings. A Main Admin approves your changes."
      />
      {links.map((sub) => (
        <Panel key={sub.id}>
          <b>
            <Link to={withBase(sub.path ?? '', base)} className={ui.link}>
              {sub.label}
            </Link>
          </b>
          <PanelCaption>{DESCRIPTION[sub.id] ?? ''}</PanelCaption>
        </Panel>
      ))}
    </>
  )
}
