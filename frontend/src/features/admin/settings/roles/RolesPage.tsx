import { PERMISSIONS } from '../data/permissions'
import { countByRole } from '../data/users'
import { useDemo } from '../layout/useDemo'
import { PageHead, TableCard, Tabs, ui } from '../ui'
import styles from './RolesPage.module.css'

const ADMIN_CAN =
  'Everything an agent can do · Pick up · Apply & Complete in Zoho · Metrics · Request types · SLA & hours · Sync issues · Audit log · Settings'

/** Settings → Roles & permissions (reference screen W6b). Read-only: two roles and eleven permissions. */
export function RolesPage() {
  const { users, rolesTab, setRolesTab } = useDemo()
  const agentCan = PERMISSIONS.filter((permission) => permission.agent).map(
    (permission) => permission.description,
  )

  return (
    <>
      <PageHead
        crumb="Settings"
        title="Roles & permissions"
        description="The two roles and what each can do. Fixed in Phase 1 (read-only)."
      />
      <Tabs
        items={[
          { id: 'roles', label: 'Roles (2)' },
          { id: 'permissions', label: `Permissions (${PERMISSIONS.length})` },
        ]}
        value={rolesTab}
        onChange={setRolesTab}
      />
      <TableCard>
        {rolesTab === 'roles' ? (
          <>
            <thead>
              <tr>
                <th>Role</th>
                <th>Who</th>
                <th>Can</th>
                <th className={ui.num}>Users</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <b>Agent</b>
                  <div className={ui.muted}>agent</div>
                </td>
                <td>Team members</td>
                <td>{agentCan.join(' · ')}</td>
                <td className={ui.num}>{countByRole(users, 'agent')}</td>
              </tr>
              <tr>
                <td>
                  <b>Admin</b>
                  <div className={ui.muted}>admin</div>
                </td>
                <td>Team leads</td>
                <td>{ADMIN_CAN}</td>
                <td className={ui.num}>{countByRole(users, 'admin')}</td>
              </tr>
            </tbody>
          </>
        ) : (
          <>
            <thead>
              <tr>
                <th>Permission</th>
                <th>What it allows</th>
                <th>Agent</th>
                <th>Admin</th>
              </tr>
            </thead>
            <tbody>
              {PERMISSIONS.map((permission) => (
                <tr key={permission.code}>
                  <td className={ui.nowrap}>
                    <code>{permission.code}</code>
                  </td>
                  <td>{permission.description}</td>
                  <td>
                    {permission.agent ? (
                      <span className={styles.check}>✓</span>
                    ) : (
                      <span className={ui.muted}>—</span>
                    )}
                  </td>
                  <td>
                    <span className={styles.check}>✓</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </>
        )}
      </TableCard>
    </>
  )
}
