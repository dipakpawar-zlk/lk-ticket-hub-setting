import type { SettingsValues } from './types'

/**
 * MOCK settings service for the Admin Settings page.
 *
 * Nothing here talks to a server. The "saved" settings live in this file's memory, so
 * they reset when the browser tab is reloaded. This is for the frontend demo only.
 *
 * The page only calls fetchSettings() and saveSettings(). When the backend is ready,
 * only the bodies of those two functions change, and the page stays the same.
 */

/** Pretend network delay, so loading and saving states are visible in the demo. */
const FAKE_DELAY_MS = 300

/**
 * What the settings look like before anyone saves.
 * - SLA starts at 1 business day.
 * - The shift times are empty on purpose: the real UK overnight times are not confirmed.
 * - The timezone starts as UK time.
 * - There are no holidays yet.
 */
export const INITIAL_SETTINGS: SettingsValues = {
  slaBusinessDays: 1,
  shiftStart: '',
  shiftEnd: '',
  timezone: 'Europe/London',
  holidays: [],
}

/** Make a separate copy, so changing one copy never changes the other by accident. */
function copySettings(values: SettingsValues): SettingsValues {
  return { ...values, holidays: [...values.holidays] }
}

/** The pretend database. */
let savedSettings: SettingsValues = copySettings(INITIAL_SETTINGS)

function pause(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

/**
 * Load the current settings.
 *
 * TODO(backend): replace the body with a real request, GET /api/v1/admin/settings,
 * using apiGet from src/api/client.ts. The backend documents its keys as `sla`,
 * `business_hours`, `timezone` and `holidays` (docs/03-data-model.md), so convert that
 * response into SettingsValues here.
 */
export async function fetchSettings(): Promise<SettingsValues> {
  await pause(FAKE_DELAY_MS)
  return copySettings(savedSettings)
}

/**
 * Save the settings and return what was saved.
 *
 * TODO(backend): replace the body with a real request, PUT /api/v1/admin/settings.
 * src/api/client.ts has no PUT helper yet, so add one there first. Convert
 * SettingsValues into the backend's shape before sending, and let errors from the
 * server (the ApiError class in client.ts) reach the page.
 */
export async function saveSettings(values: SettingsValues): Promise<SettingsValues> {
  await pause(FAKE_DELAY_MS)
  savedSettings = copySettings(values)
  return copySettings(savedSettings)
}

/** For tests only: put the pretend database back to its starting values. */
export function resetMockSettings(): void {
  savedSettings = copySettings(INITIAL_SETTINGS)
}
