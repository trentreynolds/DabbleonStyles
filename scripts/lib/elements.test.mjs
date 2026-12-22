import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { applyChanges, changedPaths, changesBetween, conflicts, elementOf, merge } from "./elements.mjs";
import { flatten, getToken, resolve, toCss, validate, withValue, withoutOverride } from "./tokens.mjs";

const site = JSON.parse(readFileSync(new URL("../../tokens/tokens.json", import.meta.url), "utf8"));
const mine = [
  ["button.radius", "$value", "{radius.xl}"],
  ["button.primary.bg", "$value", "{color.brand}"],
  ["color.brand", "$value", "#0A7A7A"],
  ["radius.xl", "$value", "20px"],
  ["card.padding", "$value", "{space.8}"],
].reduce((t, [path, key, value]) => withValue(t, path, key, value), site);
const buttons = changedPaths(site, mine).filter((p) => elementOf(p) === "buttons");

test("a partial merge changes only the chosen tokens", () => {
  const next = merge(site, mine, buttons);
  assert.deepEqual(changedPaths(site, next).sort(), ["button.primary.bg", "button.radius"]);
  assert.deepEqual(validate(next), []);
});

test("conflicts name the differing base tokens and what bringing them would change", () => {
  const found = conflicts(site, mine, buttons);
  assert.deepEqual(found.map((c) => c.path), ["color.brand", "radius.xl"]);
  assert.equal(found[0].mine, "#0A7A7A");
  assert.equal(found[0].theirs, resolve(site, "color.brand").value);
  assert.deepEqual(conflicts(site, site, buttons), []);
});

test("bringing a base token reports everything else that follows it", () => {
  const teal = withValue(site, "palette.accent.500", "$value", "#0A7A7A");
  const found = conflicts(site, teal, ["button.primary.bg"]);
  assert.equal(found[0].path, "color.accent");
  assert.ok(found[0].affects.includes("color.brand"));
  const next = merge(site, teal, ["button.primary.bg"], { "color.accent": "bring" });
  assert.equal(resolve(next, "button.primary.bg").value, "#0A7A7A");
  assert.equal(resolve(merge(site, teal, ["button.primary.bg"]), "button.primary.bg").value, "#8C5921");
});

test("tokens the target lacks are brought along, with their type", () => {
  const bare = structuredClone(site);
  delete bare.badge;
  delete bare.radius.full;
  const badge = flatten(site).map((t) => t.path).filter((p) => p.startsWith("badge."));
  assert.ok(conflicts(bare, site, badge).find((c) => c.path === "radius.full").missing);
  const next = merge(bare, site, badge);
  assert.deepEqual(validate(next), []);
  assert.equal(getToken(next, "radius.full").$value, "9999px");
});

test("worlds the target doesn't have are dropped", () => {
  const plain = structuredClone(site);
  plain.$extensions["com.dabbleon.worlds"] = [];
  for (const { token } of flatten(plain)) for (const k of Object.keys(token.$extensions?.["com.dabbleon.modes"] ?? {})) if (k !== "dark") delete token.$extensions["com.dabbleon.modes"][k];
  assert.deepEqual(validate(merge(plain, site, ["color.accent"])), []);
});

test("a size override changes that size only, in the mode it was made in", () => {
  const next = withValue(site, "color.accent", "$value", "#0A7A7A", "phone");
  assert.deepEqual(validate(next), []);
  assert.equal(resolve(next, "button.primary.bg", { size: "phone" }).value, "#0A7A7A");
  assert.equal(resolve(next, "button.primary.bg", { size: "tablet" }).value, "#8C5921");
  assert.equal(resolve(next, "color.accent", { theme: "dark", size: "phone" }).value, "#D2A567");
  assert.deepEqual(withoutOverride(next, "color.accent", "$value", "phone"), site);
});

test("size CSS sits after the main values and restates dark and worlds", () => {
  const css = toCss(withValue(site, "color.accent", "$value", "#0A7A7A", "phone"));
  assert.ok(css.startsWith(toCss(site).trimEnd()));
  const phone = css.slice(css.indexOf("/* Only on phone */"));
  assert.match(phone, /@media \(max-width: 767\.98px\) \{\n  :root \{\n    --accent: #0A7A7A;/);
  assert.match(phone, /\[data-theme="dark"\] \{\n    --accent: #D2A567;/);
  assert.match(phone, /\[data-world="artist-laser"\] \{\n    --accent: #BB2F2F;/);
  assert.equal(css.split("{").length, css.split("}").length);
});

test("overrides are checked like any other value", () => {
  assert.match(validate(withValue(site, "card.radius", "$value", "red", "phone")).join(), /card\.radius \(phone\)/);
  assert.match(validate(withValue(site, "card.radius", "$value", "4px", "watch")).join(), /unknown size/);
  assert.match(validate(withValue(site, "radius.lg", "$value", "{card.radius}", "phone")).join(), /Alias loop/);
});

test("taking a new single-element style away leaves the file as it was", () => {
  const token = { $value: "20px" };
  const added = applyChanges(site, [{ path: "local.hero.size", type: "dimension", token }]);
  assert.deepEqual(getToken(added, "local.hero.size").$value, "20px");
  assert.equal(elementOf("local.hero.size"), "local");
  assert.match(toCss(added), /--local-hero-size: 20px;/);
  const removed = applyChanges(added, [{ path: "local.hero.size", type: "dimension", token: null }]);
  assert.deepEqual(removed, site);
  assert.deepEqual(changesBetween(site, removed), []);
});

test("taking one style away keeps the others in its group", () => {
  const both = applyChanges(site, ["size", "color"].map((n) => ({ path: `local.hero.${n}`, type: n === "size" ? "dimension" : "color", token: { $value: n === "size" ? "20px" : "#112233" } })));
  const next = applyChanges(both, [{ path: "local.hero.size", type: "dimension", token: null }]);
  assert.equal(getToken(next, "local.hero.size"), undefined);
  assert.equal(getToken(next, "local.hero.color").$value, "#112233");
});
