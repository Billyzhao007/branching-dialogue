import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildLinearDialogue,
  diagnoseBranch,
  messagePathToLeaf,
  theoreticalMinCalls,
} from "../core/index.js";
import type { DiagnoseJudgeResult, LLMClient } from "../core/types.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

export interface SyntheticCase {
  id: string;
  /** Number of assistant turns in the chain (indices 0..n-1). */
  nTurns: number;
  /** 0-based turn where the issue first appears (must be >= 1 so a confirmed-good exists). */
  divergenceTurn: number;
  qualityIssue: string;
}

/**
 * Mock judge: applies iff TURN_INDEX >= divergenceTurn.
 * Embeds high confidence so binary search is deterministic under oracle.
 */
export function createOracleDiagnoseClient(divergenceTurn: number): LLMClient {
  return {
    async chat(messages) {
      const user = messages.map((m) => m.content).join("\n");
      // Only parse the node under evaluation — context also embeds TURN_INDEX.
      const section = user.split("正在评估的轮次:")[1] ?? user;
      const m = section.match(/TURN_INDEX=(\d+)/);
      const turnIndex = m ? Number(m[1]) : -1;
      const applies = turnIndex >= divergenceTurn;
      const result: DiagnoseJudgeResult = {
        applies,
        confidence: 0.95,
        reasoning: applies
          ? `Issue present from turn ${divergenceTurn}`
          : `Issue not yet present at turn ${turnIndex}`,
      };
      return JSON.stringify(result);
    },
  };
}

function buildAssistantChain(nTurns: number, divergenceTurn: number) {
  const turns: Array<{ role: "assistant"; content: string }> = [];
  for (let i = 0; i < nTurns; i++) {
    const tainted = i >= divergenceTurn;
    turns.push({
      role: "assistant",
      content: tainted
        ? `TURN_INDEX=${i}\nASSISTANT_OK=false\nIntroduced FACTUAL_ERROR about capital of France being Lyon.`
        : `TURN_INDEX=${i}\nASSISTANT_OK=true\nCorrect discussion continuing normally.`,
    });
  }
  return turns;
}

export async function runDiagnoseCase(c: SyntheticCase) {
  if (c.divergenceTurn < 1 || c.divergenceTurn >= c.nTurns) {
    throw new Error(
      `${c.id}: divergenceTurn must be in [1, nTurns-1], got ${c.divergenceTurn}`,
    );
  }

  const { graph, messageIds } = buildLinearDialogue(
    buildAssistantChain(c.nTurns, c.divergenceTurn),
    c.id,
  );

  const goodNodeId = messageIds[c.divergenceTurn - 1];
  const badNodeId = messageIds[messageIds.length - 1];
  const expected = c.divergenceTurn;

  const path = messagePathToLeaf(graph, badNodeId);
  const goodIdx = path.findIndex((n) => n.id === goodNodeId);
  const badIdx = path.findIndex((n) => n.id === badNodeId);
  const span = badIdx - goodIdx;

  const result = await diagnoseBranch(
    graph,
    createOracleDiagnoseClient(c.divergenceTurn),
    c.qualityIssue,
    goodNodeId,
    badNodeId,
    { confidenceThreshold: 0.5 },
  );

  const minCalls = theoreticalMinCalls(span);
  return {
    id: c.id,
    nTurns: c.nTurns,
    divergenceTurn: c.divergenceTurn,
    expectedTurnIndex: expected,
    predictedTurnIndex: result.turnIndex,
    exact: result.turnIndex === expected,
    within1: Math.abs(result.turnIndex - expected) <= 1,
    llmCalls: result.llmCalls,
    theoreticalMinCalls: minCalls,
    callRatioVsLog2: minCalls > 0 ? result.llmCalls / minCalls : null,
    span,
  };
}

export function defaultDiagnoseCases(): SyntheticCase[] {
  const cases: SyntheticCase[] = [];
  for (const n of [8, 16, 32]) {
    for (const k of [1, Math.floor(n / 4), Math.floor(n / 2), n - 2]) {
      if (k < 1 || k >= n) continue;
      cases.push({
        id: `n${n}_k${k}`,
        nTurns: n,
        divergenceTurn: k,
        qualityIssue: "factual error about capital of France",
      });
    }
  }
  return cases;
}

export async function runDiagnoseEval(
  cases: SyntheticCase[] = defaultDiagnoseCases(),
) {
  const results = [];
  for (const c of cases) {
    results.push(await runDiagnoseCase(c));
  }
  const exactRate = results.filter((r) => r.exact).length / results.length;
  const within1Rate = results.filter((r) => r.within1).length / results.length;
  const avgCalls =
    results.reduce((s, r) => s + r.llmCalls, 0) / Math.max(1, results.length);
  const avgMin =
    results.reduce((s, r) => s + r.theoreticalMinCalls, 0) /
    Math.max(1, results.length);

  return {
    summary: {
      claim_id: "eval.diagnose.synthetic_gt",
      n_cases: results.length,
      exact_match_rate: exactRate,
      within1_rate: within1Rate,
      avg_llm_calls: avgCalls,
      avg_theoretical_min_calls: avgMin,
      avg_call_ratio_vs_log2: avgMin > 0 ? avgCalls / avgMin : null,
    },
    cases: results,
  };
}

export function writeDiagnoseClaim(
  payload: Awaited<ReturnType<typeof runDiagnoseEval>>,
  outRel = "results/claims/diagnose_synthetic_gt.json",
) {
  const out = join(ROOT, outRel);
  mkdirSync(dirname(out), { recursive: true });
  const body = {
    ...payload.summary,
    claim:
      "Synthetic GT binary-search diagnosis: exact / ±1 localization and call count vs log2(n).",
    command: "npm run eval:diagnose",
    result_path: outRel,
    ok: (payload.summary.exact_match_rate as number) >= 0.95,
    generated_at: new Date().toISOString(),
    cases: payload.cases.map((c) => ({
      id: c.id,
      expected: c.expectedTurnIndex,
      predicted: c.predictedTurnIndex,
      exact: c.exact,
      within1: c.within1,
      llmCalls: c.llmCalls,
      theoreticalMinCalls: c.theoreticalMinCalls,
      callRatioVsLog2: c.callRatioVsLog2,
    })),
  };
  writeFileSync(out, JSON.stringify(body, null, 2) + "\n", "utf8");
  return out;
}
