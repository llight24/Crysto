import type { ModelConfig, ReasoningEffort } from "../types/model";
import { tauriApi } from "./tauriApi";

export interface OpenAIMessagePart {
  type: "text" | "image_url";
  text?: string;
  image_url?: { url: string };
}

export interface OpenAIToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

export interface OpenAIChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | OpenAIMessagePart[] | null;
  tool_calls?: OpenAIToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface OpenAIToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ChatCompletionResult {
  content: string;
  toolCalls: OpenAIToolCall[];
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function performHttpRequest(params: {
  method: "GET" | "POST";
  url: string;
  headers: Record<string, string>;
  body?: string;
  timeoutSeconds?: number;
  signal?: AbortSignal;
}): Promise<{ status: number; body: string }> {
  if (params.signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }

  // Prefer Rust reqwest proxy in Tauri to bypass WebView CORS / Cloudflare preflight blocks
  if (isTauriRuntime()) {
    const resp = await tauriApi.httpRequest({
      method: params.method,
      url: params.url,
      headers: params.headers,
      body: params.body,
      timeoutSeconds: params.timeoutSeconds,
    });
    if (params.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    return resp;
  }

  // Fallback for pure browser dev mode
  const resp = await fetch(params.url, {
    method: params.method,
    headers: params.headers,
    body: params.body,
    signal: params.signal,
  });
  const text = await resp.text().catch(() => "");
  return { status: resp.status, body: text };
}

function normalizeEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (trimmed.endsWith("/chat/completions")) {
    return trimmed;
  }
  return `${trimmed}/chat/completions`;
}

function mergeHeaders(
  apiKey: string,
  customHeaders?: Array<{ key: string; value: string }>,
  jsonContent = false
): Record<string, string> {
  const headers: Record<string, string> = {};
  if (jsonContent) {
    headers["Content-Type"] = "application/json";
  }
  if (apiKey.trim()) {
    headers["Authorization"] = `Bearer ${apiKey.trim()}`;
  }
  if (customHeaders) {
    for (const h of customHeaders) {
      if (h.key.trim()) {
        headers[h.key.trim()] = h.value;
      }
    }
  }
  return headers;
}

export async function testModelConnection(
  model: ModelConfig,
  customHeaders?: Array<{ key: string; value: string }>,
  timeoutSeconds = 30
): Promise<string> {
  const endpoint = normalizeEndpoint(model.baseUrl);
  const headers = mergeHeaders(model.apiKey, customHeaders, true);

  const resp = await performHttpRequest({
    method: "POST",
    url: endpoint,
    headers,
    body: JSON.stringify({
      model: model.modelId,
      messages: [{ role: "user", content: "Reply with OK only." }],
      max_tokens: 16,
      temperature: 0,
    }),
    timeoutSeconds,
  });

  if (resp.status < 200 || resp.status >= 300) {
    throw new Error(`HTTP ${resp.status}: ${resp.body.slice(0, 240)}`);
  }

  const data = JSON.parse(resp.body) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const reply = data.choices?.[0]?.message?.content?.trim() || "OK";
  return reply;
}

export async function fetchAvailableModels(
  baseUrl: string,
  apiKey: string,
  customHeaders?: Array<{ key: string; value: string }>
): Promise<string[]> {
  const trimmed = baseUrl
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/chat\/completions$/, "");
  const endpoint = `${trimmed}/models`;
  const headers = mergeHeaders(apiKey, customHeaders, false);

  const resp = await performHttpRequest({
    method: "GET",
    url: endpoint,
    headers,
    timeoutSeconds: 30,
  });

  if (resp.status < 200 || resp.status >= 300) {
    throw new Error(`HTTP ${resp.status}${resp.body ? `: ${resp.body.slice(0, 160)}` : ""}`);
  }

  const data = JSON.parse(resp.body) as {
    data?: Array<{ id?: string }>;
    models?: Array<{ id?: string; name?: string }>;
  };
  const list = data.data ?? data.models ?? [];
  return list
    .map((item) => ("id" in item ? item.id : undefined) ?? ("name" in item ? item.name : undefined))
    .filter((id): id is string => typeof id === "string" && id.length > 0);
}

export async function callChatCompletion(params: {
  model: ModelConfig;
  messages: OpenAIChatMessage[];
  tools?: OpenAIToolDefinition[];
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  reasoningEffort?: ReasoningEffort;
  customHeaders?: Array<{ key: string; value: string }>;
  timeoutSeconds?: number;
  signal?: AbortSignal;
}): Promise<ChatCompletionResult> {
  const { model, messages, tools, signal } = params;
  const endpoint = normalizeEndpoint(model.baseUrl);
  const headers = mergeHeaders(model.apiKey, params.customHeaders, true);

  const body: Record<string, unknown> = {
    model: model.modelId,
    messages,
    temperature: params.temperature ?? 0.3,
  };
  if (params.topP !== undefined) {
    body.top_p = params.topP;
  }
  if (params.maxTokens && params.maxTokens > 0) {
    body.max_tokens = params.maxTokens;
  }
  if (params.reasoningEffort && params.reasoningEffort !== "none") {
    body.reasoning_effort = params.reasoningEffort;
  }

  if (tools && tools.length > 0 && model.capabilities.tools) {
    body.tools = tools;
    body.tool_choice = "auto";
  }

  const resp = await performHttpRequest({
    method: "POST",
    url: endpoint,
    headers,
    body: JSON.stringify(body),
    timeoutSeconds: params.timeoutSeconds ?? 120,
    signal,
  });

  if (resp.status < 200 || resp.status >= 300) {
    throw new Error(
      `模型接口请求失败 (${resp.status}): ${resp.body.slice(0, 300)}`
    );
  }

  const data = JSON.parse(resp.body) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: OpenAIToolCall[];
      };
    }>;
  };

  const msg = data.choices?.[0]?.message;
  if (!msg) {
    throw new Error("模型返回结果为空，请检查模型配置或接口兼容性。");
  }

  return {
    content: msg.content ?? "",
    toolCalls: msg.tool_calls ?? [],
  };
}
