import type { TokenValue } from './types'

/* Plain words for tokens and elements, so the interface never has to say "color.fgOnInverseMuted". */

const COLORS: Record<string, string> = {
  bg: 'Page background', bgSubtle: 'Subtle background', bgMuted: 'Muted background', surface: 'Surface', border: 'Line', borderStrong: 'Strong line',
  fgPrimary: 'Main text', fgSecondary: 'Second text', fgMuted: 'Quiet text', fgInverse: 'Text on solid', accent: 'Accent', accentHover: 'Accent, pointed at', accentSubtle: 'Pale accent',
  surfaceInverse: 'Dark band', fgOnInverse: 'Text on dark', fgOnInverseMuted: 'Quiet text on dark', borderOnInverse: 'Line on dark', focusRing: 'Focus ring',
  bgGradientFrom: 'Gradient, top', bgGradientTo: 'Gradient, bottom',
}
const STEPS: Record<string, string> = { none: 'None', sm: 'Small', md: 'Medium', lg: 'Large', xl: 'Extra large', full: 'Fully round', hairline: 'Hairline', thick: 'Thick' }
const PARTS: Record<string, string> = {
  bg: 'background', fg: 'text', border: 'line', bgHover: 'background, pointed at', fgHover: 'text, pointed at', borderHover: 'line, pointed at', bgDisabled: 'background, off', fgDisabled: 'text, off', borderDisabled: 'line, off',
  fgActive: 'text, current', indicator: 'underline', borderColor: 'line color', borderWidth: 'line thickness', radius: 'corners', shadow: 'shadow', gap: 'space between', padding: 'space inside',
  paddingX: 'space left and right', paddingY: 'space top and bottom', fontSize: 'text size', fontWeight: 'text weight', fontFamily: 'font', minHeight: 'height', height: 'height', size: 'size', family: 'font', weight: 'weight',
  lineHeight: 'line height', letterSpacing: 'letter spacing', focusRingColor: 'focus ring', focusRingWidth: 'focus ring thickness',
}
const ROLES: Record<string, string> = { display: 'Big heading', h1: 'Main heading', h2: 'Heading', h3: 'Subheading', h4: 'Small heading', body: 'Reading text', small: 'Small text', caption: 'Caption' }
const FACES: Record<string, string> = { display: 'Headings', ui: 'Labels', body: 'Reading text', mono: 'Code' }

export const human = (text: string) => {
  const spaced = text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_.]+/g, ' ').trim().toLowerCase()
  return spaced && spaced[0].toUpperCase() + spaced.slice(1)
}

export function tokenName(path: string): string {
  const [group, ...rest] = path.split('.')
  const last = rest.at(-1)!
  switch (group) {
    case 'color': return COLORS[last] ?? human(last)
    case 'palette': return human(rest.join(' '))
    case 'typeScale': return `Text ${last.toUpperCase()}`
    case 'space': return `Space ${last}`
    case 'radius': return `${STEPS[last] ?? human(last)}${last === 'none' || last === 'full' ? '' : ' corners'}`
    case 'borderWidth': return STEPS[last] ?? human(last)
    case 'shadow': return STEPS[last] ?? human(last)
    case 'lineHeight': return `${last === 'ui' ? 'Label' : human(last)} line height`
    case 'letterSpacing': return `${human(last)} spacing`
    case 'font': return FACES[rest[0]] ?? human(rest[0])
    case 'type': return `${ROLES[rest[0]] ?? human(rest[0])} ${PARTS[last] ?? human(last).toLowerCase()}`
    case 'button': case 'card': case 'input': case 'nav': case 'badge': return `${human([...(rest.length > 1 && rest[0] !== 'secondary' ? [rest[0]] : []), group === 'input' ? 'field' : group].join(' '))} ${PARTS[last] ?? human(last).toLowerCase()}`
    default: return human(rest.join(' '))
  }
}

/** A value short enough for a list: "48px", "#0F0E0B", "Large". */
export function valueName(value: TokenValue | undefined): string {
  if (value === undefined) return 'none'
  if (Array.isArray(value)) return String(value[0]).replace(/ Variable$/, '')
  if (typeof value === 'object') return parseFloat(value.blur) || parseFloat(value.offsetY) ? `${value.offsetY} ${value.blur}` : 'None'
  if (value === 400) return 'Regular'
  if (value === 600) return 'SemiBold'
  return String(value)
}

const NOUNS: Record<string, string> = {
  h1: 'Main heading', h2: 'Heading', h3: 'Subheading', h4: 'Small heading', h5: 'Small heading', h6: 'Small heading', p: 'Paragraph', a: 'Link', button: 'Button', img: 'Image', picture: 'Image', video: 'Video', iframe: 'Embed',
  header: 'Header', footer: 'Footer', nav: 'Navigation', main: 'Main area', section: 'Section', article: 'Article', aside: 'Aside', ul: 'List', ol: 'List', li: 'List item', input: 'Field', textarea: 'Field', select: 'Menu', label: 'Label',
  figure: 'Figure', figcaption: 'Caption', blockquote: 'Quote', hr: 'Divider', em: 'Emphasis', strong: 'Bold text', time: 'Date', body: 'Page', address: 'Address', table: 'Table', form: 'Form', summary: 'Summary', small: 'Small print', svg: 'Icon',
}
const VAGUE = /^(page|site|inner|wrapper|container|root|content|h[1-6]|link|link text|main|list|item|button|text|section)$/i

export type ElementName = { noun: string; label: string; quote: string }

/** What to call an element: what it is, and enough of its words to tell it from its neighbours. */
export function nameOf(el: Element, className: string | null): ElementName {
  const tag = el.localName
  const own = className && !VAGUE.test(human(className)) ? human(className) : ''
  let noun = NOUNS[tag] ?? ''
  if (tag === 'svg' && /logo|wordmark/i.test(`${className} ${el.parentElement?.className}`)) noun = 'Logo'
  const words = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
  const short = /^(h[1-6]|p|a|button|li|label|em|strong|span|small|time|figcaption|dt|dd|blockquote|summary)$/.test(tag) && words
  const quote = short ? (words.length > 28 ? `${words.slice(0, 26).trimEnd()}…` : words) : ''
  if (!noun || (/^(section|article|header|footer|div|ul|ol|li|aside|main)$/.test(tag) && own && !(/^(header|footer)$/.test(tag)))) noun = own || noun || (quote ? 'Text' : 'Box')
  return { noun, quote, label: quote ? `${noun} “${quote}”` : noun }
}

export const plural = (noun: string, n: number) => (n === 1 ? noun : /(s|x|ch|sh)$/.test(noun) ? `${noun}es` : /[^aeiou]y$/.test(noun) ? `${noun.slice(0, -1)}ies` : `${noun}s`)
