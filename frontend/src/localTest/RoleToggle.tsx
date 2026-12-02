import { useEffect, useState } from 'react'

import { apiGet } from '../api/client'

/**
 * LOCAL TESTING ONLY. Not authentication. Delete this folder (and the one line in main.tsx that loads
 * it) when real sign-in is built.
 *
 * It is only loaded when the dev server is started with VITE_LOCAL_ROLE_TOGGLE=true (see
 * frontend/.env.development.local, which git ignores), and never in a production build.
 * It asks the local test backend (outside this repository) to pretend to be someone with the chosen
 * role. The real backend still checks the role and permissions of that person on every request.
 */

const TEST_BACKEND = 'http://localhost:8000'

type RoleKey = 'admin' | 'team_lead' | 'agent'

const ROLES: Array<{ key: RoleKey; label: string; home: string }> = [
  { key: 'admin', label: 'Admin', home: '/admin/settings/users' },
  { key: 'team_lead', label: 'Team Leader', home: '/team_leader/settings/' },
  { key: 'agent', label: 'Agent', home: '/agent' },
]

type Me = { role: RoleKey | null }

export function RoleToggle() {
  const [selected, setSelected] = useState<RoleKey | null>(null)
  const [error, setError] = useState('')

  // Show who is signed in right now, so the toggle is right after a reload or a manual URL change.
  useEffect(() => {
    apiGet<Me>('/me')
      .then((me) => setSelected(me.role))
      .catch(() => setSelected(null))
  }, [])

  async function choose(role: (typeof ROLES)[number]) {
    setError('')
    setSelected(role.key) // the toggle changes at once
    const root = document.getElementById('root')
    if (root) root.style.visibility = 'hidden' // and so does the screen: nothing from the old role stays
    try {
      const response = await fetch(`${TEST_BACKEND}/__local_test__/role?role=${role.key}`, {
        credentials: 'include',
      })
      if (!response.ok) throw new Error(String(response.status))
      window.location.assign(role.home) // a fresh page, in the new role's home
    } catch {
      if (root) root.style.visibility = 'visible'
      setError('Local test backend not reachable')
    }
  }

  return (
    <div
      role="group"
      aria-label="Local test: role"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: 40,
        zIndex: 2147483647,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 14px',
        background: '#fff3cd',
        borderBottom: '1px solid #e0c46c',
        font: '600 12.5px system-ui, sans-serif',
        color: '#5a4500',
      }}
    >
      <span>LOCAL TEST ONLY · not sign-in {error && <b style={{ color: '#a12' }}>· {error}</b>}</span>
      <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
        View as
        {ROLES.map((role) => (
          <button
            key={role.key}
            type="button"
            aria-pressed={selected === role.key}
            onClick={() => void choose(role)}
            style={{
              border: '1px solid #1b1b2b',
              borderRadius: 8,
              padding: '4px 12px',
              cursor: 'pointer',
              font: 'inherit',
              background: selected === role.key ? '#1b1b2b' : '#fff',
              color: selected === role.key ? '#fff' : '#1b1b2b',
            }}
          >
            {role.label}
          </button>
        ))}
      </span>
    </div>
  )
}
