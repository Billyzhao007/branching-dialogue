/** Unified branching-dialogue graph model. */

export type NodeId = string;
export type BranchId = string;

export type NodeKind = "message" | "checkpoint" | "merge";
export type Role = "system" | "user" | "assistant";
export type BranchStatus = "active" | "archived" | "draft";

export interface ChatMessage {
  role: Role;
  content: string;
}

/**
 * Graph node. `parentIds` length:
 * - 0: root
 * - 1: normal sequential / checkpoint
 * - 2+: merge (typically 2)
 */
export interface GraphNode {
  id: NodeId;
  kind: NodeKind;
  parentIds: NodeId[];
  branchId: BranchId;
  role?: Role;
  /** Message text, or synthesized merge content, or checkpoint label body. */
  content: string;
  /** Checkpoint / merge label. */
  label?: string;
  /** Delta messages packed into a checkpoint (git-graph style). */
  messages?: ChatMessage[];
  createdAt: number;
}

/** Experiment-arm metadata (from Conversation-as-Experiment). */
export interface Branch {
  id: BranchId;
  name: string;
  headId: NodeId | null;
  forkFromNodeId: NodeId | null;
  conditionLabel: string;
  variableTag: string | null;
  hypothesis: string | null;
  status: BranchStatus;
  color: string;
  createdAt: number;
}

export interface DialogueGraph {
  id: string;
  title: string;
  nodes: Record<NodeId, GraphNode>;
  branches: Record<BranchId, Branch>;
  createdAt: number;
}

export interface DiagnoseStep {
  nodeId: NodeId;
  turnIndex: number;
  verdict: "good" | "bad" | "testing" | "abstain";
  confidence: number | null;
  reasoning: string;
}

export interface DiagnoseResult {
  inflectionNodeId: NodeId;
  turnIndex: number;
  description: string;
  likelyCause: string;
  steps: DiagnoseStep[];
  llmCalls: number;
}

export interface DiagnoseJudgeResult {
  applies: boolean;
  confidence: number;
  reasoning: string;
}

export interface MergeInput {
  labelA: string;
  messagesA: ChatMessage[];
  labelB: string;
  messagesB: ChatMessage[];
  instruction?: string;
}

export interface MergeResult {
  content: string;
  parentIds: [NodeId, NodeId];
}

/** Injectable LLM client — engines never touch process.env / React store. */
export interface LLMClient {
  chat(
    messages: ChatMessage[],
    opts?: {
      temperature?: number;
      maxTokens?: number;
      format?: "json" | "text";
    },
  ): Promise<string>;
}

export const BRANCH_COLORS = [
  "#6366f1",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#06b6d4",
  "#f97316",
  "#ec4899",
];
