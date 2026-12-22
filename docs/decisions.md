# Decisions

A running log. Each entry records what was decided, why, and what would make it
worth revisiting. The point is to stop re-litigating settled questions and to
make the unsettled ones visible.

---

## 0001 — Jost + Spectral as the type pairing
**Date:** 2026-08 · **Status:** adopted

Jost for display and UI, Spectral for body.

**Why:** The brief was "rounder than Helvetica, pointier, more personality but
refined." Jost is the sharpest geometric on Google Fonts — Futura lineage,
circular bowls, needle apexes. Spectral is the closest metric match to it among
serifs that survive small sizes: x-height 0.450 against Jost's 0.460, extender
span 0.980 against 1.000. Measured from the font files, not estimated.

**Rejected:** Faustina (x-height 0.494, span 0.864 — reads larger and denser than
Jost, needs opposing corrections). Bodoni Moda is an exact metric match and shares
Jost's rationalist ancestry, but its hairlines fail below ~16px, so it is display-
only and was not worth a third face at this stage.

**Revisit if:** dense UI at 13px proves uncomfortable in real screens. The fallback
is Inter for the `ui` role only, keeping Jost for `display`.

---

## 0002 — Layered system, not per-project style guides
**Date:** 2026-08 · **Status:** adopted

One core token set, thin platform adapters (web CSS, Apple Swift), minimal
per-project overrides.

**Why:** Per-project guides drift into several half-maintained systems. The core
holds the decisions that make work recognisable; the adapters hold only the
platform translation.

**Revisit if:** a project genuinely needs a different visual identity — at which
point it gets its own accent and display face, still through the same roles.

---

## 0003 — Tokens as JSON, generated to CSS and Swift
**Date:** 2026-08 · **Status:** adopted

`tokens/tokens.json` is the source of truth. `scripts/build-tokens.mjs` (zero
dependencies, plain Node) emits `web/tokens.css` and `apple/DesignTokens.swift`.

**Why:** Two platforms drifting apart is the standard failure. Generating both
from one file makes drift impossible rather than merely discouraged. No build
tooling to maintain, which matches the low-overhead preference.

**Revisit if:** a third platform appears, or if Style Dictionary's extra features
start earning their dependency cost. They don't yet.

---

## 0004 — Fonts fetched, not vendored
**Date:** 2026-08 · **Status:** adopted

`scripts/fetch-fonts.sh` downloads the OFL files and licences from upstream;
`fonts/` is gitignored.

**Why:** Keeps the repo text-only and diffable, and pulls the licence files
alongside the fonts automatically, which OFL redistribution requires.

**Revisit if:** upstream paths churn enough to make the script fragile. Vendoring
the files with their `OFL.txt` is a perfectly legal alternative.

---

## 0005 — Accent colour is provisional
**Date:** 2026-08 · **Status:** open

`color.accent.500` is a warm ochre `#8C5921`, chosen to sit well with the type
rather than from any brand decision.

**Open question:** whether Artist Laser, Dabbleon, and client work share one
accent or diverge. Everything routes through the semantic layer, so changing it
is one edit in `tokens.json`.

---

## 0006 — Inverse surface tokens
**Date:** 2026-08 · **Status:** adopted

Add a surface that is deliberately the opposite weight to the page, plus the
foreground tokens that go on it.

```
semantic.light.surfaceInverse    color.neutral.950   #0F0E0B
semantic.light.fgOnInverse       color.neutral.0     #FFFFFF
semantic.light.fgOnInverseMuted  color.neutral.400   #A9A8A1
semantic.light.borderOnInverse   color.neutral.700   #3D3C37

semantic.dark.surfaceInverse     color.neutral.800   #272621
semantic.dark.fgOnInverse        color.neutral.100   #F2F2EF
semantic.dark.fgOnInverseMuted   color.neutral.400   #A9A8A1
semantic.dark.borderOnInverse    color.neutral.600   #575650
```

**Why:** The Artist Laser page opens on a near-black band behind the logo, and
the podcast and artwork pages will want the same device. There is no token for
it. Building that band today means reaching for `--color-neutral-950` at the
call site, which the hard rules forbid — palette tokens exist to feed the
semantic layer, not to be used directly — and it produces a band that does not
adapt to theme at all.

**Why it lifts rather than inverts in dark mode:** a true inversion would make
the band light-on-dark, which turns a quiet accent into the loudest element on
the page. Lifting to `neutral.800` keeps the band reading as a distinct panel
against the `neutral.950` page while staying in the same key. The token means
"deliberately weighted against the page", not "flipped".

**Contrast, measured:**

| Theme | Surface | Foreground | Ratio | Muted | Ratio |
|---|---|---|---|---|---|
| light | `#0F0E0B` | `#FFFFFF` | 19.30 | `#A9A8A1` | 8.09 |
| dark | `#272621` | `#F2F2EF` | 13.51 | `#A9A8A1` | 6.35 |

All above the 4.5 AA threshold for body text, so the muted token is safe for
eyebrows and secondary lines rather than decorative only.

