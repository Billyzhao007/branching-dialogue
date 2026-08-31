import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scoreMergeCoverage, synthesizeMerge } from "../core/merge.js";
import type { ChatMessage, LLMClient, MergeInput } from "../core/types.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

export interface MergeSyntheticCase {
  id: string;
  input: MergeInput;
  factsA: string[];
  factsB: string[];
}

/** Deterministic mock merger that preserves uppercase fact tokens from both branches. */
export function createOracleMergeClient(): LLMClient {
  return {
    async chat(messages) {
      const blob = messages.map((m) => m.content).join("\n");
      const tokens =
        blob.match(/[A-Z][A-Z0-9_]{1,}(?:_[A-Z0-9_]+)*/g) ?? [];
      const unique = [...new Set(tokens)];
      return (
        "Synthesized continuation integrating both branches.\n" + unique.join(" ")
      );
    },
  };
}

/** Weaker mock: only keeps Branch A facts (tests that scoring detects asymmetry). */
export function createBiasedMergeClient(): LLMClient {
  return {
    async chat(messages) {
      const system = messages.find((m) => m.role === "system")?.content ?? "";
      const aSection = system.split("Branch B")[0] ?? system;
      const tokens =
        (aSection.match(/[A-Z][A-Z0-9_]{1,}(?:_[A-Z0-9_]+)*/g) ?? []).filter(
          (t) => !t.startsWith("Branch"),
        );
      return "Biased synthesis (A only): " + tokens.join(" ");
    },
  };
}

function msgs(...parts: string[]): ChatMessage[] {
  return parts.map((content) => ({ role: "assistant" as const, content }));
}

export function defaultMergeCases(): MergeSyntheticCase[] {
  return [
    {
      id: "plan_ab",
      input: {
        labelA: "cost-first",
        messagesA: msgs(
          "Recommend BLUE_WIDGET for budget constraint BUDGET_CAP_50.",
        ),
        labelB: "quality-first",
        messagesB: msgs(
          "Recommend GREEN_GADGET for durability METRIC_MTBF_10K.",
        ),
        instruction: "Produce a single recommendation mentioning both constraints.",
      },
      factsA: ["BLUE_WIDGET", "BUDGET_CAP_50"],
      factsB: ["GREEN_GADGET", "METRIC_MTBF_10K"],
    },
    {
      id: "story_ab",
      input: {
        labelA: "setting",
        messagesA: msgs("Story opens in CITY_NEON with hero ALICE_CHEN."),
        labelB: "conflict",
        messagesB: msgs("Antagonist DR_VOID threatens ARTIFACT_PRISM."),
      },
      factsA: ["CITY_NEON", "ALICE_CHEN"],
      factsB: ["DR_VOID", "ARTIFACT_PRISM"],
    },
    {
      id: "research_ab",
      input: {
        labelA: "method",
        messagesA: msgs("Use METHOD_BOOTSTRAP with SEED_42."),
        labelB: "metric",
        messagesB: msgs("Report METRIC_SPEARMAN and CI_95."),
      },
      factsA: ["METHOD_BOOTSTRAP", "SEED_42"],
      factsB: ["METRIC_SPEARMAN", "CI_95"],
    },
  ];
}

export async function runMergeCase(
  c: MergeSyntheticCase,
  llm: LLMClient,
) {
  const content = await synthesizeMerge(llm, c.input);
  const score = scoreMergeCoverage(content, c.factsA, c.factsB);
  return {
    id: c.id,
    coverageA: score.coverageA,
    coverageB: score.coverageB,
    coverageBoth: score.coverageBoth,
    hitA: score.hitA,
    hitB: score.hitB,
    missA: score.missA,
    missB: score.missB,
    contentPreview: content.slice(0, 240),
  };
}

export async function runMergeEval(opts?: {
  mode?: "oracle" | "biased";
  cases?: MergeSyntheticCase[];
}) {
  const mode = opts?.mode ?? "oracle";
  const cases = opts?.cases ?? defaultMergeCases();
  const llm =
    mode === "oracle" ? createOracleMergeClient() : createBiasedMergeClient();
  const results = [];
  for (const c of cases) {
    results.push(await runMergeCase(c, llm));
  }
  const avgBoth =
    results.reduce((s, r) => s + r.coverageBoth, 0) / Math.max(1, results.length);
  const avgA =
    results.reduce((s, r) => s + r.coverageA, 0) / Math.max(1, results.length);
  const avgB =
    results.reduce((s, r) => s + r.coverageB, 0) / Math.max(1, results.length);

  return {
    summary: {
      claim_id: "eval.merge.synthetic_coverage",
      mode,
      n_cases: results.length,
      avg_coverage_a: avgA,
      avg_coverage_b: avgB,
      avg_coverage_both: avgBoth,
    },
    cases: results,
  };
}

export function writeMergeClaim(
  payload: Awaited<ReturnType<typeof runMergeEval>>,
  outRel = "results/claims/merge_synthetic_coverage.json",
) {
  const out = join(ROOT, outRel);
  mkdirSync(dirname(out), { recursive: true });
  const body = {
    ...payload.summary,
    claim:
      "Synthetic merge fusion quality: fact coverage from branch A and B (oracle vs biased).",
    command: "npm run eval:merge",
    result_path: outRel,
    ok:
      payload.summary.mode === "oracle"
        ? (payload.summary.avg_coverage_both as number) >= 0.99
        : (payload.summary.avg_coverage_b as number) <
          (payload.summary.avg_coverage_a as number),
    generated_at: new Date().toISOString(),
    cases: payload.cases,
  };
  writeFileSync(out, JSON.stringify(body, null, 2) + "\n", "utf8");
  return out;
}
