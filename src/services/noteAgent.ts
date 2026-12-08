import type { ModelConfig } from "../types/model";
import type { ComposerAttachment } from "../types/chat";
import type { ChangeAction, PendingChange, VaultIndexEntry } from "../types/vault";
import { tauriApi } from "./tauriApi";
import {
  callChatCompletion,
  type OpenAIChatMessage,
  type OpenAIMessagePart,
  type OpenAIToolDefinition,
} from "./llmClient";
import { useSettingsStore } from "../store/useSettingsStore";

const AGENT_TOOLS: OpenAIToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "list_notes",
      description: "获取本地笔记库中所有 Markdown 文件的索引（路径、标题、标签与摘要）。",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "read_note",
      description:
        "读取指定相对路径的已有 Markdown 笔记全文。在更新已有笔记之前必须先调用此工具读取原文，以免丢失用户原有内容。",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "笔记库内的相对路径，例如 '技术/Rust学习.md'",
          },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_notes",
      description: "在本地笔记库中按关键词全文检索相关笔记。",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "检索关键词" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_note_change",
      description:
        "向用户的审阅面板提交一份笔记变更提案（不会直接写盘，需用户审阅后生效）。",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "目标 Markdown 文件的相对路径，必须以 .md 结尾，如 '阅读/文章整理.md'",
          },
          action: {
            type: "string",
            enum: ["create", "update", "delete"],
            description: "变更动作：create 新建，update 更新已有笔记，delete 删除",
          },
          content: {
            type: "string",
            description:
              "完整的 Markdown 文件内容（当 action 为 update 时，必须提供合并后的完整全文而非片段；delete 时传空字符串）",
          },
          reason: {
            type: "string",
            description: "简短说明本次新建或修改的原因与归纳要点",
          },
        },
        required: ["path", "action", "content", "reason"],
      },
    },
  },
];

function buildVaultIndexSummary(entries: VaultIndexEntry[]): string {
  if (entries.length === 0) {
    return "(当前笔记库为空，尚无任何 .md 笔记，请根据主题合理规划目录与文件名。)";
  }
  return entries
    .slice(0, 120)
    .map((e) => {
      const tagsStr = e.tags.length > 0 ? ` [${e.tags.join(", ")}]` : "";
      return `- \`${e.path}\` — **${e.title}**${tagsStr}${e.excerpt ? `：${e.excerpt}` : ""}`;
    })
    .join("\n");
}

function buildUserContent(
  text: string,
  attachments: ComposerAttachment[],
  supportsVision: boolean
): string | OpenAIMessagePart[] {
  const blocks: string[] = [];

  if (text.trim()) {
    blocks.push(text.trim());
  }

  for (const att of attachments) {
    if (att.kind === "url") {
      blocks.push(
        `\n---\n### 附带网页内容：${att.page.title}\n来源 URL: ${att.page.url}\n\n${att.page.markdown.slice(0, 16000)}`
      );
    } else if (att.kind === "file") {
      blocks.push(
        `\n---\n### 附带文档：${att.name}\n\n${att.content.slice(0, 16000)}`
      );
    } else if (att.kind === "quote") {
      const fromLine = att.sourcePath ? `来源笔记: \`${att.sourcePath}\`\n` : "";
      blocks.push(
        `\n---\n### 划选引用片段：${att.label}\n${fromLine}\n${att.content.slice(0, 12000)}`
      );
    }
  }

  const combinedText =
    blocks.join("\n\n").trim() || "请分析附带的图片内容并整理归纳到笔记库中。";

  const images = attachments.filter(
    (a): a is Extract<ComposerAttachment, { kind: "image" }> => a.kind === "image"
  );

  if (images.length > 0 && supportsVision) {
    const parts: OpenAIMessagePart[] = [{ type: "text", text: combinedText }];
    for (const img of images) {
      parts.push({
        type: "image_url",
        image_url: { url: img.dataUrl },
      });
    }
    return parts;
  }

  return combinedText;
}

interface JsonFallbackProposal {
  path: string;
  action: ChangeAction;
  content: string;
  reason: string;
}

function extractJsonProposals(text: string): JsonFallbackProposal[] {
  const match = text.match(/```json\s*([\s\S]*?)```/i);
  if (!match) return [];
  try {
    const parsed = JSON.parse(match[1]) as {
      changes?: JsonFallbackProposal[];
    };
    if (Array.isArray(parsed.changes)) {
      return parsed.changes.filter(
        (c) =>
          typeof c.path === "string" &&
          (c.action === "create" || c.action === "update" || c.action === "delete") &&
          typeof c.content === "string"
      );
    }
  } catch {
    // ignore malformed json
  }
  return [];
}

