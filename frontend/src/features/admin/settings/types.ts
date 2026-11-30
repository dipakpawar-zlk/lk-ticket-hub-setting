/**
 * The settings the Admin Settings page edits.
 *
 * Today these come from mock data (see api.ts). When the backend exists, GET/PUT
 * /api/v1/admin/settings will return and accept the same information. The backend
 * documents the keys as `sla`, `business_hours`, `timezone` and `holidays`
 * (docs/03-data-model.md), so api.ts will translate between that and this shape.
 */
export type SettingsValues = {
  /** SLA target, counted in business days. Starts at 1. */
  slaBusinessDays: number

  /**
   * When the working shift starts, as 24-hour "HH:MM" in UK time (for example "21:30").
   * An empty string means "not set yet". The real times are not confirmed.
   */
  shiftStart: string

  /**
   * When the working shift ends, as 24-hour "HH:MM" in UK time. An empty string means
   * "not set yet". The schedule is overnight, so an end time earlier than the start
   * time belongs to the FOLLOWING day.
   */
  shiftEnd: string

  /** Timezone name used for the shift times. Starts as "Europe/London" (UK time). */
  timezone: string

  /** Holiday dates as "YYYY-MM-DD". No duplicates. Starts empty. */
  holidays: string[]
}
