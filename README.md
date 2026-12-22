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
after changing `tokens/tokens.json`, which new drafts can start from. Your
drafts are kept separately and aren't affected. Building needs
[Rust](https://rustup.rs) and Xcode's command line tools; using the app doesn't.

To work on Style Studio itself, `npm run studio` runs it at http://localhost:4400
and picks up code changes as you save. If that is running, the app shows it
instead of starting its own copy.

If the app won't open, its log is `~/Library/Logs/Style Studio.log`.

### Changing something

1. **Click anything** in the preview. It is a copy of the page, so links don't fire
   and the live site is never touched. Arrow keys move between elements too.
2. **Change it** in the toolbar below. Only what that element can change is shown;
   **More options** has the rest. Click a swatch for the color picker, or type the
   color's number. Close with the x or Esc.
3. **Tick it** in the Changes list on the right.
4. **Push to site**, look it over, and click **Push**. By default this opens a pull
   request; a site can be set to go straight to its branch, which goes live. A
   second push before the first is merged joins the same pull request.

**Only this** changes the one element. **Everywhere it's used** changes the shared
style behind it, and says how many places on the page that is. The toolbar goes
back to "only this" each time you select something.

On Phone or Tablet, **Only phones** (or tablets) keeps a change to that size. Phone is
390px wide, tablet 768px and desktop 1280px. The Swift output leaves size changes out.

Edits save as you make them. **Show original** compares with the site. The **⋯** menu
has the rest: every style as a list, a dark preview, saved versions, other drafts,
sites, and what has been pushed.

### Drafts and the library

A **draft** is a complete set of styles for a site. There is one until you want to
try another direction; **All drafts** makes, copies and deletes them.

Drafts live in `~/Library/Application Support/Style Studio/library`, as plain JSON
you can back up or keep in Git. **All drafts** can point the app at a different
folder. Deleted drafts go to the `Deleted` folder there.

### Sites

**Sites** registers a site once: its repo folder, branch, tokens file, and live
address, which is where the pages are copied from. Each site keeps its own
`tokens.json` in its own repo, and that file has to be on the branch before the app
can read it. To change Dabbleon Styles itself, register this repo with the tokens
file `tokens/tokens.json` and the build command `npm run tokens`.

### What a push writes

A change to a shared style only edits `tokens.json`. A change to one element adds
a style under `local` and points that element's line of CSS at it. Elements whose
CSS isn't in the site's repo can only be changed everywhere; the toolbar says so.

If the site changed a style while you were working on it, the push window shows
what it has now before you replace it. A push never touches your checkout or
unsaved work, and never forces. It also writes `tokens.meta.json` beside the
tokens, recording which draft and version each one came from.

### Letting Claude edit

While the app is open, Claude Code can connect to it:

```bash
claude mcp add --transport http style-studio http://localhost:4400/api/mcp
```

For the Claude desktop app, use `node scripts/studio-mcp.mjs` as the command.
Claude works in the window you are looking at: it opens pages, selects elements and
changes them, and you see each step. It can tick changes and open the push window,
but it has no way to push; that is always your click. Undo works on its changes too.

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
