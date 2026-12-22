import type { ReactNode } from 'react'

// Same order a site uses: fonts → tokens → base → components.
import '@fontsource-variable/jost'
import '@fontsource/spectral/400.css'
import '@fontsource/spectral/400-italic.css'
import '@fontsource/spectral/600.css'
import '../../../dist/tokens.css'
import '../../../web/base.css'
import '../../../web/components.css'

export const metadata = { title: 'Preview · Style Studio' }

export default function PreviewLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  )
}
