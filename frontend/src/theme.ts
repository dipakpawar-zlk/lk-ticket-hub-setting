import { createTheme } from '@mantine/core'

/** App-wide look. Kept deliberately small; extend it here, not with one-off CSS. */
export const theme = createTheme({
  primaryColor: 'teal',
  defaultRadius: 'md',
  fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
})
