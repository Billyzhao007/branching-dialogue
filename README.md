# branching-dialogue

Headless library for **branching LLM dialogues**: CaE experiment semantics + llm-git-graph commit/merge DAG.

Merged from (read-only sources, not modified):

- `Conversation-as-Experiment` — condition / variable / hypothesis, binary-search diagnosis
- `llm-git-graph` — `parentIds[]` commits, LLM semantic merge

## Principles

- Engines take an injected `LLMClient` + graph; **no** React store globals.
- Every README claim has a repro command + results path.
- Unimplemented UI features from CaE were **removed** (not stubbed): transplant dialog entry, `revert_link`, `scratch_pad`.

## Unified model

```ts
kind: "message" | "checkpoint" | "merge"
parentIds: string[]   // 0 root, 1 normal, 2 merge
```

Branches carry experiment fields: `conditionLabel`, `variableTag`, `hypothesis`.

## Claims

| Claim | 复现命令 | 结果文件 |
|---|---|---|
| 合成 GT：二分诊断 exact match ≥ 95%（mock oracle） | `npm run eval:diagnose` | [`results/claims/diagnose_synthetic_gt.json`](results/claims/diagnose_synthetic_gt.json) |
| 合成 merge：oracle 双侧事实覆盖 ≈ 1；biased 对照掉 B | `npm run eval:merge` | [`results/claims/merge_synthetic_coverage.json`](results/claims/merge_synthetic_coverage.json)、[`results/claims/merge_oracle_vs_biased.json`](results/claims/merge_oracle_vs_biased.json) |
| temperature 写入请求 body；confidence 参与诊断决策 | `npm test` | vitest 输出 |
| Python llm_adapter 单测 | `uv run pytest` | CI `test` |
| claim 落盘冒烟 | `npm run eval:all && uv run python scripts/smoke_repro.py` | [`results/claims/smoke_branching_dialogue.json`](results/claims/smoke_branching_dialogue.json) |
| 真 API 烟测（可选，无 key 则 skip） | `npx tsx scripts/live_llm_smoke.ts` | [`results/claims/live_llm_smoke.json`](results/claims/live_llm_smoke.json) |

## Quick start

```bash
cp .env.example .env   # 填 ZHIPU_API_KEY 或 Azure；评测默认 mock 不需要
npm install
npm test
npm run eval:all
uv sync --group dev
uv run pytest
uv run python scripts/smoke_repro.py
```

LLM providers（与 `_template/llm_adapter` 同一约定）：`LLM_PROVIDER=zhipu|azure|openai_compat`。

## Layout

```
src/core/          # headless: types, graph, diagnose, merge, llm
src/prompts/       # shared diagnose / merge prompts
src/eval/          # synthetic GT harnesses
llm_adapter/       # Python twin for CI / future py evals
tests/ts/          # vitest
results/claims/    # claim JSON
```

## Bugfixes vs upstream

1. **temperature**：旧 CaE `llm.ts` 接受 `temperature` 但未写入 body → `createHttpLLMClient` 始终写入。
2. **diagnose confidence**：旧引擎只看 `applies` → 现用 `confidenceThreshold`；过低则重试，仍低则 `abstain` 并保守按 bad 收缩搜索区间。

## Removed (documented, not shipped)

| Feature | Reason |
|---|---|
| Transplant UI / drag-cite | Store dialog existed but no UI caller; README claim was false |
| `revert_link` edge type | Type-only, never constructed |
| `scratch_pad` | Empty array, no actions/UI |

Re-introduce only with a real entry point + tests.

## Not done / Night-scale

Large human-in-the-loop API evals are **not** run here. Mock LLM harness is the reproducible core; `scripts/live_llm_smoke.ts` is an optional single-call smoke when keys exist.

## License

Research prototype; declare license before public release.
