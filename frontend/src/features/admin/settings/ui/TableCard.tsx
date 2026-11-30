import type { CSSProperties, ReactNode } from 'react'

import { cx } from './cx'
import ui from './ui.module.css'

type TableCardProps = {
  className?: string
  style?: CSSProperties
  /** The <thead> and <tbody> of the table. */
  children: ReactNode
}

/** The reference's card with a table inside (.card.table-wrap): scrolls sideways on narrow screens. */
export function TableCard({ className, style, children }: TableCardProps) {
  return (
    <div className={cx(ui.card, ui.tableWrap, className)} style={style}>
      <table className={ui.table}>{children}</table>
    </div>
  )
}
