// The token model: reading, resolving, validating and printing tokens.json.
//
// Pure functions, no dependencies and no file access, because two things run
// them: scripts/build-tokens.mjs in Node, and Style Playground in the browser.
// Sharing the CSS printer is what makes the preview identical to what ships.

export const MODES = "com.dabbleon.modes";
export const WORLDS = "com.dabbleon.worlds";
export const APPLE = "com.dabbleon.apple";
export const SIZES_KEY = "com.dabbleon.sizes";
/** On a `local.*` token: the one place in the site's CSS that uses it (decision 0014). */
export const USE = "com.dabbleon.use";

/** The three screen sizes a token can be overridden for. `width` is what the preview draws. */
export const SIZES = {
  phone: { width: 390, media: "(max-width: 767.98px)" },
  tablet: { width: 768, media: "(min-width: 768px) and (max-width: 1279.98px)" },
  desktop: { width: 1280, media: "(min-width: 1280px)" },
};

const ALIAS = /^\{([^{}]+)\}$/;
const isObject = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const isToken = (x) => isObject(x) && "$value" in x;

export const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
export const aliasOf = (value) => (typeof value === "string" ? (value.match(ALIAS)?.[1] ?? null) : null);
export const worldsOf = (tokens) => tokens.$extensions?.[WORLDS] ?? [];

/** Every token as { path, type, token }, in file order. $type inherits from groups. */
export function flatten(tokens) {
  const out = [];
  const walk = (node, path, inherited) => {
    const type = node.$type ?? inherited;
    if (isToken(node)) return void out.push({ path: path.join("."), type, token: node });
    for (const [key, child] of Object.entries(node))
      if (!key.startsWith("$") && isObject(child)) walk(child, [...path, key], type);
  };
  walk(tokens, [], undefined);
  return out;
}

export function getToken(tokens, path) {
  const node = path.split(".").reduce((o, k) => (isObject(o) && Object.hasOwn(o, k) ? o[k] : undefined), tokens);
  return isToken(node) ? node : undefined;
}

/**
 * Which value of a token applies in a mode: "$value", "dark", "<world>" or
 * "<world>:dark". A world only overrides what it names; the rest falls through
 * to the theme, and the theme falls through to $value.
 * @param {any} token
 * @param {{ theme?: string, world?: string | null }} [mode]
 */
export function modeKey(token, { theme = "light", world = null } = {}) {
  const modes = token.$extensions?.[MODES] ?? {};
  const dark = theme === "dark";
  const worldKey = world && (dark ? `${world}:dark` : world);
  if (worldKey && worldKey in modes) return worldKey;
  return dark && "dark" in modes ? "dark" : "$value";
}

/**
 * The value before aliases are followed. A size override replaces exactly the
 * slot it was made in, so a phone override of the light value leaves dark alone.
 * @param {any} token
 * @param {{ theme?: string, world?: string | null, size?: string | null }} [mode]
 */
export function rawValue(token, mode) {
  const key = modeKey(token, mode);
  const sized = mode?.size && token.$extensions?.[SIZES_KEY]?.[mode.size];
  if (sized && key in sized) return sized[key];
  return key === "$value" ? token.$value : token.$extensions[MODES][key];
}

/** Follows aliases to a literal. `path` is where the literal lives, `chain` every token visited. */
export function resolve(tokens, path, mode) {
  const chain = [];
  let at = path;
  for (;;) {
    if (chain.includes(at)) throw new Error(`Alias loop: ${[...chain, at].join(" → ")}`);
    chain.push(at);
    const token = getToken(tokens, at);
    if (!token) throw new Error(`${chain.at(-2) ?? "?"} points at "${at}", which does not exist`);
    const value = rawValue(token, mode);
    const next = aliasOf(value);
    if (!next) return { value, path: at, chain };
    at = next;
  }
}

/** Sizes this token has an override for, in any mode. */
export const sizesOf = (token) => Object.keys(token.$extensions?.[SIZES_KEY] ?? {});

/**
 * A copy of `tokens` with one value replaced. `key` is a modeKey(); `size` makes it an override.
 * @param {any} tokens
 * @param {string} path
 * @param {string} key
 * @param {any} value
 * @param {string | null} [size]
 */
export function withValue(tokens, path, key, value, size = null) {
  const copy = structuredClone(tokens);
  const token = getToken(copy, path);
  if (!token) throw new Error(`No token at ${path}`);
  if (size) (((token.$extensions ??= {})[SIZES_KEY] ??= {})[size] ??= {})[key] = value;
  else if (key === "$value") token.$value = value;
  else ((token.$extensions ??= {})[MODES] ??= {})[key] = value;
  return copy;
}

