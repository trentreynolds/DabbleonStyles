import path from 'node:path'
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // The app imports the generator and the stylesheets from the repo above it.
  turbopack: { root: path.join(process.cwd(), '..') },
  devIndicators: false,
}

export default nextConfig
