import type { ComponentPropsWithRef } from 'react'

import { buttonClass, type ButtonStyle } from './buttonClass'
import { cx } from './cx'
import ui from './ui.module.css'

type ButtonProps = ComponentPropsWithRef<'button'> & ButtonStyle

/** The reference's .btn: white with a border, with primary, teal and danger looks and a small size. */
export function Button({ variant, small, className, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={cx(buttonClass({ variant, small }), className)} {...rest} />
}

type LinkButtonProps = ComponentPropsWithRef<'button'> & { danger?: boolean }

/** A text-only button that looks like a link (the reference's .link-btn). */
export function LinkButton({ danger, className, type = 'button', ...rest }: LinkButtonProps) {
  return <button type={type} className={cx(ui.linkBtn, danger && ui.danger, className)} {...rest} />
}
