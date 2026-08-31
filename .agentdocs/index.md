# branching-dialogue 索引

## 项目概览

合并 Conversation-as-Experiment（实验语义 + 二分诊断）与 llm-git-graph（`parentIds[]` + LLM merge）为 headless 库。旧仓只读，不在此修改。

## 文档登记

| 路径 | 说明 |
|---|---|
| [README.md](../README.md) | Claims + 快速开始 + 已删除功能说明 |
| [src/core/](../src/core/) | 统一图模型与 engines |
| [src/eval/](../src/eval/) | 合成 GT 评测 harness |
| [llm_adapter/README.md](../llm_adapter/README.md) | Python LLM 客户端 |
| `.env.example` | 密钥占位 |

## 关键约束

- engines **禁止**依赖 React / Zustand 全局；只接受 `LLMClient` + `DialogueGraph`
- 数据模型：`parentIds[]` + `kind: message|checkpoint|merge`
- claim 必须落盘 `results/claims/`
- 不把 API key 写入仓库
- 未实现功能：删除并在 README 说明，不保留假入口

## 已完成决策

- transplant / revert_link / scratch_pad：删除
- diagnose confidence：阈值 + 低置信重试 + abstain 保守收缩
- 评测默认 mock oracle；真 API 仅可选烟测
