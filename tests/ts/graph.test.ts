import { describe, expect, it } from "vitest";
import {
  appendMessage,
  buildLinearDialogue,
  collectMessages,
  commitCheckpoint,
  createEmptyGraph,
  forkBranch,
  mergeCommit,
} from "../../src/core/graph.js";

describe("graph model", () => {
  it("appends messages with single parentIds", () => {
    let g = createEmptyGraph();
    const a = appendMessage(g, "main", "user", "hi");
    g = a.graph;
    const b = appendMessage(g, "main", "assistant", "hello");
    g = b.graph;
    expect(b.node.parentIds).toEqual([a.node.id]);
    expect(g.branches.main.headId).toBe(b.node.id);
  });

  it("fork + checkpoint + merge with parentIds length 2", () => {
    let g = createEmptyGraph();
    const c1 = commitCheckpoint(g, "main", "c1", [
      { role: "user", content: "q" },
      { role: "assistant", content: "a1 FACT_ALPHA" },
    ]);
    g = c1.graph;
    const fork = forkBranch(g, c1.node.id, "alt", {
      conditionLabel: "alt-condition",
      variableTag: "prompt",
      hypothesis: "H1",
    });
    g = fork.graph;
    const c2 = commitCheckpoint(g, fork.branch.id, "c2", [
      { role: "assistant", content: "a2 FACT_BETA" },
    ]);
    g = c2.graph;
    const merged = mergeCommit(
      g,
      "main",
      c1.node.id,
      c2.node.id,
      "synth FACT_ALPHA FACT_BETA",
      "merge",
    );
    g = merged.graph;
    expect(merged.node.kind).toBe("merge");
    expect(merged.node.parentIds).toEqual([c1.node.id, c2.node.id]);
    expect(g.branches[fork.branch.id].conditionLabel).toBe("alt-condition");
    const msgs = collectMessages(g, merged.node.id);
    expect(msgs.some((m) => m.content.includes("FACT_ALPHA"))).toBe(true);
  });

  it("buildLinearDialogue creates message chain", () => {
    const { graph, messageIds } = buildLinearDialogue([
      { role: "assistant", content: "t0" },
      { role: "assistant", content: "t1" },
    ]);
    expect(messageIds).toHaveLength(2);
    expect(graph.nodes[messageIds[1]].parentIds).toEqual([messageIds[0]]);
  });
});
