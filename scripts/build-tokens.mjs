#!/usr/bin/env node
// Generates the CSS, TypeScript and Swift outputs from tokens/tokens.json.
// No dependencies. Run: node scripts/build-tokens.mjs
//   --check   write nothing; exit 1 if any output is out of date
//
// A site with its own tokens file builds just the CSS from it:
//   node vendor/dabbleon-styles/scripts/build-tokens.mjs --tokens styles/tokens.json --css src/app/tokens.css

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { outputs, toCss, validate } from "./lib/tokens.mjs";

const option = (name) => { const at = process.argv.indexOf(name); return at < 0 ? null : process.argv[at + 1]; };
const [siteTokens, siteCss] = [option("--tokens"), option("--css")];
if (Boolean(siteTokens) !== Boolean(siteCss)) {
  console.error("--tokens and --css go together: the site's tokens file, and the CSS file to write");
  process.exit(1);
}

const root = siteTokens ? process.cwd() : join(dirname(fileURLToPath(import.meta.url)), "..");
const source = siteTokens ?? "tokens/tokens.json";
const tokens = JSON.parse(readFileSync(join(root, source), "utf8"));

const problems = validate(tokens);
if (problems.length) {
  console.error(`${source} has problems; nothing was written:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}

const files = Object.entries(siteCss ? { [siteCss]: toCss(tokens) } : outputs(tokens));
if (process.argv.includes("--check")) {
  const stale = files.filter(([path, text]) => !existsSync(join(root, path)) || readFileSync(join(root, path), "utf8") !== text);
  if (stale.length) {
    console.error(`Out of date: ${stale.map(([path]) => path).join(", ")}. Run node scripts/build-tokens.mjs`);
    process.exit(1);
  }
  console.log("Generated files are up to date");
} else {
  for (const [path, text] of files) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  console.log(`Wrote ${files.map(([path]) => path).join(", ")}`);
}
