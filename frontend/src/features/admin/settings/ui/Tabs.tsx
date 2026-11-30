import type { ReactNode } from 'react'

import { cx } from './cx'
import ui from './ui.module.css'

type TabsProps<T extends string> = {
  items: Array<{ id: T; label: ReactNode }>
  value: T
  onChange: (id: T) => void
}

/** The reference's .tabs: a pale pill group where the chosen tab is white. */
export function Tabs<T extends string>({ items, value, onChange }: TabsProps<T>) {
  return (
    <span className={ui.tabs} role="tablist">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={item.id === value}
          className={cx(ui.tab, item.id === value && ui.on)}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </span>
  )
}
