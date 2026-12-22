import path from 'node:path'
import type { NextConfig } from 'next'

// The app imports the generator and the stylesheets from the repo above it.
const repo = path.join(process.cwd(), '..')

const nextConfig: NextConfig = {
  turbopack: { root: repo },
  // `next build` gathers just the files the server needs, for the Mac app to carry.
  output: 'standalone',
  outputFileTracingRoot: repo,
  outputFileTracingExcludes: { '*': ['**/node_modules/sharp/**', '**/node_modules/@img/**'] }, // no image resizing here
  devIndicators: false,
}

export default nextConfig
