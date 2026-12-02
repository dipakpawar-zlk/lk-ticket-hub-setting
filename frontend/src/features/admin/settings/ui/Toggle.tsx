import type { ReactNode } from 'react'

import { cx } from './cx'
import ui from './ui.module.css'

type ToggleProps = {
  on: boolean
  children: ReactNode
  /** When given, the switch can be clicked and this is called with the new value. */
  onChange?: (on: boolean) => void
  disabled?: boolean
}

/** The reference's .toggle: a switch drawn on or off. It is only clickable when `onChange` is given. */
export function Toggle({ on, children, onChange, disabled }: ToggleProps) {
  const content = (
    <>
      <span className={ui.knob} aria-hidden="true" />
      {children}
    </>
  )
  if (!onChange) return <span className={cx(ui.toggle, !on && ui.off)}>{content}</span>
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      className={cx(ui.toggle, !on && ui.off)}
      style={{ border: 0, font: 'inherit', cursor: disabled ? 'default' : 'pointer' }}
      onClick={() => onChange(!on)}
    >
      {content}
    </button>
  )
}
