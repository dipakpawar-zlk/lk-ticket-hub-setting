import type { ReactNode } from 'react'

import ui from './ui.module.css'

type PageHeadProps = {
  /** A small line above the title, for example "Settings" or a "← Request types" link. */
  crumb?: ReactNode
  title: ReactNode
  /** A grey line under the title. */
  description?: ReactNode
  /** Buttons or a switch on the right-hand side. */
  actions?: ReactNode
}

/** The reference's .head: a serif title with an optional crumb and description, and actions on the right. */
export function PageHead({ crumb, title, description, actions }: PageHeadProps) {
  return (
    <div className={ui.head}>
      <div>
        {crumb && <div className={ui.sub}>{crumb}</div>}
        <h1 className={ui.title}>{title}</h1>
        {description && <div className={ui.sub}>{description}</div>}
      </div>
      {actions}
    </div>
  )
}

/** The reference's .sec-title: small grey capitals with a cyan bar on the left. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return <div className={ui.secTitle}>{children}</div>
}