export async function runNoteOrganizationAgent(params: {
  vaultPath: string;
  conversationId: string;
  model: ModelConfig;
  userText: string;
  attachments: ComposerAttachment[];
  historyMessages: Array<{ role: "user" | "assistant"; content: string }>;
  onProgress: (statusText: string) => void;
  onProposalCreated: (proposal: PendingChange) => void;
  signal?: AbortSignal;
}): Promise<{
  assistantReply: string;
  proposals: PendingChange[];
}> {
  const {
    vaultPath,
    conversationId,
    model,
    userText,
    attachments,
    historyMessages,
    onProgress,
    onProposalCreated,
    signal,
  } = params;

  onProgress("正在扫描本地笔记库索引…");
  const vaultIndex = await tauriApi.getVaultIndex(vaultPath);
  const indexText = buildVaultIndexSummary(vaultIndex);

  const proposals: PendingChange[] = [];

  const registerProposal = async (args: {
    path: string;
    action: ChangeAction;
    content: string;
    reason: string;
  }): Promise<PendingChange> => {
    const normalizedPath = args.path.trim().replace(/\\/g, "/").replace(/^\/+/, "");
    let originalContent = "";
    try {
      originalContent = await tauriApi.readNote(vaultPath, normalizedPath);
    } catch {
      originalContent = "";
    }

    const action: ChangeAction =
      args.action === "delete"
        ? "delete"
        : originalContent.length > 0
          ? "update"
          : "create";

    const proposal: PendingChange = {
      id: crypto.randomUUID(),
      conversationId,
      path: normalizedPath,
      action,
      originalContent,
      proposedContent: action === "delete" ? "" : args.content,
      reason: args.reason || "AI 自动整理归纳",
      status: "pending",
      createdAt: new Date().toISOString(),
    };

    await tauriApi.upsertPendingChange(proposal);
    proposals.push(proposal);
    onProposalCreated(proposal);
    return proposal;
  };

  const userContent = buildUserContent(
    userText,
    attachments,
    model.capabilities.vision
  );

  const settingsStore = useSettingsStore.getState();
  const modelAdv = settingsStore.modelAdvancedMap[model.id];
  const reasoningEffort = settingsStore.getActiveReasoningEffort();
  const extraPrompt = modelAdv?.customSystemPrompt?.trim()
    ? `\n\n用户自定义整理偏好：\n${modelAdv.customSystemPrompt.trim()}`
    : "";

  if (model.capabilities.tools) {
    const systemPrompt = `你是 Crysto，一个专业、严谨的本地 Markdown 知识库整理助手。
你的任务是读取用户发送的文本、网页摘录、文档或截图内容，将其清晰地整理、提炼、归类到用户的本地 Markdown 笔记库中。

当前笔记库目录索引：
${indexText}

工作准则：
1. 优先复用已有主题目录和已有笔记；如果打算修改某篇已有笔记，**必须先调用 \`read_note\` 读取原文**，在保留原有内容的基础上进行增量合并与结构化排版，绝不随意覆盖丢失信息。
2. 如果需要确认库里是否有相关笔记，可先调用 \`search_notes\`。
3. 所有对笔记库的新建/修改/删除，必须通过 \`propose_note_change\` 工具提交完整 Markdown 内容，供用户在右侧 Diff 审阅窗口查看与确认。
4. 整理后的 Markdown 应结构清晰（合理使用标题层级、列表、YAML frontmatter 标签、引用来源链接等）。
5. 提交完所有变更提案后，用简洁的中文向用户汇报你做了哪些整理和归纳，提醒用户在右侧审阅窗口确认 Diff。${extraPrompt}`;

    const messages: OpenAIChatMessage[] = [
      { role: "system", content: systemPrompt },
      ...historyMessages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      { role: "user", content: userContent },
    ];

    const MAX_TURNS = 8;
    let finalReply = "";

    for (let turn = 0; turn < MAX_TURNS; turn++) {
      onProgress(
        turn === 0 ? "AI 正在分析内容并规划笔记结构…" : `AI 正在整理笔记（第 ${turn + 1} 步）…`
      );
      const res = await callChatCompletion({
        model,
        messages,
        tools: AGENT_TOOLS,
        temperature: modelAdv?.temperature,
        topP: modelAdv?.topP,
        maxTokens: modelAdv?.maxTokens,
        reasoningEffort,
        customHeaders: modelAdv?.headers,
        timeoutSeconds: modelAdv?.timeoutSeconds,
        signal,
      });

      if (res.toolCalls.length === 0) {
        finalReply = res.content.trim();
        break;
      }

      messages.push({
        role: "assistant",
        content: res.content || null,
        tool_calls: res.toolCalls,
      });

      for (const tc of res.toolCalls) {
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = JSON.parse(tc.function.arguments || "{}");
        } catch {
          parsedArgs = {};
        }

        let toolOutput = "";
        try {
          if (tc.function.name === "list_notes") {
            onProgress("AI 正在查看笔记库目录…");
            const idx = await tauriApi.getVaultIndex(vaultPath);
            toolOutput = buildVaultIndexSummary(idx);
          } else if (tc.function.name === "read_note") {
            const p = String(parsedArgs.path || "");
            onProgress(`AI 正在阅读已有笔记：${p}`);
            toolOutput = await tauriApi.readNote(vaultPath, p);
          } else if (tc.function.name === "search_notes") {
            const q = String(parsedArgs.query || "");
            onProgress(`AI 正在检索笔记库：${q}`);
            const hits = await tauriApi.searchNotes(vaultPath, q);
            toolOutput =
              hits.length === 0
                ? "未找到匹配内容。"
                : hits
                    .map((h) => `${h.path}:${h.lineNumber} | ${h.snippet}`)
                    .join("\n");
          } else if (tc.function.name === "propose_note_change") {
            const p = String(parsedArgs.path || "");
            const action = (parsedArgs.action as ChangeAction) || "create";
            const content = String(parsedArgs.content || "");
            const reason = String(parsedArgs.reason || "AI 自动整理");
            onProgress(`AI 正在生成审阅变更：${p}`);
            const created = await registerProposal({
              path: p,
              action,
              content,
              reason,
            });
            toolOutput = JSON.stringify({
              ok: true,
              changeId: created.id,
              path: created.path,
              action: created.action,
              message: "已提交至右侧 Diff 审阅面板等待用户确认。",
            });
          } else {
            toolOutput = `未知工具: ${tc.function.name}`;
          }
        } catch (err) {
          toolOutput = `工具执行出错: ${err instanceof Error ? err.message : String(err)}`;
        }

        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          name: tc.function.name,
          content: toolOutput,
        });
      }
    }

    if (!finalReply) {
      finalReply =
        proposals.length > 0
          ? `已完成整理，共生成 ${proposals.length} 项笔记变更提案，请在右侧审阅窗口查看 Diff 并确认写入。`
          : "已处理完成。";
    }

    return { assistantReply: finalReply, proposals };
  }

  // Fallback mode for models without Tool Calling support: single-shot structured JSON block
  const fallbackSystem = `你是 Crysto，一个本地 Markdown 知识库整理助手。
当前笔记库目录索引：
${indexText}

请阅读用户发送的内容，先用简短中文说明整理思路，然后在回复末尾输出一个 \`\`\`json 代码块，严格遵循如下格式以提交笔记变更提案：
\`\`\`json
{
  "changes": [
    {
      "path": "目录/文件名.md",
      "action": "create",
      "reason": "简短说明",
      "content": "完整的 Markdown 内容"
    }
  ]
}
\`\`\``;

  onProgress("AI 正在整理内容（结构化输出模式）…");
  const res = await callChatCompletion({
    model,
    messages: [
      { role: "system", content: `${fallbackSystem}${extraPrompt}` },
      ...historyMessages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      { role: "user", content: userContent },
    ],
    temperature: modelAdv?.temperature,
    topP: modelAdv?.topP,
    maxTokens: modelAdv?.maxTokens,
    customHeaders: modelAdv?.headers,
    timeoutSeconds: modelAdv?.timeoutSeconds,
    signal,
  });

  const extracted = extractJsonProposals(res.content);
  for (const item of extracted) {
    await registerProposal(item);
  }

  const cleanedReply = res.content
    .replace(/```json[\s\S]*?```/gi, "")
    .trim();

  return {
    assistantReply:
      cleanedReply ||
      (proposals.length > 0
        ? `已生成 ${proposals.length} 项笔记变更提案，请在右侧审阅窗口确认。`
        : res.content),
    proposals,
  };
}
