// Elements: named slices of a token file, and moving them between files.
//
// Pure functions like tokens.mjs. A partial push to a site and "take A's
// buttons into B" are the same operation, so both go through here.

import { MODES, SIZES_KEY, aliasOf, allModes, flatten, getToken, resolve, worldsOf } from "./tokens.mjs";

/** Each token belongs to exactly one element, by its top-level group. */
export const ELEMENTS = [
  { id: "buttons", name: "Buttons", groups: ["button"] },
  { id: "cards", name: "Cards", groups: ["card"] },
  { id: "inputs", name: "Inputs and forms", groups: ["input"] },
  { id: "nav", name: "Nav", groups: ["nav"] },
  { id: "badges", name: "Badges", groups: ["badge"] },
  { id: "typography", name: "Typography", groups: ["type", "font", "typeScale", "lineHeight", "letterSpacing"] },
  { id: "colors", name: "Colors", groups: ["color", "palette"] },
  { id: "spacing", name: "Spacing", groups: ["space"] },
  { id: "shape", name: "Radius and borders", groups: ["radius", "borderWidth"] },
  { id: "shadows", name: "Shadows", groups: ["shadow"] },
  { id: "motion", name: "Motion and limits", groups: ["motion", "constraint"] },
  { id: "local", name: "Single elements", groups: ["local"] },
];

export const elementOf = (path) => {
  const group = path.split(".")[0];
  return ELEMENTS.find((e) => e.groups.includes(group))?.id ?? group;
};
export const elementName = (id) => ELEMENTS.find((e) => e.id === id)?.name ?? id;

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Every alias a token holds, across its modes and size overrides. */
export function aliasesOf(token) {
  const values = [token.$value, ...Object.values(token.$extensions?.[MODES] ?? {}), ...Object.values(token.$extensions?.[SIZES_KEY] ?? {}).flatMap(Object.values)];
  return [...new Set(values.map(aliasOf).filter(Boolean))];
}

/** What a token comes out as in every mode and size, as one comparable string. */
export function fingerprint(tokens, path, modes) {
  return JSON.stringify(modes.map((mode) => resolve(tokens, path, mode).value));
}

const typeAt = (tokens, path) => flatten(tokens).find((t) => t.path === path)?.type;

/** Puts a token into `target` (in place), keeping its type and dropping worlds the target doesn't have. */
export function put(target, path, token, type) {
  const copy = structuredClone(token);
  delete copy.$type;
  const worlds = new Set(["dark", "$value", ...worldsOf(target).flatMap((w) => [w, `${w}:dark`])]);
  const ext = copy.$extensions;
  const prune = (slots) => { for (const key of Object.keys(slots)) if (!worlds.has(key)) delete slots[key]; return Object.keys(slots).length; };
  if (ext?.[MODES] && !prune(ext[MODES])) delete ext[MODES];
  if (ext?.[SIZES_KEY]) {
    for (const size of Object.keys(ext[SIZES_KEY])) if (!prune(ext[SIZES_KEY][size])) delete ext[SIZES_KEY][size];
    if (!Object.keys(ext[SIZES_KEY]).length) delete ext[SIZES_KEY];
  }
  if (ext && !Object.keys(ext).length) delete copy.$extensions;

  const keys = path.split(".");
  let node = target;
  let inherited = target.$type;
  for (const key of keys.slice(0, -1)) {
    node = node[key] ??= {};
    inherited = node.$type ?? inherited;
  }
  // Written first, the way the rest of the file reads.
  node[keys.at(-1)] = inherited === type && !token.$type ? copy : { $type: type, ...copy };
}

