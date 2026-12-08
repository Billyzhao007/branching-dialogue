# branching-dialogue

A headless TypeScript library for treating multi-turn LLM conversations as experiments. A conversation is a DAG: you can fork at any turn, change one variable (wording, tone, framing), continue each branch independently and compare the results. When a conversation goes wrong, a binary-search diagnoser finds the first turn where the problem shows up.

This repository is the cleaned-up, testable core of two earlier prototypes of mine:

- [Conversation-as-Experiment](https://github.com/Billyzhao007/Conversation-as-Experiment) (Next.js UI): experiment semantics (condition, variable, hypothesis) and binary-search diagnosis.
- `llm-git-graph`: a commit/merge DAG with `parentIds[]` and LLM-based semantic merge.

## Design

- **Graph model.** Every node has `kind: "message" | "checkpoint" | "merge"` and `parentIds: string[]` (0 for the root, 1 for a normal turn, 2 for a merge). A branch stores the experiment fields `conditionLabel`, `variableTag` and `hypothesis`.
- **Branch isolation.** The context for a node is rebuilt from its own primary-parent ancestor chain (`collectMessages`). Branches share only the prefix up to the fork point; nothing from a sibling branch enters the prompt.
- **Headless engines.** `diagnoseBranch` and `synthesizeMerge` take a graph plus an injected `LLMClient`. There is no UI state or global `fetch`, so every engine can run against a deterministic mock.
- **Binary-search diagnosis.** Given a turn the user marks as good, a later turn marked as bad, and a description of the issue, the diagnoser asks an LLM judge about the midpoint turn and halves the interval. That takes about log2(n) judge calls instead of n. It assumes the issue persists once it appears. A judge verdict below `confidenceThreshold` is retried once. If confidence stays low, the step is recorded as an abstention and the interval shrinks conservatively (the issue is treated as present).
- **Semantic merge.** Two branches can be merged into one node whose content is LLM-synthesized. The merge eval measures how many facts from each side survive.

## Reproducible claims

Every claim has a command and a result file. The evals use a deterministic mock judge, so they test the search and merge logic, not the accuracy of any particular model.

| Claim | Command | Result |
|---|---|---|
| On 12 synthetic dialogues with a known first-failing turn, the diagnoser hits the exact turn in 12/12 cases. It averages 2.5 judge calls against a log2 bound of 3. | `npm run eval:diagnose` | [`results/claims/diagnose_synthetic_gt.json`](results/claims/diagnose_synthetic_gt.json) |
| An oracle merge keeps all planted facts from both branches. A deliberately biased merge drops branch B's facts, and the coverage metric catches it. | `npm run eval:merge` | [`merge_synthetic_coverage.json`](results/claims/merge_synthetic_coverage.json), [`merge_oracle_vs_biased.json`](results/claims/merge_oracle_vs_biased.json) |
| `temperature` is written into the request body. Judge confidence changes diagnosis decisions. | `npm test` | vitest output |
| Python `llm_adapter` unit tests pass. | `uv run pytest` | CI `test` job |
| The claim files regenerate end to end. | `npm run eval:all && uv run python scripts/smoke_repro.py` | [`smoke_branching_dialogue.json`](results/claims/smoke_branching_dialogue.json) |
| Optional live smoke test: one real API call, skipped when no key is set. | `npx tsx scripts/live_llm_smoke.ts` | `results/claims/live_llm_smoke.json` (not committed) |

## Quick start

```bash
npm install
npm test
npm run eval:all

uv sync --group dev
uv run pytest
uv run python scripts/smoke_repro.py
```

The evals need no API key. For live calls, copy `.env.example` to `.env` and set `LLM_PROVIDER=zhipu|azure|openai_compat` with the matching credentials.

## Layout

```
src/core/        graph model, diagnosis, merge, LLM client
src/prompts/     shared diagnosis and merge prompts
src/eval/        synthetic ground-truth harnesses
llm_adapter/     Python client used by CI and Python-side evals
tests/ts/        vitest suites
results/claims/  claim JSON files
```

## Fixes relative to the prototypes

1. **Temperature.** In the original CaE client, `temperature` was accepted but never sent. `createHttpLLMClient` now always writes it into the request body.
2. **Diagnosis confidence.** The original engine only read the judge's `applies` flag and treated any failed call as "bad". The new engine uses a confidence threshold, retries low-confidence verdicts, and records abstentions.
3. **Branch isolation.** The original UI added summaries of sibling branches to the system prompt, which leaked one condition into another. The headless core builds context from the ancestor chain only.

## Removed features

| Feature | Reason |
|---|---|
| Transplant / drag-to-cite | A store action existed, but no UI ever called it. |
| `revert_link` edge type | Declared as a type, never constructed. |
| `scratch_pad` | Empty array with no actions or UI. |

These come back only with a real entry point and tests.

## Limitations

- The diagnosis and merge results come from synthetic data and a mock judge. No large human-in-the-loop or real-model evaluation has been run.
- Diagnosis needs a user-labelled good turn and bad turn, and it assumes the issue is monotone along the chain. It finds the first turn where the issue is visible, not its cause.

## License

[MIT](LICENSE)
