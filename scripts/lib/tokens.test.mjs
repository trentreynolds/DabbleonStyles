import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { outputs, resolve, toCss, validate, withValue } from "./tokens.mjs";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const tokens = JSON.parse(read("tokens/tokens.json"));
const blockOf = (css, selector) => css.slice(css.indexOf(`\n${selector} {`)).split("}")[0];

test("tokens.json is valid and every generated file is current", () => {
  assert.deepEqual(validate(tokens), []);
  for (const [path, text] of Object.entries(outputs(tokens))) assert.equal(read(path), text, `${path} is out of date`);
});

test("a palette change reaches roles and components", () => {
  const css = toCss(withValue(tokens, "palette.accent.500", "$value", "#123456"));
  for (const name of ["--color-accent-500", "--accent", "--brand", "--button-primary-bg"]) assert.match(css, new RegExp(`${name}: #123456;`));
});

test("a dark edit leaves light alone", () => {
  const next = withValue(tokens, "color.surface", "dark", "{palette.neutral.700}");
  assert.equal(resolve(next, "card.bg", { theme: "dark" }).value, resolve(tokens, "palette.neutral.700").value);
  assert.equal(resolve(next, "card.bg").value, resolve(tokens, "card.bg").value);
});

test("a world restates the component tokens that follow its accent", () => {
  assert.match(blockOf(toCss(tokens), '[data-world="artist-laser"]'), /--button-primary-bg: #BB2F2F;/);
});

test("a nested world respects a page pinned to light", () => {
  assert.match(toCss(tokens), /:root:not\(\[data-theme="light"\]\) \[data-world="artist-laser"\]/);
});

test("validation catches loops, missing targets, wrong types and CSS injection", () => {
  const problem = (path, value) => validate(withValue(tokens, path, "$value", value)).join("\n");
  assert.match(problem("color.accent", "{color.brand}"), /Alias loop/);
  assert.match(problem("card.radius", "{radius.huge}"), /does not exist/);
  assert.match(problem("card.radius", "{color.accent}"), /is a dimension but/);
  assert.match(problem("palette.accent.500", "red; } body { display: none"), /not a valid color/);
  assert.match(problem("font.ui.weight", 700), /not a valid fontWeight/);
});
