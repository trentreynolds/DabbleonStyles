import { EventEmitter } from 'node:events'
import type { StudioEvent } from '../types'

// On globalThis because Next loads route handlers as separate modules.
const shared = globalThis as typeof globalThis & { styleStudioBus?: EventEmitter }
const bus = (shared.styleStudioBus ??= new EventEmitter().setMaxListeners(50))

export const emit = (event: StudioEvent) => void bus.emit('event', event)
export function listen(fn: (event: StudioEvent) => void) {
  bus.on('event', fn)
  return () => void bus.off('event', fn)
}