**Revisit if:** a third weight is needed between `surface` and `surfaceInverse`.
That would be a `surfaceRaised`, not a change here.

---

## 0007 — Per-world accent, starting with Artist Laser
**Date:** 2026-08 · **Status:** adopted

Add a second accent ramp and a mechanism for selecting it per world, rather than
changing the shared accent.

```
color.accentLaser.50   #FDF7F7      500  #BB2F2F   <- light accent
color.accentLaser.100  #F9E9E9      600  #A12828
color.accentLaser.200  #F4D4D4      700  #882222
color.accentLaser.300  #E59999  <-  800  #6D1B1B
color.accentLaser.400  #D75D5D      900  #561515
                       dark accent
```

Selected by scope, so nothing at a call site changes:

```css
[data-world="artist-laser"] {
  --accent:        var(--color-accent-laser-500);
  --accent-hover:  var(--color-accent-laser-600);
  --accent-subtle: var(--color-accent-laser-50);
  --focus-ring:    var(--color-accent-laser-400);
}
```

**Why:** 0002 anticipated this — "a project genuinely needs a different visual
identity, at which point it gets its own accent and display face, still through
the same roles." Artist Laser is that project. Its logo is black with a red
mark, and the ochre accent actively fights it. 0005 left open whether the worlds
share one accent; this proposes they do not, while keeping one system.

**Where the red came from:** sampled from the logo file, not chosen. The mark is
a flat `#FF6060` across 4,629 pixels — a real brand value rather than
anti-aliasing. That colour is too light to carry text: 3.0 against white, below
the 4.5 AA threshold. So it sets the hue, and the ramp is built around it.

**How the ramp was built:** the two steps the semantic layer actually uses were
solved to match the ochre's contrast exactly, so the mapping stays identical and
nothing downstream has to special-case a world.

| Step | Hex | On white | On `#0F0E0B` | |
|---|---|---|---|---|
| 300 | `#E59999` | 2.25 | **8.59** | dark accent — ochre's is 8.56 |
| 400 | `#D75D5D` | 3.74 | 5.16 | focus ring |
| 500 | `#BB2F2F` | **5.90** | 3.27 | light accent — ochre's is 5.89 |
| 600 | `#A12828` | 7.37 | 2.62 | hover |

**Rejected:** using the sampled `#FF6060` directly as `accentLaser.500`. It fails
AA on white, so every link and button in that world would have been below
threshold from day one.

**As built:** `worlds` is a section in `tokens.json`, so a world is data rather
than hand-written CSS. `build-tokens.mjs` emits the `[data-world]` block once per
theme scope, meaning a world tracks light and dark like everything else. Verified
in the browser: `--accent` resolves to `#8C5921` outside the world and `#BB2F2F`
inside it, and the measured contrast matches the table above exactly — 8.59:1 for
the accent on the dark ground, 13.51:1 for hero text on the inverse band.

The selector is an attribute rather than a class: it reads better in devtools and
cannot collide with a utility class.

**Revisit if:** a third world needs an accent. Two ramps is a pair; four is a
system that should probably generate ramps from a single hue input instead.

---

## 0008 — Page gradient, and explicit light beats the OS
**Date:** 2026-08 · **Status:** adopted

Two palette entries and a semantic pair for a vertical page gradient:

```
color.pageGradient.from  #F2F1F1      semantic.light.bgGradientFrom
color.pageGradient.to    #DAD9D9      semantic.light.bgGradientTo
```

Plus a one-line change in `build-tokens.mjs`: the dark media query now emits
`:root:not([data-theme="light"])` rather than a bare `:root`.

**Why the gradient is its own palette group:** both stops are pure neutral greys
— R, G and B within one step of each other. Every existing neutral is warm, with
a slight olive bias; `#F2F2EF` has more green than blue on purpose. Folding
these into `color.neutral` would put two off-key values in the middle of a ramp
that is deliberately consistent, and the nearest existing step to `#DAD9D9` is
15 units away, so it is not a near-duplicate either. They are specified values
from Trent, not derived ones.

**Why the media query needed guarding:** a bare `:root` inside
`@media (prefers-color-scheme: dark)` has the same specificity as the `:root`
that defines the light theme, and it comes later in the file, so it wins on
source order. That made `data-theme="light"` inert — a project could not opt out
of following the OS. With the guard, an explicit choice wins in both directions,
which is what the three-state pattern requires: OS-follows-by-default, plus a
stamped choice that overrides it either way.

**Dark values are still emitted** (`neutral.900` → `neutral.950`), so the token
set stays symmetric for other projects on this system. dabbleon.com pins light
at the document level; that is a per-project decision, not a system one.

**Revisit if:** a project wants a theme toggle rather than a pin. The tokens
already support it — only a control and a persistence choice are missing.

---

## 0009 — tokens.json is the source of truth, edited in Style Playground
**Date:** 2026-12 · **Status:** adopted

`tokens/tokens.json` is where styles are decided. Style Playground
(`npm run playground`) edits it visually and runs the generator on save. Figma is
out of the loop.

