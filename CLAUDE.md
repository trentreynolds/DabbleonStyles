# Dabbleon Styles — instructions for Claude Code

This repo is the design system for all Dabbleon / Artist Laser projects. When it
is available in a project (linked, submodule, or referenced from the project's
own `CLAUDE.md`), these rules apply to any UI work in that project.

## Hard rules

1. **Never write a raw value where a token exists.** No hex colours, no pixel
   spacing, no font sizes, no border radii, no transition durations. Use
   `var(--token)` on web and `DS.*` in Swift.
2. **If no token fits, stop and ask.** Do not invent a nearby value and do not
   quietly add a token. Adding to the system is a decision that goes through
   `tokens/tokens.json` and gets a line in `docs/decisions.md`.
3. **`tokens/tokens.json` is the source of truth; edit it through Style
   Studio or by hand, then run the generator** (`npm run tokens`; the
   app runs it on push, if set as the build command). Never hand-edit its output: `dist/tokens.css`,
   `dist/tokens.ts`, `web/tokens.css`, `apple/DesignTokens.swift`.
4. **UI text never goes below 13px** (`--ui-font-min-size` / `DS.Constraint.uiFontMinSize`).
   Jost's counters close up below it. If the layout seems to need smaller text,
   say so rather than shrinking it.
5. **Two weights per family.** Jost 400/600, Spectral 400/600. Do not introduce
   300, 500, 700, or 800.
6. **Match the face to the role, not the vibe.** Headlines → `display` (Jost
   SemiBold). Controls and labels → `ui` (Jost). Anything read for more than a
   sentence → `body` (Spectral). Code and IDs → `mono`.
7. **No browser storage in artifacts.** (localStorage / sessionStorage do not
   work in the Claude artifact sandbox.)

## How tokens.json works

- W3C design-token style: `$value`, `$type`, aliases as `{palette.accent.500}`.
- `palette.*` holds raw colors. `color.*` holds the roles, which point at the
  palette. `type.*`, `button.*`, `card.*` and `input.*` point at base tokens;
  keep them as aliases, not copied values.
- `$value` is the light value. Dark and per-world values sit beside it in
  `$extensions["com.dabbleon.modes"]` (`dark`, `artist-laser`, `artist-laser:dark`).
- The generator and Style Studio share `scripts/lib/tokens.mjs`. Change how
  CSS is printed there and nowhere else, or the preview stops matching.
- Size overrides sit in `$extensions["com.dabbleon.sizes"]` (`phone`, `tablet`,
  `desktop`), each holding the same kind of keys: `$value`, `dark`, and so on.
- **A site can have its own `styles/tokens.json`.** In that site, it is the source
  of truth for values, not this repo's file. `tokens.meta.json` beside it is
  written by Style Studio; don't edit it.
- `local.*` tokens appear only in a site's file. Style Studio writes them for one
  element each and wires them into that element's CSS (decision 0014). Don't reuse
  one elsewhere or add them by hand; if two places need it, it should be a shared token.
- `scripts/lib/elements.mjs` decides which tokens belong to which element. A new
  component group needs an entry there, or Style Studio can't push it alone.
- **Figma is not part of this flow.** Nothing syncs from it. If a design in
  Figma has a value worth keeping, enter it in `tokens.json`.

## Preferred patterns

- Borders over shadows. `shadow.sm/md/lg` exist, but cards point at `shadow.none`
  and that is the default. Don't add elevation at a call site.
- Radius `md` (4px) for controls, `lg` (8px) for cards. Nothing else by default.
- Semantic colour tokens (`--fg-primary`, `--surface`, `--border`) at call sites,
  never palette tokens (`--color-neutral-700`) directly. The palette exists to
  feed the semantic layer.
- Tabular figures anywhere numbers stack vertically.
- `prefers-reduced-motion` respected; `web/base.css` already handles it.

## Stack notes

- **Web**: Astro / Next on Vercel, Supabase behind it. Import order in the root
  layout: font imports → `tokens.css` → `base.css` → `components.css` (optional)
  → app styles.
- **Apple**: SwiftUI, iOS and macOS. Add `apple/DesignTokens.swift` and
  `apple/Typography.swift` to the target, or consume the whole repo as a local
  Swift package. Call `DS.Font.verifyRegistration()` once in DEBUG.

## When asked to build UI

Read `docs/typography.md` before making type decisions and `tokens/tokens.json`
before making any spacing or colour decision. If the request conflicts with a
hard rule above, flag the conflict rather than silently resolving it — a rule
that keeps getting in the way is worth changing deliberately, not working around.

## What is still unsettled

The accent colour (`palette.accent.500`, currently a warm ochre `#8C5921`) is
provisional and was chosen to complement the type, not from any brand decision.
Expect it to change. Everything that references it goes through the semantic
layer so a change is one edit.

`color.brand` follows the accent until there is a real brand decision, and the
shadow values and dark status colors are first drafts (decision 0010).
