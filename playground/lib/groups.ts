/** How tokens.json's top-level groups are arranged in the control panel. */
export const GROUPS: { title: string; prefixes: string[] }[] = [
  { title: 'Color roles', prefixes: ['color'] },
  { title: 'Palette', prefixes: ['palette'] },
  { title: 'Text roles', prefixes: ['type'] },
  { title: 'Fonts and type scale', prefixes: ['font', 'typeScale', 'lineHeight', 'letterSpacing'] },
  { title: 'Spacing', prefixes: ['space'] },
  { title: 'Radius and borders', prefixes: ['radius', 'borderWidth'] },
  { title: 'Shadow', prefixes: ['shadow'] },
  { title: 'Button', prefixes: ['button'] },
  { title: 'Card', prefixes: ['card'] },
  { title: 'Input', prefixes: ['input'] },
  { title: 'Nav', prefixes: ['nav'] },
  { title: 'Badge', prefixes: ['badge'] },
  { title: 'Limits', prefixes: ['constraint'] },
]

/** Groups whose tokens normally point at another token. */
export const ALIASING = new Set(['color', 'type', 'button', 'card', 'input', 'nav', 'badge'])

type Range = { min: number; max: number; step: number }

export function rangeFor(path: string, unit: string): Range {
  if (path.startsWith('lineHeight') || path.endsWith('.lineHeight')) return { min: 0.9, max: 2.2, step: 0.05 }
  if (unit === 'em') return { min: -0.1, max: 0.3, step: 0.005 }
  if (/^typeScale|\.size$|fontSize$/i.test(path)) return { min: 10, max: 96, step: 1 }
  if (/radius/i.test(path)) return { min: 0, max: 40, step: 1 }
  if (/borderWidth|RingWidth/i.test(path)) return { min: 0, max: 8, step: 0.5 }
  if (/height/i.test(path)) return { min: 24, max: 80, step: 1 }
  return { min: 0, max: 128, step: 1 }
}

/**
 * Faces the font menu offers. The first name must also be a valid Apple family.
 * To offer another web font, install its Fontsource package, import it in
 * app/(preview)/layout.tsx, and add it here.
 */
export const FONTS: { label: string; stack: string[] }[] = [
  { label: 'Jost', stack: ['Jost Variable', 'Jost', 'Avenir Next', 'Century Gothic', 'system-ui', 'sans-serif'] },
  { label: 'Spectral', stack: ['Spectral', 'Iowan Old Style', 'Palatino', 'Georgia', 'serif'] },
  { label: 'Avenir Next (Apple only)', stack: ['Avenir Next', 'system-ui', 'sans-serif'] },
  { label: 'Georgia', stack: ['Georgia', 'serif'] },
  { label: 'JetBrains Mono', stack: ['JetBrains Mono', 'ui-monospace', 'SF Mono', 'Menlo', 'monospace'] },
]
const APPLE_NAMES: Record<string, string> = { 'Jost Variable': 'Jost', 'JetBrains Mono': 'SF Mono' }
export const appleName = (stack: string[]) => APPLE_NAMES[stack[0]] ?? stack[0]