**Why:** designing in Figma and syncing down took too many steps, and things
drifted. The playground shows changes on real components through the same code
that prints the shipped CSS, so there is nothing to sync.

**Replaces:** the Figma sync drafted on the `figma-sync` branch, which was also
numbered 0009 and never merged. On 2026-12-21 all of the Figma library's
variables were compared with `tokens.json` and matched, so no Figma edits were
lost.

**Revisit if:** mockups in Figma become common enough to want a one-way export.
Figma never writes back.

---

## 0010 — W3C token format, with text roles, shadows and component tokens
**Date:** 2026-12 · **Status:** adopted; values marked below are provisional

`tokens.json` moves to the W3C design-token shape (`$value`, `$type`, `{alias}`).
Raw colors are now `palette.*` and roles are `color.*`, so `{color.accent}` means
the role. No existing CSS variable or Swift name changed, and no value changed.

- Dimensions and colors are plain strings (`"4px"`, `"#8C5921"`), not the
  spec's newer object form, because they are easier to read and diff by hand.
- The format has no standard for modes, so dark and world values live in
  `$extensions["com.dabbleon.modes"]`.

**Added:** text roles (`type.*`), `shadow.*`, `color.brand`, status roles, and
`button`, `card` and `input` tokens. `base.css` now reads the text roles and the
secondary button; its result is unchanged.

**Provisional, chosen to have a starting point:**

- `color.brand` points at `color.accent`.
- `shadow.sm/md/lg`. Cards point at `shadow.none`; borders still come first.
- Dark status colors: `#7DB383`, `#D2A567`, `#E08B7D`, `#86AFCF`, all above 6.9:1
  on the dark surface. The light ones measured 2.7 to 3.1:1 there, except warning.
- `color.warning` in light is the existing `#B9803A`, 3.4:1 on white. Below AA
  for text; not changed here.

---

## 0011 — A world inside a light-pinned page stays light
**Date:** 2026-12 · **Status:** adopted

0008 let `data-theme="light"` beat the OS, but only for the element carrying it.
A `[data-world]` nested in a pinned page still took the dark accent on a dark OS.
On dabbleon.com that put the dark-mode pink on the light Artist Laser page. The
selector now checks the root as well.

---

## 0012 — Style Studio: experiments, and a tokens file per site
**Date:** 2026-12 · **Status:** adopted

Style Playground becomes Style Studio. It edits experiments kept outside any
repo, and pushes chosen elements to a site. This changes two parts of 0009: the
app no longer saves straight to `tokens/tokens.json`, and a site may keep its own
`styles/tokens.json`, which then decides that site's values. This repo still owns
the token names, the generator and the base styles.

- **Size overrides** live in `$extensions["com.dabbleon.sizes"]`. Phone is up to
  767px, tablet 768 to 1279px, desktop from 1280px. Swift ignores them.
- **Pushing is a person's click.** Claude can prepare a push but not send one.
- **`tokens.meta.json`** records where each pushed token came from. A commit can't
  contain its own hash, so it holds a push id that also appears in the commit.

**Added:** `nav.*` and `badge.*` tokens, with `.ds-nav` and `.ds-badge`, so both
can be styled and pushed on their own. They point at existing base tokens; the
values are a starting point.

**Revisit if:** sites drift so far apart that sharing token names stops helping.

---

## 0013 — Style Studio ships as a Mac app
**Date:** 2026-12 · **Status:** adopted

`npm run app` builds Style Studio.app with Tauri. It carries the built server and
its own copy of Node, so opening it needs no terminal and no checkout of this repo.

- **The window has no special powers.** The page can't call into the Mac side;
  Git, files and pushes still go through the server's own checks.
- **The server stops with the app**, even after a force quit. It keeps port 4400,
  because that is the address Claude connects to.
- **Signed for this Mac only.** Giving it to someone else would need an Apple
  developer certificate and notarization.

**Revisit if:** anyone else needs the app, or it should update itself.

---

## 0014 — Style Studio: change what you click
**Date:** 2026-12 · **Status:** adopted

The first version was organized by token, so changing a heading meant knowing
which token it used. Now you click the thing itself on a copy of the page, and the
tools for it appear below. The token list is still there, behind the ⋯ menu.

- **`local.*` tokens** hold a style that belongs to one element. They exist only in
  a site's own `tokens.json`, never in this repo's. `$extensions["com.dabbleon.use"]`
  records the file, rule and property that uses each one. Pushing one also edits
  that line of the site's CSS, so there is still no raw value at a call site.
- **"Only this" is the default**, and every other choice says how far it reaches.
  Otherwise a shared style gets changed site-wide by accident.
- **The preview is a copy with its scripts removed.** Clicks select instead of
  following links, and nothing on the live site can change.
- **Claude uses the same window**, through the same selection and tools. It can open
  the push window but not push (0012 still holds).

This replaces the Split and Flip views and the prepared push from 0012.

**Revisit if:** a site collects many `local.*` styles that say the same thing. That is
a sign a shared token is missing.
