import type { ReactNode } from 'react'

// The tool itself is styled with the saved tokens, never the ones being edited,
// so a bad experiment can't make its own controls unreadable.
import '@fontsource-variable/jost'
import '../../../dist/tokens.css'
import './tool.css'

export const metadata = { title: 'Style Studio' }

export default function ToolLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="light">
      <body>{children}</body>
    </html>
  )
}