/** A copy of `tokens` where one mode of a token falls back to its main value at `size`. */
export function withoutOverride(tokens, path, key, size) {
  const copy = structuredClone(tokens);
  const token = getToken(copy, path);
  const sizes = token?.$extensions?.[SIZES_KEY];
  if (!sizes?.[size]) return copy;
  delete sizes[size][key];
  if (!Object.keys(sizes[size]).length) delete sizes[size];
  if (!Object.keys(sizes).length) delete token.$extensions[SIZES_KEY];
  if (!Object.keys(token.$extensions).length) delete token.$extensions;
  return copy;
}

/** Every combination a token can be read in. */
export function allModes(tokens, sizes = [null, ...Object.keys(SIZES)]) {
  return [null, ...worldsOf(tokens)].flatMap((world) => ["light", "dark"].flatMap((theme) => sizes.map((size) => ({ theme, world, size }))));
}

/* ───────────────────────────── Validation ───────────────────────────── */

const HEX = /^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/;
const DIMENSION = /^-?\d+(\.\d+)?(px|em|rem|ch)$/;
const finite = (x) => typeof x === "number" && Number.isFinite(x);

const VALID = {
  color: (v) => typeof v === "string" && HEX.test(v),
  dimension: (v) => typeof v === "string" && DIMENSION.test(v),
  duration: (v) => typeof v === "string" && /^\d+ms$/.test(v),
  number: finite,
  fontWeight: (v) => v === 400 || v === 600, // two weights per family — CLAUDE.md rule 5
  fontFamily: (v) => Array.isArray(v) && v.length > 0 && v.every((f) => typeof f === "string" && /^[\w -]+$/.test(f)),
  cubicBezier: (v) => Array.isArray(v) && v.length === 4 && v.every(finite),
  shadow: (v) => isObject(v) && VALID.color(v.color) && ["offsetX", "offsetY", "blur", "spread"].every((k) => VALID.dimension(v[k])),
};

/** Returns a list of problems; empty means the file is safe to generate from. */
export function validate(tokens) {
  const problems = [];
  const all = flatten(tokens);
  const types = new Map(all.map((t) => [t.path, t.type]));
  const worlds = worldsOf(tokens);
  const keys = new Set(["dark", ...worlds.flatMap((w) => [w, `${w}:dark`])]);

  for (const { path, type, token } of all) {
    if (!/^[\w.-]+$/.test(path)) problems.push(`${path}: names may only use letters, digits, - and _`);
    if (!VALID[type]) { problems.push(`${path}: unknown $type "${type}"`); continue; }
    const modes = token.$extensions?.[MODES] ?? {};
    const slots = [["$value", token.$value], ...Object.entries(modes)];
    const named = slots.map(([key, value]) => ({ key, value, at: key === "$value" ? path : `${path} (${key})` }));
    for (const [size, overrides] of Object.entries(token.$extensions?.[SIZES_KEY] ?? {})) {
      if (!Object.hasOwn(SIZES, size)) problems.push(`${path}: unknown size "${size}"`);
      for (const [key, value] of Object.entries(overrides)) {
        if (!slots.some(([slot]) => slot === key)) problems.push(`${path} (${size}): overrides "${key}", which this token has no value for`);
        named.push({ key, value, at: `${path} (${size}${key === "$value" ? "" : `, ${key}`})` });
      }
    }
    for (const { key, value, at } of named) {
      if (key !== "$value" && !keys.has(key)) problems.push(`${at}: unknown mode`);
      const target = aliasOf(value);
      if (target) {
        if (!types.has(target)) problems.push(`${at}: points at "${target}", which does not exist`);
        else if (types.get(target) !== type) problems.push(`${at}: is a ${type} but "${target}" is a ${types.get(target)}`);
      } else if (!VALID[type](value)) problems.push(`${at}: ${JSON.stringify(value)} is not a valid ${type}`);
    }
  }
  if (problems.length) return problems;

  // Loops can exist at one size only, but only where something is overridden there.
  const sizes = Object.keys(SIZES).filter((size) => all.some((t) => sizesOf(t.token).includes(size)));
  for (const mode of allModes(tokens, [null, ...sizes]))
    for (const { path } of all) {
      try { resolve(tokens, path, mode); }
      catch (e) { if (!problems.includes(e.message)) problems.push(e.message); }
    }
  return problems;
}

/* ──────────────────────────────── CSS ──────────────────────────────── */

