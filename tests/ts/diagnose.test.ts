import { describe, expect, it } from "vitest";
import {
  buildLinearDialogue,
  diagnoseBranch,
  theoreticalMinCalls,
} from "../../src/core/index.js";
import { createOracleDiagnoseClient } from "../../src/eval/diagnose_harness.js";
import type { LLMClient } from "../../src/core/types.js";

describe("diagnoseBranch", () => {
  it("locates known divergence with oracle LLM", async () => {
    const n = 16;
    const k = 7;
    const turns = Array.from({ length: n }, (_, i) => ({
      role: "assistant" as const,
      content:
        i >= k
          ? `TURN_INDEX=${i}\nbad`
          : `TURN_INDEX=${i}\ngood`,
    }));
    const { graph, messageIds } = buildLinearDialogue(turns);
    const result = await diagnoseBranch(
      graph,
      createOracleDiagnoseClient(k),
      "quality issue",
      messageIds[k - 1],
      messageIds[n - 1],
      { confidenceThreshold: 0.5 },
    );
    expect(result.turnIndex).toBe(k);
    expect(result.llmCalls).toBeLessThanOrEqual(theoreticalMinCalls(n - 1 - (k - 1)) + 1);
    expect(result.steps.every((s) => s.confidence !== undefined)).toBe(true);
  });

  it("uses confidence: abstain on low confidence then conservative bad", async () => {
    const turns = Array.from({ length: 8 }, (_, i) => ({
      role: "assistant" as const,
      content: `TURN_INDEX=${i}`,
    }));
    const { graph, messageIds } = buildLinearDialogue(turns);

    let calls = 0;
    const lowConf: LLMClient = {
      async chat() {
        calls += 1;
        // Always low confidence → abstain path
        return JSON.stringify({
          applies: false,
          confidence: 0.1,
          reasoning: "unsure",
        });
      },
    };

    const result = await diagnoseBranch(
      graph,
      lowConf,
      "issue",
      messageIds[0],
      messageIds[7],
      { confidenceThreshold: 0.55, lowConfidenceRetries: 1 },
    );
    expect(calls).toBeGreaterThan(0);
    expect(result.steps.some((s) => s.verdict === "abstain")).toBe(true);
    // Conservative abstain moves hi down → inflection not stuck at bad end only
    expect(result.turnIndex).toBeLessThanOrEqual(7);
  });
});

describe("theoreticalMinCalls", () => {
  it("matches ceil(log2(span))", () => {
    expect(theoreticalMinCalls(1)).toBe(0);
    expect(theoreticalMinCalls(8)).toBe(3);
    expect(theoreticalMinCalls(16)).toBe(4);
  });
});
