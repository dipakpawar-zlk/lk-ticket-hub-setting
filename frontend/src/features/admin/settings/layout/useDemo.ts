import { useContext } from 'react'

import { DemoContext, type DemoState } from './demoContext'

export function useDemo(): DemoState {
  const demo = useContext(DemoContext)
  if (!demo) throw new Error('useDemo must be used inside <SettingsDemoProvider>.')
  return demo
}
