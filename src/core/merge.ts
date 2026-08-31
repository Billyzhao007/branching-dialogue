import { mergeSynthesizePrompt } from "../prompts/index.js";
import type { ChatMessage, LLMClient, MergeInput } from "./types.js";

function assistantSummary(messages: ChatMessage[], lastN = 2): string {
  return messages
    .filter((m) => m.role === "assistant")
    .slice(-lastN)
    .map((m) => m.content)
    .join("\n\n");
}

/** LLM semantic fusion of two branches (from llm-git-graph /api/merge). */
export async function synthesizeMerge(
  llm: LLMClient,
  input: MergeInput,
  opts?: { temperature?: number; maxTokens?: number },
): Promise<string> {
  const messages = mergeSynthesizePrompt({
    labelA: input.labelA,
    summaryA: assistantSummary(input.messagesA),
    labelB: input.labelB,
    summaryB: assistantSummary(input.messagesB),
    instruction: input.instruction,
  });
  return llm.chat(messages, {
    temperature: opts?.temperature ?? 0.4,
    maxTokens: opts?.maxTokens ?? 2000,
  });
}

/**
 * Lexical merge-quality score for synthetic evaluation.
 * Returns coverage of required facts from A and from B (Jaccard-ish substring hits).
 */
export function scoreMergeCoverage(
  synthesized: string,
  factsA: string[],
  factsB: string[],
): {
  coverageA: number;
  coverageB: number;
  coverageBoth: number;
  hitA: string[];
  hitB: string[];
  missA: string[];
  missB: string[];
} {
  const text = synthesized.toLowerCase();
  const hit = (facts: string[]) =>
    facts.filter((f) => text.includes(f.toLowerCase()));
  const hitA = hit(factsA);
  const hitB = hit(factsB);
  const coverageA = factsA.length ? hitA.length / factsA.length : 1;
  const coverageB = factsB.length ? hitB.length / factsB.length : 1;
  return {
    coverageA,
    coverageB,
    coverageBoth: (coverageA + coverageB) / 2,
    hitA,
    hitB,
    missA: factsA.filter((f) => !hitA.includes(f)),
    missB: factsB.filter((f) => !hitB.includes(f)),
  };
}
