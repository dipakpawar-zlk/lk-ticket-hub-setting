import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

import { cx } from './cx'
import { ToastContext } from './toastContext'
import ui from './ui.module.css'

const TOAST_MS = 2200

/**
 * The reference's toast: a navy message at the bottom centre that fades out after 2.2 seconds.
 * Place it once, inside the Settings layout wrapper, so the colour tokens apply.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('')
  const [visible, setVisible] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const show = useCallback((text: string) => {
    setMessage(text)
    setVisible(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setVisible(false), TOAST_MS)
  }, [])

  useEffect(() => () => clearTimeout(timer.current), [])

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        className={cx(ui.toast, visible && ui.show)}
        role="status"
        data-testid="toast"
        data-visible={visible}
      >
        {message}
      </div>
    </ToastContext.Provider>
  )
}
