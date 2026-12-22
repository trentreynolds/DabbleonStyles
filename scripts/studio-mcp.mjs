#!/usr/bin/env node
// Lets Claude Desktop, which starts local MCP servers as programs, talk to the
// Style Studio that is already running. Claude Code can use the address directly.

import { createInterface } from "node:readline";

const url = process.env.STYLE_STUDIO_URL ?? "http://localhost:4400/api/mcp";

for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  let id;
  try {
    ({ id } = JSON.parse(line));
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: line });
    const text = await response.text();
    if (text) process.stdout.write(`${JSON.stringify(JSON.parse(text))}\n`);
  } catch {
    if (id !== undefined) process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32000, message: "Style Studio isn't running. Open it, then try again." } })}\n`);
  }
}
