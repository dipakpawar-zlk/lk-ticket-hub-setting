import { Card, createTheme, Title, type MantineColorsTuple } from '@mantine/core'

const SERIF = 'Georgia, "Times New Roman", serif'

/** The senior pages' dark navy. Shade 6 (#1c2541) is the colour of filled buttons. */
const navy: MantineColorsTuple = [
  '#eef1f8',
  '#dce2f0',
  '#b9c4de',
  '#94a5cb',
  '#6f86b6',
  '#44598f',
  '#1c2541',
  '#161d36',
  '#10162b',
  '#0a0f1c',
]

/** Mantine's default grey, with shade 6 darkened so helper text (dimmed) is easier to read. */
const gray: MantineColorsTuple = [
  '#f8f9fa',
  '#f1f3f5',
  '#e9ecef',
  '#dee2e6',
  '#ced4da',
  '#adb5bd',
  '#5f6675',
  '#495057',
  '#343a40',
  '#212529',
]

/** App-wide look. Kept deliberately small; extend it here, not with one-off CSS. */
export const theme = createTheme({
  primaryColor: 'navy',
  colors: { navy, gray },
  defaultRadius: 'md',
  fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  components: {
    // Page titles (h1 and h2) are serif like the senior pages. Smaller headings stay sans-serif.
    Title: Title.extend({
      styles: (_theme, props) => ({
        root: { fontFamily: (props.order ?? 1) <= 2 ? SERIF : undefined },
      }),
    }),
    // Cards are rounder by default. A card that sets its own radius keeps it.
    Card: Card.extend({ defaultProps: { radius: 'lg' } }),
  },
})
