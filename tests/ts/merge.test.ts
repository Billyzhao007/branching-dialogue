import { describe, expect, it, vi } from "vitest";
import { createHttpLLMClient, loadConfig } from "../../src/core/llm.js";
import { scoreMergeCoverage, synthesizeMerge } from "../../src/core/merge.js";
import {
  createBiasedMergeClient,
  createOracleMergeClient,
} from "../../src/eval/merge_harness.js";

describe("llm temperature in body", () => {
  it("writes temperature into request body", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.temperature).toBe(0.2);
      expect(body.messages).toHaveLength(1);
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "ok" } }] }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createHttpLLMClient({
      config: {
        provider: "zhipu",
        model: "glm-4-flash",
        apiKey: "x",
        url: "https://example.test/chat/completions",
        headers: { "Content-Type": "application/json" },
        timeoutMs: 5000,
      },
      fetchImpl,
    });

    await client.chat([{ role: "user", content: "hi" }], { temperature: 0.2 });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("loadConfig supports azure and zhipu", () => {
    const z = loadConfig({
      LLM_PROVIDER: "zhipu",
      ZHIPU_API_KEY: "k",
      ZHIPU_MODEL: "glm-4-flash",
    });
    expect(z.provider).toBe("zhipu");
    expect(z.url).toContain("/chat/completions");

    const a = loadConfig({
      LLM_PROVIDER: "azure",
      AZURE_OPENAI_API_KEY: "k",
      AZURE_OPENAI_ENDPOINT: "https://ex.openai.azure.com",
      AZURE_OPENAI_DEPLOYMENT: "dep",
    });
    expect(a.provider).toBe("azure");
    expect(a.url).toContain("/openai/deployments/dep/");
  });
});

describe("merge coverage", () => {
  it("oracle covers both sides; biased drops B", async () => {
    const input = {
      labelA: "A",
      messagesA: [{ role: "assistant" as const, content: "TOKEN_AAA extra" }],
      labelB: "B",
      messagesB: [{ role: "assistant" as const, content: "TOKEN_BBB extra" }],
    };
    const oracleText = await synthesizeMerge(createOracleMergeClient(), input);
    const biasedText = await synthesizeMerge(createBiasedMergeClient(), input);
    const o = scoreMergeCoverage(oracleText, ["TOKEN_AAA"], ["TOKEN_BBB"]);
    const b = scoreMergeCoverage(biasedText, ["TOKEN_AAA"], ["TOKEN_BBB"]);
    expect(o.coverageBoth).toBe(1);
    expect(b.coverageA).toBe(1);
    expect(b.coverageB).toBe(0);
  });
});
