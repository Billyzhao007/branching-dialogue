import type { ChatMessage } from "../core/types.js";

export function diagnoseJudgePrompt(
  qualityIssue: string,
  nodeContent: string,
  context: string,
): ChatMessage[] {
  return [
    {
      role: "user",
      content: `你正在评估某个质量问题是否出现在对话的某一轮中。请用中文回答。

需要检查的质量问题: "${qualityIssue}"

之前的上下文:
${context}

正在评估的轮次:
${nodeContent}

质量问题"${qualityIssue}"是否出现在对话的这个节点？

仅以JSON格式回复:
{
  "applies": true/false,
  "confidence": 0.0-1.0,
  "reasoning": "简要说明为什么该轮次是否存在此问题"
}`,
    },
  ];
}

export function mergeSynthesizePrompt(input: {
  labelA: string;
  summaryA: string;
  labelB: string;
  summaryB: string;
  instruction?: string;
}): ChatMessage[] {
  const system = `You are synthesizing two parallel conversation branches into a single, coherent continuation.

Branch A — "${input.labelA}":
${input.summaryA || "(no assistant messages yet)"}

Branch B — "${input.labelB}":
${input.summaryB || "(no assistant messages yet)"}

${input.instruction ? `Synthesis instruction: ${input.instruction}\n` : ""}Integrate the key ideas, insights, and developments from both branches into one unified response. Do not just concatenate them — genuinely synthesize. The result should feel like a natural single response.`;

  return [
    { role: "system", content: system },
    { role: "user", content: "Please synthesize the two branches." },
  ];
}
