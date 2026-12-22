// Runs the built server inside the Mac app. The app holds the other end of
// stdin, so when it goes away, for any reason, this stops too.
process.stdin.resume()
process.stdin.on('close', () => process.exit(0))
await import('./playground/server.js')