const CSS_PREFIX = { palette: "color", typeScale: "text", lineHeight: "leading", letterSpacing: "tracking", borderWidth: "border" };

/** "color.fgPrimary" → "--fg-primary", "palette.neutral.500" → "--color-neutral-500" */
export function cssName(path) {
  const [group, ...rest] = path.split(".");
  if (group === "color" || group === "constraint") return `--${rest.map(kebab).join("-")}`;
  if (group === "font" && rest[1] === "family") return `--font-${rest[0]}`;
  return `--${[CSS_PREFIX[group] ?? group, ...rest].map(kebab).join("-")}`;
}

// Names CSS defines, plus the two faces the existing stacks leave unquoted.
const UNQUOTED = new Set(["system-ui", "sans-serif", "serif", "monospace", "ui-monospace", "ui-sans-serif", "ui-serif", "Georgia", "Menlo"]);

function cssValue(tokens, path, type, mode) {
  const { value, path: source } = resolve(tokens, path, mode);
  if (type === "fontFamily") return value.map((f) => (UNQUOTED.has(f) ? f : `"${f}"`)).join(", ");
  if (type === "cubicBezier") return `cubic-bezier(${value.join(", ")})`;
  if (type === "shadow") return `${value.offsetX} ${value.offsetY} ${value.blur} ${value.spread} ${value.color}`;
  // Text and spacing scale with the reader's font size; radii and borders don't.
  const scales = /^(typeScale|space|type)\.|\.fontSize$/.test(source);
  if (type === "dimension" && scales && value.endsWith("px")) return `${parseFloat(value) / 16}rem`;
  return String(value);
}

const SECTIONS = [
  ["Typography — families", ["font"]],
  ["Typography — scale", ["typeScale"]],
  ["Typography — line height & tracking", ["lineHeight", "letterSpacing"]],
  ["Spacing", ["space"]],
  ["Radius & borders", ["radius", "borderWidth"]],
  ["Palette", ["palette"]],
  ["Motion", ["motion"]],
  ["Constraints", ["constraint"]],
  ["Semantic — light (default)", ["color"]],
  ["Shadow", ["shadow"]],
  ["Text roles", ["type"]],
  ["Components", ["button", "card", "input", "nav", "badge"]],
  ["Single elements", ["local"]],
];

export function toCss(tokens) {
  const all = flatten(tokens);
  const groupOf = (t) => t.path.split(".")[0];
  const known = new Set(SECTIONS.flatMap(([, groups]) => groups));
  const sections = [...SECTIONS, ["Other", [...new Set(all.map(groupOf))].filter((g) => !known.has(g))]];
  const line = (t, mode) => `  ${cssName(t.path)}: ${cssValue(tokens, t.path, t.type, mode)};`;
  const block = (selector, list, mode, indent = "") =>
    [`${selector} {`, ...list.map((t) => line(t, mode)), "}"].map((l) => indent + l).join("\n");

  const worldNames = worldsOf(tokens);
  const inWorld = (t, world) => [world, `${world}:dark`].some((key) => key in (t.token.$extensions?.[MODES] ?? {}));

  // The dark, forced-dark and world blocks for a set of tokens. Used once for
  // the main values and once per size that overrides anything.
  const themed = (inDark, worldList, size) => {
    const light = { theme: "light", size };
    const dark = { theme: "dark", size };
    // The guard lets an explicit data-theme="light" beat the OS — decision 0008.
    const out = ["@media (prefers-color-scheme: dark) {", block(':root:not([data-theme="light"])', inDark, dark, "  "), "}\n", block('[data-theme="dark"]', inDark, dark)];

    // Worlds — decision 0007. A world restates the roles it overrides and
    // everything that reaches those roles through an alias.
    const worlds = worldNames.map((world) => ({ world, list: worldList(world) })).filter((w) => !size || w.list.length);
    if (worlds.length) {
      out.push("\n/* Worlds */", ...worlds.map(({ world, list }) => block(`[data-world="${world}"]`, list, { ...light, world })));
      out.push("\n@media (prefers-color-scheme: dark) {");
      for (const { world, list } of worlds) {
        const guard = ':not([data-theme="light"])';
        out.push(block(`:root${guard} [data-world="${world}"]${guard},\n  :root[data-world="${world}"]${guard}`, list, { ...dark, world }, "  "));
      }
      out.push("}\n");
      for (const { world, list } of worlds)
        for (const selector of [`[data-theme="dark"] [data-world="${world}"]`, `[data-world="${world}"][data-theme="dark"]`])
          out.push(block(selector, list, { ...dark, world }));
    }
    return out;
  };
  const reaches = (t, world, sizes) => ["light", "dark"].some((theme) => sizes.some((size) =>
    resolve(tokens, t.path, { theme, world, size }).chain.some((p) => inWorld({ token: getToken(tokens, p) }, world))));

  const light = { theme: "light" };
  const out = [
    "/* GENERATED FILE — do not edit.\n   Source: tokens/tokens.json — regenerate with `node scripts/build-tokens.mjs` */\n",
    ":root {",
  ];
  for (const [title, groups] of sections) {
    const list = groups.flatMap((g) => all.filter((t) => groupOf(t) === g));
    if (list.length) out.push(`\n  /* ${title} */`, ...list.map((t) => line(t, light)));
  }
  out.push("}\n");

  // Every colour role, plus anything else that ends up different in the dark.
  // Values are resolved rather than var() references: a var() is substituted
  // where it is declared, so a component token on :root would keep the root's
  // colour inside a nested theme or world.
  const inDark = all.filter((t) => groupOf(t) === "color" || line(t, light) !== line(t, { theme: "dark" }));
  out.push(...themed(inDark, (world) => all.filter((t) => reaches(t, world, [null])), null));

  // Size overrides come last. Media queries add no weight of their own, so a
  // token that differs at a size is restated in every theme and world there;
  // otherwise its light value would beat the dark one set above.
  for (const [size, { media }] of Object.entries(SIZES)) {
    if (!all.some((t) => sizesOf(t.token).includes(size))) continue;
    const list = all.filter((t) => allModes(tokens, [null]).some((mode) => line(t, mode) !== line(t, { ...mode, size })));
    if (!list.length) continue;
    const rules = [block(":root", list, { ...light, size }), ...themed(list, (world) => list.filter((t) => reaches(t, world, [null, size])), size)];
    out.push(`\n/* Only on ${size} */`, `@media ${media} {`, rules.join("\n").replace(/^(?=.)/gm, "  "), "}");
  }
  return out.join("\n") + "\n";
}

