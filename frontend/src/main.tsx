import '@mantine/core/styles.css'
import './styles/global.css'

import { MantineProvider } from '@mantine/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'

import { createQueryClient } from './api/queryClient'
import { App } from './App'
import { theme } from './theme'

const queryClient = createQueryClient()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider theme={theme} forceColorScheme="light">
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </QueryClientProvider>
    </MantineProvider>
  </StrictMode>,
)

// LOCAL TESTING ONLY: a role toggle for trying the three roles before real sign-in exists. It loads only
// when the dev server is started with VITE_LOCAL_ROLE_TOGGLE=true, and is removed from production builds.
// Delete this block and src/localTest/ when sign-in is built.
if (import.meta.env.DEV && import.meta.env.VITE_LOCAL_ROLE_TOGGLE === 'true') {
  void import('./localTest/mountRoleToggle')
}
