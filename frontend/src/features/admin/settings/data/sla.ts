/**
 * The reference's sample SLA and business-hours values. All of it is made up.
 * TODO(backend): GET and PUT /api/v1/admin/sla will replace these values.
 */

/** The seven days, with the first five (Monday to Friday) ticked as business days. */
export const DAYS: Array<{ name: string; business: boolean }> = [
  { name: 'Mon', business: true },
  { name: 'Tue', business: true },
  { name: 'Wed', business: true },
  { name: 'Thu', business: true },
  { name: 'Fri', business: true },
  { name: 'Sat', business: false },
  { name: 'Sun', business: false },
]

/** The first one is the time zone chosen at the start. */
export const TIME_ZONES = ['America/New_York', 'Asia/Manila', 'America/Chicago']

export const HOLIDAYS = ['25 Dec 2026', '01 Jan 2027']
