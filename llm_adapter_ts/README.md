# TypeScript 适配器

与 Python `llm_adapter` 同一环境变量约定。可运行实现也在 `src/core/llm.ts`（注入式 `LLMClient`，含 json format）。

```ts
import { chat } from "./client.ts";
await chat([{ role: "user", content: "hi" }], { temperature: 0.2 });
```
