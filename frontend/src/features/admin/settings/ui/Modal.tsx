import { useEffect, useRef, type ReactNode } from 'react'

import { Button } from './Button'
import ui from './ui.module.css'

type ModalProps = {
  open: boolean
  onClose: () => void
  children: ReactNode
}

/**
 * The reference's modal: a white box on a dimmed backdrop. Escape or a click on the backdrop
 * closes it, and the first field inside gets the focus when it opens.
 */
export function Modal({ open, onClose, children }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)

  // Always call the latest onClose, without re-running the effects below.
  useEffect(() => {
    closeRef.current = onClose
  })

  // Focus the first field when the modal opens.
  useEffect(() => {
    if (open) dialogRef.current?.querySelector<HTMLElement>('input, textarea, select')?.focus()
  }, [open])

  // Escape closes the modal.
  useEffect(() => {
    if (!open) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') closeRef.current()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open])

  if (!open) return null

  return (
    <div
      className={ui.backdrop}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div ref={dialogRef} className={ui.modal} role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  )
}

export function ModalTitle({ children }: { children: ReactNode }) {
  return <h2 className={ui.modalTitle}>{children}</h2>
}

export function ModalActions({ children }: { children: ReactNode }) {
  return <div className={ui.modalActions}>{children}</div>
}

type ConfirmModalProps = {
  open: boolean
  title: string
  text: ReactNode
  actionLabel: string
  onConfirm: () => void
  /** Called by the Cancel button, by Escape and by a click on the backdrop. */
  onCancel: () => void
}

/** The reference's confirmation box: a title, one line of text, and Cancel / action buttons. */
export function ConfirmModal({ open, title, text, actionLabel, onConfirm, onCancel }: ConfirmModalProps) {
  return (
    <Modal open={open} onClose={onCancel}>
      <ModalTitle>{title}</ModalTitle>
      <div className={ui.sub}>{text}</div>
      <ModalActions>
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="primary" onClick={onConfirm}>
          {actionLabel}
        </Button>
      </ModalActions>
    </Modal>
  )
}
