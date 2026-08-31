/**
 * Injectable LLM client for headless engines.
 * Ported from `_template/llm_adapter_ts` with:
 * - temperature always written into request body (CaE bugfix)
 * - optional json response_format
 * - injectable fetch / config for tests
 */

import type { ChatMessage, LLMClient } from "./types.js";

export type Provider = "zhipu" | "azure" | "openai_compat";

export interface LLMEnvConfig {
  provider: Provider;
  model: string;
  apiKey: string;
  url: string;
  headers: Record<string, string>;
  timeoutMs: number;
}

export type FetchLike = typeof fetch;

function requireEnv(env: NodeJS.ProcessEnv, name: string): string {
  const v = env[name];
  if (!v) throw new Error(`缺少环境变量 ${name}`);
  return v;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): LLMEnvConfig {
  const provider = (env.LLM_PROVIDER ?? "zhipu") as Provider;
  const timeoutMs = Number(env.LLM_TIMEOUT ?? "120") * 1000;

  if (provider === "zhipu") {
    const base = (env.ZHIPU_BASE_URL ?? "https://open.bigmodel.cn/api/paas/v4").replace(
      /\/$/,
      "",
    );
    const model = env.LLM_MODEL ?? env.ZHIPU_MODEL ?? "glm-4-flash";
    const apiKey = requireEnv(env, "ZHIPU_API_KEY");
    return {
      provider,
      model,
      apiKey,
      url: `${base}/chat/completions`,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      timeoutMs,
    };
  }

  if (provider === "azure") {
    const endpoint = requireEnv(env, "AZURE_OPENAI_ENDPOINT").replace(/\/$/, "");
    const deployment = requireEnv(env, "AZURE_OPENAI_DEPLOYMENT");
    const apiVersion = env.AZURE_OPENAI_API_VERSION ?? "2024-08-01-preview";
    const apiKey = requireEnv(env, "AZURE_OPENAI_API_KEY");
    return {
      provider,
      model: env.LLM_MODEL ?? deployment,
      apiKey,
      url: `${endpoint}/openai/deployments/${deployment}/chat/completions?api-version=${apiVersion}`,
      headers: { "api-key": apiKey, "Content-Type": "application/json" },
      timeoutMs,
    };
  }

  const base = (env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
  const apiKey = requireEnv(env, "OPENAI_API_KEY");
  return {
    provider: "openai_compat",
    model: env.LLM_MODEL ?? env.OPENAI_MODEL ?? "gpt-4o-mini",
    apiKey,
    url: `${base}/chat/completions`,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    timeoutMs,
  };
}

export interface HttpLLMOptions {
  config?: LLMEnvConfig;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: FetchLike;
  /** Default temperature when caller omits it (written into body). */
  defaultTemperature?: number;
}

/** Production HTTP client (智谱 / Azure / OpenAI-compat). */
export function createHttpLLMClient(options: HttpLLMOptions = {}): LLMClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const defaultTemperature = options.defaultTemperature ?? 0;

  return {
    async chat(messages, opts) {
      const cfg = options.config ?? loadConfig(options.env ?? process.env);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
      try {
        const temperature = opts?.temperature ?? defaultTemperature;
        const body: Record<string, unknown> = {
          model: cfg.model,
          messages,
          // BUGFIX (CaE llm.ts): temperature must be in the request body
          temperature,
        };
        if (opts?.maxTokens != null) {
          body.max_tokens = opts.maxTokens;
        }
        if (opts?.format === "json") {
          body.response_format = { type: "json_object" };
        }

        const resp = await fetchImpl(cfg.url, {
          method: "POST",
          headers: cfg.headers,
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        if (!resp.ok) {
          const snippet = (await resp.text()).slice(0, 300);
          throw new Error(`LLM HTTP ${resp.status}: ${snippet}`);
        }
        const data = (await resp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content;
        if (content == null) throw new Error("LLM 返回空 content");
        return content;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export function parseJsonContent<T = unknown>(raw: string): T {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const text = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(text) as T;
}
