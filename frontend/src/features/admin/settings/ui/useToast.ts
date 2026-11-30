import { useContext } from 'react'

import { ToastContext, type ShowToast } from './toastContext'

/** Returns a function that shows a toast message, for example toast('User enabled'). */
export function useToast(): ShowToast {
  const show = useContext(ToastContext)
  if (!show) throw new Error('useToast must be used inside <ToastProvider>.')
  return show
}
