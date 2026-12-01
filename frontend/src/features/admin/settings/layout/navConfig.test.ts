import { describe, expect, it } from 'vitest'

import { homeFor, screenForPath, settingsBase, withBase } from './navConfig'

const ADMIN = { status: 'active', permissions: ['users.manage', 'settings.view', 'settings.approve'] }
const LEAD = { status: 'active', permissions: ['requests.create', 'settings.view', 'settings.propose'] }
const AGENT = { status: 'active', permissions: ['requests.create', 'requests.view_all'] }

describe('where each role starts', () => {
  it('sends a Main Admin to Users, a Team Leader to their Settings home, and an Agent to the Agent home', () => {
    expect(homeFor(ADMIN)).toBe('/admin/settings/users')
    expect(homeFor(LEAD)).toBe('/team_leader/settings')
    expect(homeFor(AGENT)).toBe('/agent')
  })

  it('has no home for someone who is not active or has no permissions', () => {
    expect(homeFor(undefined)).toBeNull()
    expect(homeFor({ status: 'pending', permissions: [] })).toBeNull()
    expect(homeFor({ status: 'deactivated', permissions: ADMIN.permissions })).toBeNull()
    expect(homeFor({ status: 'active', permissions: [] })).toBeNull()
  })
})

describe('Settings addresses', () => {
  it('uses /team_leader/settings only for Team Leaders', () => {
    expect(settingsBase('team_lead')).toBe('/team_leader/settings')
    for (const role of ['admin', 'agent', null, undefined]) expect(settingsBase(role)).toBe('/admin/settings')
  })

  it('swaps the start of a Settings path and leaves other paths alone', () => {
    expect(withBase('/admin/settings/sla-hours', '/team_leader/settings')).toBe(
      '/team_leader/settings/sla-hours',
    )
    expect(withBase('/admin/settings', '/team_leader/settings')).toBe('/team_leader/settings')
    expect(withBase('/admin/settings/users', '/admin/settings')).toBe('/admin/settings/users')
    expect(withBase('/agent', '/team_leader/settings')).toBe('/agent')
  })

  it('knows the screen for both starts, with or without a closing slash', () => {
    expect(screenForPath('/team_leader/settings/')).toBe('overview')
    expect(screenForPath('/team_leader/settings/sla-hours')).toBe('sla')
    expect(screenForPath('/admin/settings/request-types/abc')).toBe('typeEdit')
    expect(screenForPath('/team_leader/settings/request-types/abc')).toBe('typeEdit')
    expect(screenForPath('/agent')).toBe('agentHome')
    expect(screenForPath('/nothing')).toBeUndefined()
  })
})
