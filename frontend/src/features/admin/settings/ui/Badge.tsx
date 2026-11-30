import type { ReactNode } from 'react'

import type { BadgeTone } from './badgeTone'
import { cx } from './cx'
import ui from './ui.module.css'

/** The reference's .badge: a small pill with a tinted background. */
export function Badge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return <span className={cx(ui.badge, ui[tone])}>{children}</span>
}

/** The reference's .chip: a small rounded tag, used for field types and holidays. */
export function Chip({ children }: { children: ReactNode }) {
  return <span className={ui.chip}>{children}</span>
}
