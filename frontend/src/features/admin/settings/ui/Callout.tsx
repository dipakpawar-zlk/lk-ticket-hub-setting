import type { ReactNode } from 'react'

import { cx } from './cx'
import ui from './ui.module.css'

type CalloutProps = {
  tone: 'warn' | 'info' | 'ok'
  icon: ReactNode
  /** The bold first line. */
  title: ReactNode
  children?: ReactNode
}

/** The reference's .callout: a tinted box with an icon, a bold title and some text. */
export function Callout({ tone, icon, title, children }: CalloutProps) {
  return (
    <div className={cx(ui.callout, ui[tone])}>
      <span>{icon}</span>
      <div>
        <b>{title}</b>
        {children}
      </div>
    </div>
  )
}