/* ─────────────────────────────── Swift ─────────────────────────────── */

const swiftIdent = (s) => (/^[0-9]/.test(s) ? "s" + s.replace(/[^a-zA-Z0-9]/g, "") : s);
const capital = (s) => s[0].toUpperCase() + s.slice(1);

/** Size overrides are left out: SwiftUI has no phone/tablet/desktop media query to hang them on. */
export function toSwift(tokens) {
  const all = flatten(tokens);
  const light = { theme: "light" };
  const dark = { theme: "dark" };
  const under = (group) => all.filter((t) => t.path.startsWith(`${group}.`)).map((t) => ({ ...t, keys: t.path.split(".").slice(1) }));
  const at = (path, mode = light) => resolve(tokens, path, mode).value;
  const num = (path) => parseFloat(at(path));

  const colour = (path) => {
    const [l, d] = [at(path, light), at(path, dark)];
    return `Color(light: "${l}", dark: "${d}")`;
  };
  const shadow = (path) => {
    const s = at(path);
    // CSS blur is twice the radius SwiftUI's .shadow() expects.
    return `ShadowStyle(color: Color(hex: "${s.color}"), radius: ${parseFloat(s.blur) / 2}, x: ${parseFloat(s.offsetX)}, y: ${parseFloat(s.offsetY)})`;
  };
  const appleFamily = (path) => {
    const source = resolve(tokens, path, light);
    return getToken(tokens, source.path).$extensions?.[APPLE] ?? source.value[0];
  };
  const literal = ({ path, type }) =>
    ({
      color: () => `= ${colour(path)}`,
      shadow: () => `= ${shadow(path)}`,
      fontFamily: () => `= "${appleFamily(path)}"`,
      fontWeight: () => `: SwiftUI.Font.Weight = .${at(path) === 600 ? "semibold" : "regular"}`,
    })[type]?.() ?? `: CGFloat = ${num(path)}`;
  const decl = (name, value, depth = 2) => `${"    ".repeat(depth)}public static let ${name}${value.startsWith(":") ? "" : " "}${value}`;

  const out = [
    "// GENERATED FILE — do not edit.\n// Source: tokens/tokens.json — regenerate with `node scripts/build-tokens.mjs`\n",
    "import SwiftUI\n",
    "public enum DS {\n",
  ];
  const section = (mark, name, lines) => out.push(`    // MARK: - ${mark}`, `    public enum ${name} {`, ...lines, "    }\n");
  const cg = (group, name = swiftIdent) => under(group).map((t) => decl(name(t.keys[0]), `: CGFloat = ${num(t.path)}`));

  section("Type scale", "TextSize", cg("typeScale"));
  section("Line height multipliers", "Leading", cg("lineHeight"));
  section("Spacing", "Space", cg("space", (k) => `s${k}`));
  section("Radius", "Radius", cg("radius"));
  section("Constraints", "Constraint", under("constraint").filter((t) => t.token.$value.endsWith("px")).map((t) => decl(t.keys[0], `: CGFloat = ${num(t.path)}`)));
  section("Motion (seconds)", "Motion", under("motion").filter((t) => t.type === "duration").map((t) => decl(t.keys[0], `: Double = ${num(t.path) / 1000}`)));
  section("Palette", "Palette", under("palette").map((t) => decl(t.keys.join(""), `= Color(hex: "${at(t.path)}")`)));
  section("Semantic colors (adaptive)", "Semantic", under("color").map((t) => decl(t.keys[0], `= ${colour(t.path)}`)));
  section("Border widths", "BorderWidth", cg("borderWidth"));

  out.push(
    "    // MARK: - Shadow",
    "    public struct ShadowStyle: Sendable {",
    "        public let color: Color",
    "        public let radius: CGFloat",
    "        public let x: CGFloat",
    "        public let y: CGFloat",
    "    }\n",
  );
  section("Shadow scale", "Shadow", under("shadow").map((t) => decl(t.keys[0], `= ${shadow(t.path)}`)));
  section("Font families", "FontFamily", under("font").filter((t) => t.type === "fontFamily").map((t) => decl(t.keys[0], `= "${appleFamily(t.path)}"`)));

  const nested = (group, depth) => {
    const lines = [];
    let open = null;
    for (const t of under(group)) {
      const parent = t.keys.length > 1 ? t.keys[0] : null;
      if (parent !== open) {
        if (open) lines.push(`${"    ".repeat(depth)}}`);
        if (parent) lines.push(`${"    ".repeat(depth)}public enum ${capital(parent)} {`);
        open = parent;
      }
      // Tracking is stored in em; SwiftUI wants points at the role's own size.
      const isTracking = group === "type" && t.keys[1] === "letterSpacing";
      const value = isTracking && at(t.path).endsWith("em")
        ? `: CGFloat = ${+(num(t.path) * num(`type.${parent}.size`)).toFixed(3)}`
        : literal(t);
      lines.push(decl(t.keys.at(-1), value, parent ? depth + 1 : depth));
    }
    if (open) lines.push(`${"    ".repeat(depth)}}`);
    return lines;
  };
  section("Text roles", "TypeRole", nested("type", 2));
  section("Components", "Component", ["button", "card", "input", "nav", "badge"].filter((g) => under(g).length).flatMap((g) => [`        public enum ${capital(g)} {`, ...nested(g, 3), "        }"]));

  out[out.length - 1] = "    }";
  out.push("}");
  return out.join("\n") + "\n";
}

