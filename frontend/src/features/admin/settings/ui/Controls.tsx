import type { ComponentPropsWithRef, CSSProperties, ReactNode } from 'react'

import { cx } from './cx'
import ui from './ui.module.css'

/** A text, number, email, date, time or search box (the reference styles all of them the same). */
export function TextInput({ className, ...rest }: ComponentPropsWithRef<'input'>) {
  return <input className={cx(ui.control, className)} {...rest} />
}

export function Select({ className, ...rest }: ComponentPropsWithRef<'select'>) {
  return <select className={cx(ui.control, className)} {...rest} />
}

export function Textarea({ className, ...rest }: ComponentPropsWithRef<'textarea'>) {
  return <textarea className={cx(ui.control, ui.textarea, className)} {...rest} />
}

type FieldProps = {
  label: ReactNode
  help?: ReactNode
  /** The reference uses a <label> that wraps the control, or a <div> when there are several controls. */
  as?: 'label' | 'div'
  className?: string
  style?: CSSProperties
  children: ReactNode
}

/** The reference's .field: a bold label above its control, with optional small help text below. */
export function Field({ label, help, as: Tag = 'label', className, style, children }: FieldProps) {
  return (
    <Tag className={cx(ui.field, className)} style={style}>
      {label}
      {children}
      {help && <span className={ui.help}>{help}</span>}
    </Tag>
  )
}

/** The reference's .filters row: filters and search boxes side by side. */
export function Filters({ className, ...rest }: ComponentPropsWithRef<'div'>) {
  return <div className={cx(ui.filters, className)} {...rest} />
}
