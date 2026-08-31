import {
  BRANCH_COLORS,
  type Branch,
  type BranchId,
  type ChatMessage,
  type DialogueGraph,
  type GraphNode,
  type NodeId,
} from "./types.js";

export function uid(): string {
  return crypto.randomUUID();
}

export function createEmptyGraph(title = "untitled"): DialogueGraph {
  const mainId: BranchId = "main";
  const now = Date.now();
  return {
    id: uid(),
    title,
    createdAt: now,
    nodes: {},
    branches: {
      [mainId]: {
        id: mainId,
        name: "main",
        headId: null,
        forkFromNodeId: null,
        conditionLabel: "baseline",
        variableTag: null,
        hypothesis: null,
        status: "active",
        color: BRANCH_COLORS[0],
        createdAt: now,
      },
    },
  };
}

export function getNode(graph: DialogueGraph, id: NodeId): GraphNode | undefined {
  return graph.nodes[id];
}

export function getBranch(graph: DialogueGraph, id: BranchId): Branch | undefined {
  return graph.branches[id];
}

/** Walk primary parent chain (parentIds[0]) inclusive, root → leaf. */
export function collectAncestorChain(
  graph: DialogueGraph,
  nodeId: NodeId,
): GraphNode[] {
  const chain: GraphNode[] = [];
  let cur: NodeId | undefined = nodeId;
  const seen = new Set<NodeId>();
  while (cur) {
    if (seen.has(cur)) break;
    seen.add(cur);
    const node: GraphNode | undefined = graph.nodes[cur];
    if (!node) break;
    chain.push(node);
    cur = node.parentIds[0];
  }
  return chain.reverse();
}

/** Flatten messages along primary-parent ancestry of `nodeId` (inclusive). */
export function collectMessages(
  graph: DialogueGraph,
  nodeId: NodeId,
): ChatMessage[] {
  const chain = collectAncestorChain(graph, nodeId);
  const out: ChatMessage[] = [];
  for (const n of chain) {
    if (n.kind === "checkpoint" || n.kind === "merge") {
      if (n.messages?.length) out.push(...n.messages);
      else if (n.content)
        out.push({ role: n.role ?? "assistant", content: n.content });
    } else if (n.kind === "message" && n.role) {
      out.push({ role: n.role, content: n.content });
    }
  }
  return out;
}

/** Message-kind nodes on a linear path from good..bad ancestors (inclusive ends). */
export function messagePathToLeaf(
  graph: DialogueGraph,
  leafId: NodeId,
): GraphNode[] {
  return collectAncestorChain(graph, leafId).filter((n) => n.kind === "message");
}

export function appendMessage(
  graph: DialogueGraph,
  branchId: BranchId,
  role: "user" | "assistant" | "system",
  content: string,
): { graph: DialogueGraph; node: GraphNode } {
  const branch = graph.branches[branchId];
  if (!branch) throw new Error(`unknown branch ${branchId}`);

  const parentIds: NodeId[] = [];
  if (branch.headId) parentIds.push(branch.headId);
  else if (branch.forkFromNodeId) parentIds.push(branch.forkFromNodeId);

  const node: GraphNode = {
    id: uid(),
    kind: "message",
    parentIds,
    branchId,
    role,
    content,
    createdAt: Date.now(),
  };

  return {
    graph: {
      ...graph,
      nodes: { ...graph.nodes, [node.id]: node },
      branches: {
        ...graph.branches,
        [branchId]: { ...branch, headId: node.id },
      },
    },
    node,
  };
}

/** Pack current working messages into a checkpoint commit. */
export function commitCheckpoint(
  graph: DialogueGraph,
  branchId: BranchId,
  label: string,
  messages: ChatMessage[],
): { graph: DialogueGraph; node: GraphNode } {
  const branch = graph.branches[branchId];
  if (!branch) throw new Error(`unknown branch ${branchId}`);

  const parentIds: NodeId[] = [];
  if (branch.headId) parentIds.push(branch.headId);
  else if (branch.forkFromNodeId) parentIds.push(branch.forkFromNodeId);

  const node: GraphNode = {
    id: uid(),
    kind: "checkpoint",
    parentIds,
    branchId,
    label,
    content: label,
    messages: [...messages],
    createdAt: Date.now(),
  };

  return {
    graph: {
      ...graph,
      nodes: { ...graph.nodes, [node.id]: node },
      branches: {
        ...graph.branches,
        [branchId]: { ...branch, headId: node.id },
      },
    },
    node,
  };
}

export function forkBranch(
  graph: DialogueGraph,
  fromNodeId: NodeId,
  name: string,
  opts?: {
    conditionLabel?: string;
    variableTag?: string | null;
    hypothesis?: string | null;
  },
): { graph: DialogueGraph; branch: Branch } {
  const n = Object.keys(graph.branches).length;
  const branch: Branch = {
    id: uid(),
    name,
    headId: null,
    forkFromNodeId: fromNodeId,
    conditionLabel: opts?.conditionLabel ?? name,
    variableTag: opts?.variableTag ?? null,
    hypothesis: opts?.hypothesis ?? null,
    status: "active",
    color: BRANCH_COLORS[n % BRANCH_COLORS.length],
    createdAt: Date.now(),
  };
  return {
    graph: {
      ...graph,
      branches: { ...graph.branches, [branch.id]: branch },
    },
    branch,
  };
}

/** Create a merge node with two parents and synthesized assistant content. */
export function mergeCommit(
  graph: DialogueGraph,
  branchId: BranchId,
  parentA: NodeId,
  parentB: NodeId,
  synthesizedContent: string,
  label: string,
): { graph: DialogueGraph; node: GraphNode } {
  const branch = graph.branches[branchId];
  if (!branch) throw new Error(`unknown branch ${branchId}`);
  if (!graph.nodes[parentA] || !graph.nodes[parentB]) {
    throw new Error("merge parents must exist");
  }

  const node: GraphNode = {
    id: uid(),
    kind: "merge",
    parentIds: [parentA, parentB],
    branchId,
    label,
    content: synthesizedContent,
    role: "assistant",
    messages: [{ role: "assistant", content: synthesizedContent }],
    createdAt: Date.now(),
  };

  return {
    graph: {
      ...graph,
      nodes: { ...graph.nodes, [node.id]: node },
      branches: {
        ...graph.branches,
        [branchId]: { ...branch, headId: node.id },
      },
    },
    node,
  };
}

/** Build a linear message chain of `n` assistant turns (for eval fixtures). */
export function buildLinearDialogue(
  turns: Array<{ role: "user" | "assistant"; content: string }>,
  title = "linear",
): { graph: DialogueGraph; leafId: NodeId; messageIds: NodeId[] } {
  let graph = createEmptyGraph(title);
  const messageIds: NodeId[] = [];
  for (const t of turns) {
    const r = appendMessage(graph, "main", t.role, t.content);
    graph = r.graph;
    messageIds.push(r.node.id);
  }
  const leafId = messageIds[messageIds.length - 1];
  return { graph, leafId, messageIds };
}