/** A copy of `tokens` with whole tokens replaced; a null `token` removes it. */
export function applyChanges(tokens, changes) {
  const next = structuredClone(tokens);
  for (const { path, type, token } of changes) {
    if (token) { put(next, path, token, type); continue; }
    const keys = path.split(".");
    // Then any group left with nothing in it, so removing undoes adding exactly.
    for (let depth = keys.length - 1; depth >= 0; depth--) {
      const parent = keys.slice(0, depth).reduce((o, k) => o?.[k], next);
      if (!parent) continue;
      if (depth < keys.length - 1 && Object.keys(parent[keys[depth]] ?? {}).length) break;
      delete parent[keys[depth]];
    }
  }
  return next;
}

/** What turns `before` into `after`, as { path, type, before, after }. */
export function changesBetween(before, after) {
  const a = new Map(flatten(before).map((t) => [t.path, t]));
  const b = new Map(flatten(after).map((t) => [t.path, t]));
  return [...new Set([...a.keys(), ...b.keys()])]
    .filter((path) => !same(a.get(path)?.token, b.get(path)?.token))
    .map((path) => ({ path, type: (b.get(path) ?? a.get(path)).type, before: a.get(path)?.token ?? null, after: b.get(path)?.token ?? null }));
}

/** `path` and everything it points at, followed through `tokens`. */
function closure(tokens, path, seen = new Set()) {
  if (seen.has(path)) return seen;
  seen.add(path);
  const token = getToken(tokens, path);
  if (token) for (const next of aliasesOf(token)) closure(tokens, next, seen);
  return seen;
}

/** Paths whose definition differs between two files, or that only `source` has. */
export function changedPaths(target, source) {
  return flatten(source).filter((t) => !same(getToken(target, t.path), t.token)).map((t) => t.path);
}

/**
 * Base tokens the selection points at that come out differently in `target`.
 * `missing` ones have to be brought along, or the result would point at nothing.
 */
export function conflicts(target, source, selected) {
  const chosen = new Set(selected);
  const users = new Map();
  for (const path of selected)
    for (const ref of aliasesOf(getToken(source, path)))
      if (!chosen.has(ref)) users.set(ref, [...(users.get(ref) ?? []), path]);

  const worlds = worldsOf(target).filter((w) => worldsOf(source).includes(w));
  const modes = allModes({ $extensions: { "com.dabbleon.worlds": worlds } });
  const out = [];
  for (const [path, usedBy] of users) {
    const missing = !getToken(target, path);
    if (!missing && fingerprint(target, path, modes) === fingerprint(source, path, modes)) continue;
    // Shown in the first mode where they actually disagree.
    const mode = modes.find((m) => missing || !same(resolve(target, path, m).value, resolve(source, path, m).value));
    const brought = merge(target, source, [], { [path]: "bring" });
    const siteModes = allModes(target);
    const affects = missing ? [] : flatten(target).map((t) => t.path)
      .filter((p) => p !== path && !chosen.has(p) && fingerprint(target, p, siteModes) !== fingerprint(brought, p, siteModes));
    out.push({ path, type: typeAt(source, path), usedBy, missing, mode, mine: resolve(source, path, mode).value, theirs: missing ? null : resolve(target, path, mode).value, affects });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * `target` with the selected tokens taken from `source`. For each conflicting
 * base token, choices[path] === "bring" also copies that token and whatever it
 * points at; anything else leaves the target's value in place.
 */
export function merge(target, source, selected, choices = {}) {
  const next = structuredClone(target);
  const types = new Map(flatten(source).map((t) => [t.path, t.type]));
  const copy = (path) => { const token = getToken(source, path); if (token && types.has(path)) put(next, path, token, types.get(path)); };
  selected.forEach(copy);
  for (const [path, choice] of Object.entries(choices))
    if (choice === "bring") closure(source, path).forEach(copy);
  // Whatever still points at nothing comes too, with what it points at.
  for (let again = true; again;) {
    again = false;
    for (const { token } of flatten(next))
      for (const ref of aliasesOf(token))
        if (!getToken(next, ref) && getToken(source, ref)) { copy(ref); again = true; }
  }
  return next;
}