/* ───────────────────────────── TypeScript ───────────────────────────── */

export function toTs(tokens) {
  const all = flatten(tokens);
  const table = (mode) =>
    all.map((t) => `    ${JSON.stringify(t.path)}: ${JSON.stringify(cssValue(tokens, t.path, t.type, mode))},`).join("\n");
  return `// GENERATED FILE — do not edit.
// Source: tokens/tokens.json — regenerate with \`node scripts/build-tokens.mjs\`

/** Token name → CSS variable reference, for inline styles: style={{ color: vars["color.accent"] }} */
export const vars = {
${all.map((t) => `  ${JSON.stringify(t.path)}: "var(${cssName(t.path)})",`).join("\n")}
} as const;

export type TokenName = keyof typeof vars;

/** Resolved values, for places CSS variables can't reach (canvas, email, OG images). */
export const values: Record<"light" | "dark", Record<TokenName, string>> = {
  light: {
${table({ theme: "light" })}
  },
  dark: {
${table({ theme: "dark" })}
  },
};
`;
}

/** Every generated file, keyed by path from the repo root. */
export function outputs(tokens) {
  const css = toCss(tokens);
  return {
    "dist/tokens.css": css,
    "dist/tokens.ts": toTs(tokens),
    "web/tokens.css": css, // the path existing sites import; same content as dist/
    "apple/DesignTokens.swift": toSwift(tokens),
  };
}

export const serialize = (tokens) => JSON.stringify(tokens, null, 2) + "\n";
