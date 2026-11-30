import type { ComponentPropsWithRef } from 'react'

import { cx } from './cx'
import ui from './ui.module.css'

type BoxProps = ComponentPropsWithRef<'div'>

/** The reference's .card: white, thin border, 10px corners. */
export function Card({ className, ...rest }: BoxProps) {
  return <div className={cx(ui.card, className)} {...rest} />
}

/** The reference's "card panel": a card with 16px of padding. */
export function Panel({ className, ...rest }: BoxProps) {
  return <div className={cx(ui.card, ui.panel, className)} {...rest} />
}

/** The reference's .panel-cap: a small grey line of explanation. */
export function PanelCaption({ className, ...rest }: BoxProps) {
  return <div className={cx(ui.panelCap, className)} {...rest} />
}
