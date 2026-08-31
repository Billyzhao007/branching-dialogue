#!/usr/bin/env tsx
/**
 * Optional live API smoke (智谱/Azure). Skips if no key in env.
 * Usage: npx tsx scripts/live_llm_smoke.ts
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHttpLLMClient } from "../src/core/llm.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "results/claims/live_llm_smoke.json");

function hasKey(): boolean {
  const p = process.env.LLM_PROVIDER ?? "zhipu";
  if (p === "zhipu") return Boolean(process.env.ZHIPU_API_KEY);
  if (p === "azure") return Boolean(process.env.AZURE_OPENAI_API_KEY);
  return Boolean(process.env.OPENAI_API_KEY);
}

async function main() {
  mkdirSync(dirname(OUT), { recursive: true });
  if (!hasKey()) {
    const payload = {
      claim_id: "smoke.llm.live",
      skipped: true,
      reason: "No API key in environment; mock eval remains authoritative.",
      ok: true,
      generated_at: new Date().toISOString(),
    };
    writeFileSync(OUT, JSON.stringify(payload, null, 2) + "\n");
    console.log("skipped live smoke (no key)");
    return;
  }

  const client = createHttpLLMClient();
  const content = await client.chat(
    [{ role: "user", content: 'Reply with JSON: {"pong":true}' }],
    { temperature: 0, format: "json", maxTokens: 64 },
  );
  const payload = {
    claim_id: "smoke.llm.live",
    skipped: false,
    ok: content.toLowerCase().includes("pong"),
    provider: process.env.LLM_PROVIDER ?? "zhipu",
    preview: content.slice(0, 200),
    generated_at: new Date().toISOString(),
  };
  writeFileSync(OUT, JSON.stringify(payload, null, 2) + "\n");
  console.log(JSON.stringify(payload, null, 2));
  if (!payload.ok) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
