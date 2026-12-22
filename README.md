# Dabbleon Styles

The shared design system for Dabbleon and Artist Laser work — web (Astro/Next +
Supabase on Vercel) and Apple (SwiftUI, iOS + macOS).

One core token set, thin platform adapters, minimal per-project overrides. The
goal is to stop re-deciding the same things on every project.

**Type:** Jost (display + UI) and Spectral (body). Both SIL OFL 1.1 — free for
commercial use, self-hosting, and app embedding. See [`LICENSES.md`](LICENSES.md).

## Layout

```
tokens/tokens.json      ← source of truth
playground/             ← Style Studio, the app for trying styles and pushing them
playground/src-tauri/   ← the Mac window around it
scripts/build-tokens.mjs  → generates the files marked GENERATED
scripts/lib/tokens.mjs    → the token logic the generator and the app share
scripts/lib/elements.mjs  → which tokens make up a button, a card, … and how they merge
scripts/studio-mcp.mjs    → connects the Claude desktop app to Style Studio
scripts/fetch-fonts.sh    → downloads fonts + licences from upstream

dist/tokens.css         ← GENERATED. CSS custom properties, light + dark.
dist/tokens.ts          ← GENERATED. Typed token names and values.
web/tokens.css          ← GENERATED. Same as dist/, at the path sites already import.
web/base.css            ← base element styles wired to the tokens
web/components.css      ← optional .ds-button, .ds-card, .ds-input, .ds-nav, .ds-badge
web/fonts.css           ← font loading notes and @font-face fallbacks

apple/DesignTokens.swift ← GENERATED. DS.TextSize, DS.Space, DS.Semantic, …
apple/Typography.swift   ← hand-written: DS.Font, DS.TextStyle, Color helpers

docs/getting-started.md ← wiring it into a project
docs/typography.md      ← the type decisions and the metrics behind them
docs/decisions.md       ← running log of what was decided and why

CLAUDE.md               ← rules for Claude Code when building UI
```

## Style Studio

Style Studio is a Mac app. Build it and put it in Applications with:

```bash
npm run app
```

Open it like any other app; to keep it in the Dock, right-click its icon there and
choose Options → Keep in Dock. It runs only on this Mac and uses the Git and GitHub
sign-ins you already have. Closing the window quits it.

The app is a copy, so run `npm run app` again after changing its code, or
after changing `tokens/tokens.json`, which new experiments start from. Your
experiments are kept separately and aren't affected. Building needs
[Rust](https://rustup.rs) and Xcode's command line tools; using the app doesn't.

To work on Style Studio itself, `npm run studio` runs it at http://localhost:4400
and picks up code changes as you save. If that is running, the app shows it
instead of starting its own copy.

If the app won't open, its log is `~/Library/Logs/Style Studio.log`.

### The library

An **experiment** is a complete set of styles you can change freely. No site
changes until you push. Create one from a site as it is now, or from Dabbleon
Styles; duplicate it, save versions, and restore or fork any version.

Edits save as you make them. **Save version** marks a point to come back to.
**Take from…** brings elements, such as cards, in from another experiment.

Experiments live in `~/Library/Application Support/Style Studio/library`, as
plain JSON you can back up or keep in Git. The Library window can point the app
at a different folder. Deleted experiments go to the `Deleted` folder there.

### Sizes

Phone is 390px wide, tablet 768px and desktop 1280px. While viewing one size,
**Phone only** (or the matching size) on a control makes a change just for it.
It becomes a media query in the CSS. The Swift output leaves size changes out.

### Sites

**Sites** registers a site once: its repo folder, branch, and tokens file. Each
site keeps its own `tokens.json` in its own repo, and that file has to be on the
branch before the app can read it. To change Dabbleon Styles itself, register
this repo with the tokens file `tokens/tokens.json` and the build command
`npm run tokens`.

**Split** and **Flip** (press F) compare the draft with the site, using the
tokens on the site's branch. **Load the real page** shows the deployed site.

### Pushing

1. **Push…**, then tick the elements to send, or choose Everything.
2. If they rely on a base value the site has differently, choose the site's value
   or yours. The app lists what else yours would change.
3. Check the before and after, and the diff.
4. **Push**. By default this opens a pull request; a site can be set to push
   straight to its branch instead, which goes live.

A push never touches your checkout or unsaved work, and never forces. It also
writes `tokens.meta.json` beside the tokens, recording which experiment and
version each one came from. **History** reads that back, with the deploy status.

### Letting Claude edit

While the app is open, Claude Code can connect to it:

```bash
claude mcp add --transport http style-studio http://localhost:4400/api/mcp
```

For the Claude desktop app, use `node scripts/studio-mcp.mjs` as the command.
Claude can change tokens, make experiments and prepare a push. It has no way to
push; that is always your click. Its changes are marked in **Versions**, and each
one can be undone.

## Changing Dabbleon Styles by hand

```bash
npm run tokens   # regenerate after editing tokens.json
npm test         # checks tokens.json and that the generated files are current
```

To add or rename a token, edit `tokens.json` and log it in `docs/decisions.md`.
The app only changes existing ones.

## Using it in a site

Add this repo as a **git submodule**. It is the simplest option here: dabbleon.com
already works this way, nothing needs publishing, Vercel fetches public
submodules itself, and each site moves to new styles only when you say so.

```bash
git submodule add https://github.com/trentreynolds/DabbleonStyles.git vendor/dabbleon-styles
npm i @fontsource-variable/jost @fontsource/spectral
```

Import the fonts in the root layout, then in the site's global CSS:

```css
@import "./tokens.css"; /* the site's own; see below */
@import "../../vendor/dabbleon-styles/web/base.css";
@import "../../vendor/dabbleon-styles/web/components.css"; /* optional */
```

Copy `tokens/tokens.json` to `styles/tokens.json` in the site, and generate the
CSS from it before each dev run and build:

```json
"tokens": "node vendor/dabbleon-styles/scripts/build-tokens.mjs --tokens styles/tokens.json --css src/app/tokens.css",
"predev": "npm run tokens",
"prebuild": "npm run tokens"
```

Add `src/app/tokens.css` to `.gitignore`. A site that doesn't need its own styles
can import `vendor/dabbleon-styles/dist/tokens.css` instead.

To pick up a new generator or base styles, push this repo, then in the site:

```bash
git submodule update --remote vendor/dabbleon-styles
```

Commit the changed `vendor/dabbleon-styles` pointer; that is the version the site
ships. For SwiftUI and Tailwind, see
[`docs/getting-started.md`](docs/getting-started.md).

## The three type roles

| Role | Face | Where it goes |
|---|---|---|
| `display` | Jost SemiBold | Headlines, empty states, onboarding |
| `ui` | Jost Regular | Buttons, labels, nav, form fields |
| `body` | Spectral | Paragraphs, docs, anything read at length |

Roles are the stable part; faces can be swapped inside a role per project without
touching a single call site.

## Rules that matter most

- Never write a raw hex, pixel, or duration value — use a token.
- If no token fits, that's a system decision: change `tokens.json`, log it in
  `docs/decisions.md`. Don't invent a nearby value.
- UI text never below 13px. Jost's counters close up.
- Two weights per family: 400 and 600.
- Semantic tokens (`--fg-primary`, `--surface`) at call sites, never palette
  tokens (`--color-neutral-700`).

## Status

Version 0.2.0 — early and expected to change. Type and structure are settled;
the accent colour, shadows and dark status colors are provisional.
See `docs/decisions.md` for what's open.
