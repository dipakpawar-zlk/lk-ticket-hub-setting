import type { ReactNode } from 'react'

import { cx } from './cx'
import ui from './ui.module.css'

/** The reference's .toggle: a switch drawn on or off. Like the reference, it is not clickable. */
export function Toggle({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span className={cx(ui.toggle, !on && ui.off)}>
      <span className={ui.knob} aria-hidden="true" />
      {children}
    </span>
  )
}
