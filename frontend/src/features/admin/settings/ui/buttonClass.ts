import { cx } from './cx'
import ui from './ui.module.css'

export type ButtonStyle = {
  variant?: 'primary' | 'teal' | 'danger'
  small?: boolean
}

/**
 * Class names for the reference's .btn. The reference also puts .btn on links, so this works on
 * a link too: <Link className={buttonClass({ small: true })}>Edit</Link>.
 */
export function buttonClass({ variant, small }: ButtonStyle = {}): string {
  return cx(ui.btn, variant && ui[variant], small && ui.small)
}
