import { errorMessage, useRoles, type PermissionInfo, type RoleInfo } from '../api'
import { useSettingsState } from '../layout/useSettingsState'
import { Badge, Button, Callout, PageHead, TableCard, Tabs, ui } from '../ui'
import styles from './RolesPage.module.css'

/** "Main Admin only", "Team Leader only", or nothing when several roles have it. */
function scopeLabel(permission: PermissionInfo, roles: RoleInfo[]): string | undefined {
  if (permission.allowed_roles.length !== 1) return undefined
  const role = roles.find((candidate) => candidate.key === permission.allowed_roles[0])
  return role ? `${role.label} only` : undefined
}

/**
 * Settings → Roles & permissions (reference screen W6b). Read-only. Everything shown, including
 * which role may do what, comes from the backend's permission catalog (GET /admin/roles).
 */
export function RolesPage() {
  const { rolesTab, setRolesTab } = useSettingsState()
  const roles = useRoles()

  let body
  if (roles.isPending) {
    body = <p role="status">Loading…</p>
  } else if (roles.isError) {
    body = (
      <>
        <Callout tone="warn" icon="!" title="Can’t load roles and permissions">
          <div>{errorMessage(roles.error)}</div>
        </Callout>
        <div>
          <Button onClick={() => void roles.refetch()}>Try again</Button>
        </div>
      </>
    )
  } else {
    const { roles: roleList, permissions } = roles.data
    const describe = (code: string) => permissions.find((p) => p.code === code)?.description ?? code
    body = (
      <>
        <Tabs
          items={[
            { id: 'roles', label: `Roles (${roleList.length})` },
            { id: 'permissions', label: `Permissions (${permissions.length})` },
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
                  <th>Who and responsibilities</th>
                  <th>Allowed</th>
                  <th>Restricted</th>
                  <th className={ui.num}>Users</th>
                </tr>
              </thead>
              <tbody>
                {roleList.map((role) => (
                  <tr key={role.key}>
                    <td>
                      <b>{role.label}</b>
                      <div className={ui.muted}>{role.key}</div>
                    </td>
                    <td>
                      {role.who}
                      <ul>
                        {role.responsibilities.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </td>
                    <td>{role.permissions.map(describe).join(' · ')}</td>
                    <td className={ui.muted}>
                      {permissions
                        .filter((p) => !role.permissions.includes(p.code))
                        .map((p) => p.description)
                        .join(' · ') || '—'}
                    </td>
                    <td className={ui.num}>{role.user_count}</td>
                  </tr>
                ))}
              </tbody>
            </>
          ) : (
            <>
              <thead>
                <tr>
                  <th>Permission</th>
                  <th>What it allows</th>
                  {roleList.map((role) => (
                    <th key={role.key}>{role.label}</th>
                  ))}
                  <th>Scope</th>
                </tr>
              </thead>
              <tbody>
                {permissions.map((permission) => (
                  <tr key={permission.code}>
                    <td className={ui.nowrap}>
                      <code>{permission.code}</code>
                    </td>
                    <td>{permission.description}</td>
                    {roleList.map((role) => (
                      <td key={role.key}>
                        {permission.allowed_roles.includes(role.key) ? (
                          <span className={styles.check}>✓ Allowed</span>
                        ) : (
                          <span className={ui.muted}>— Restricted</span>
                        )}
                      </td>
                    ))}
                    <td>
                      {scopeLabel(permission, roleList) && (
                        <Badge tone="blue">{scopeLabel(permission, roleList)}</Badge>
                      )}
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

  return (
    <>
      <PageHead
        crumb="Settings"
        title="Roles & permissions"
        description="The three roles and what each can do. Fixed in Phase 1 (read-only)."
      />
      {body}
    </>
  )
}
