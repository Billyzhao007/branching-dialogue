import { diagnoseJudgePrompt } from "../prompts/index.js";
import type {
  DiagnoseJudgeResult,
  DiagnoseResult,
  DiagnoseStep,
  DialogueGraph,
  LLMClient,
  NodeId,
} from "./types.js";
import { getNode, messagePathToLeaf } from "./graph.js";
import { parseJsonContent } from "./llm.js";

export interface DiagnoseOptions {
  /** Minimum confidence to accept a judge verdict; below → abstain & retry once, then conservative bad. */
  confidenceThreshold?: number;
  /** Max retries when confidence is below threshold (default 1). */
  lowConfidenceRetries?: number;
}

/**
 * Binary-search diagnosis along the message chain from good → bad inclusive.
 * Headless: takes graph + llmClient; no React store / global fetch.
 *
 * Confidence (CaE bugfix): judge returns confidence; if below threshold,
 * we retry once; if still low, treat as abstain and move hi conservatively
 * (assume issue present) while recording confidence on the step.
 */
export async function diagnoseBranch(
  graph: DialogueGraph,
  llm: LLMClient,
  qualityIssue: string,
  goodNodeId: NodeId,
  badNodeId: NodeId,
  options: DiagnoseOptions = {},
): Promise<DiagnoseResult> {
  const confidenceThreshold = options.confidenceThreshold ?? 0.55;
  const lowConfidenceRetries = options.lowConfidenceRetries ?? 1;

  const allNodes = messagePathToLeaf(graph, badNodeId);
  const goodIdx = allNodes.findIndex((n) => n.id === goodNodeId);
  const badIdx = allNodes.findIndex((n) => n.id === badNodeId);

  if (goodIdx < 0 || badIdx < 0 || goodIdx >= badIdx) {
    throw new Error("Invalid good/bad node boundaries");
  }

  const steps: DiagnoseStep[] = [
    {
      nodeId: goodNodeId,
      turnIndex: goodIdx,
      verdict: "good",
      confidence: 1,
      reasoning: "User-confirmed good",
    },
    {
      nodeId: badNodeId,
      turnIndex: badIdx,
      verdict: "bad",
      confidence: 1,
      reasoning: "User-confirmed bad",
    },
  ];

  let lo = goodIdx;
  let hi = badIdx;
  let llmCalls = 0;

  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    const midNode = allNodes[mid];
    const contextNodes = allNodes.slice(Math.max(0, mid - 3), mid);
    const context = contextNodes
      .map((n) => `[${n.role ?? "unknown"}]: ${n.content}`)
      .join("\n\n");
    const nodeContent = `[${midNode.role ?? "unknown"}]: ${midNode.content}`;

    steps.push({
      nodeId: midNode.id,
      turnIndex: mid,
      verdict: "testing",
      confidence: null,
      reasoning: "Evaluating...",
    });

    const judge = await judgeWithConfidence(
      llm,
      qualityIssue,
      nodeContent,
      context,
      confidenceThreshold,
      lowConfidenceRetries,
    );
    llmCalls += judge.calls;

    const stepIdx = steps.findIndex(
      (s) => s.nodeId === midNode.id && s.verdict === "testing",
    );

    if (judge.abstain) {
      // Conservative: treat as bad so we do not miss the inflection
      hi = mid;
      steps[stepIdx] = {
        nodeId: midNode.id,
        turnIndex: mid,
        verdict: "abstain",
        confidence: judge.confidence,
        reasoning: `${judge.reasoning} (low confidence → conservative bad)`,
      };
    } else if (judge.applies) {
      hi = mid;
      steps[stepIdx] = {
        nodeId: midNode.id,
        turnIndex: mid,
        verdict: "bad",
        confidence: judge.confidence,
        reasoning: judge.reasoning,
      };
    } else {
      lo = mid;
      steps[stepIdx] = {
        nodeId: midNode.id,
        turnIndex: mid,
        verdict: "good",
        confidence: judge.confidence,
        reasoning: judge.reasoning,
      };
    }
  }

  const inflectionNode = allNodes[hi];
  return {
    inflectionNodeId: inflectionNode.id,
    turnIndex: hi,
    description: `The issue "${qualityIssue}" first appears at turn ${hi + 1}.`,
    likelyCause: `The likely trigger is the content at turn ${hi}, which may have introduced or amplified the issue.`,
    steps,
    llmCalls,
  };
}

async function judgeWithConfidence(
  llm: LLMClient,
  qualityIssue: string,
  nodeContent: string,
  context: string,
  threshold: number,
  retries: number,
): Promise<DiagnoseJudgeResult & { calls: number; abstain: boolean }> {
  let calls = 0;
  let last: DiagnoseJudgeResult = {
    applies: true,
    confidence: 0,
    reasoning: "empty",
  };

  for (let attempt = 0; attempt <= retries; attempt++) {
    calls += 1;
    try {
      const raw = await llm.chat(
        diagnoseJudgePrompt(qualityIssue, nodeContent, context),
        { format: "json", temperature: 0.2 },
      );
      const parsed = parseJsonContent<Partial<DiagnoseJudgeResult>>(raw);
      last = {
        applies: Boolean(parsed.applies),
        confidence:
          typeof parsed.confidence === "number"
            ? Math.min(1, Math.max(0, parsed.confidence))
            : 0.5,
        reasoning: parsed.reasoning ?? "",
      };
      if (last.confidence >= threshold) {
        return { ...last, calls, abstain: false };
      }
    } catch (err) {
      last = {
        applies: true,
        confidence: 0,
        reasoning: `Evaluation failed: ${err instanceof Error ? err.message : String(err)}`,
      };
      return { ...last, calls, abstain: true };
    }
  }

  return { ...last, calls, abstain: true };
}

export function theoreticalMinCalls(span: number): number {
  // Binary search probes while hi-lo > 1 over an interval of length span (= badIdx - goodIdx)
  if (span <= 1) return 0;
  return Math.ceil(Math.log2(span));
}

/** Convenience: resolve nodes exist. */
export function assertNodesExist(
  graph: DialogueGraph,
  ...ids: NodeId[]
): void {
  for (const id of ids) {
    if (!getNode(graph, id)) throw new Error(`missing node ${id}`);
  }
}
