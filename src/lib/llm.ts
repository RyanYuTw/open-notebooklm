import { getGeminiKey, getNvidiaKey, getOpenAIKey, getOpenRouterKey } from "./keychain";

// Provider 鏈：Gemini → OpenAI → NVIDIA → OpenRouter，額度不足自動 fallback。
// 全部走 OpenAI 相容的 chat/completions 介面。

interface Provider {
  name: string;
  baseUrl: string;
  model: string;
  getKey: () => string | null;
  extraBody?: Record<string, unknown>;
  timeoutMs?: number;
}

const PROVIDERS: Provider[] = [
  {
    name: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    getKey: getGeminiKey,
    // 停用 2.5-flash 的 thinking，大幅降低延遲與費用
    extraBody: { reasoning_effort: "none" },
  },
  {
    name: "openai",
    baseUrl: "https://api.openai.com/v1",
    model: process.env.OPENAI_MODEL || "gpt-4o-mini",
    getKey: getOpenAIKey,
  },
  {
    name: "nvidia",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    model: process.env.NVIDIA_MODEL || "meta/llama-3.3-70b-instruct",
    getKey: getNvidiaKey,
    timeoutMs: 8000, // NVIDIA 偶發冷啟動卡死，短超時快速跳到 OpenRouter（之後 circuit breaker 會冷卻它）
  },
  {
    name: "openrouter",
    baseUrl: "https://openrouter.ai/api/v1",
    model: process.env.OPENROUTER_MODEL || "google/gemini-2.5-flash",
    getKey: getOpenRouterKey,
  },
];

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

// Circuit breaker：provider 失敗後在 cooldown 期間跳過，避免每個請求都重複卡在同一個壞掉的 endpoint
const cooldownUntil = new Map<string, number>();
const COOLDOWN_MS = 90_000;

export async function chat(messages: ChatMessage[], opts?: { json?: boolean; maxTokens?: number }): Promise<string> {
  let lastError: Error | null = null;
  const now = Date.now();
  const available = PROVIDERS.filter((p) => (cooldownUntil.get(p.name) ?? 0) < now);
  // 全部都在 cooldown 時，仍嘗試全部（避免完全無法回應）
  const chain = available.length > 0 ? available : PROVIDERS;
  for (const p of chain) {
    const key = p.getKey();
    if (!key) continue;
    try {
      const res = await fetch(`${p.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: p.model,
          messages,
          max_tokens: opts?.maxTokens ?? 8192,
          ...(p.extraBody ?? {}),
          ...(opts?.json ? { response_format: { type: "json_object" } } : {}),
        }),
        // 防止單一 provider（如 NVIDIA 冷啟動）卡死整條 fallback 鏈
        signal: AbortSignal.timeout(p.timeoutMs ?? 60000),
      });
      if (!res.ok) {
        const body = await res.text();
        // 429/402/401/403/5xx → 換下一個 provider
        if ([401, 402, 403, 429].includes(res.status) || res.status >= 500) {
          lastError = new Error(`${p.name} ${res.status}: ${body.slice(0, 200)}`);
          // 限流/額度不足：短暫冷卻該 provider
          if (res.status === 429 || res.status === 402) cooldownUntil.set(p.name, Date.now() + COOLDOWN_MS);
          continue;
        }
        throw new Error(`${p.name} ${res.status}: ${body.slice(0, 300)}`);
      }
      const json = await res.json();
      const content = json.choices?.[0]?.message?.content;
      if (!content) {
        lastError = new Error(`${p.name}: empty response`);
        continue;
      }
      cooldownUntil.delete(p.name);
      return content;
    } catch (e) {
      // 逾時/連線失敗：冷卻該 provider，避免後續請求重複卡住
      cooldownUntil.set(p.name, Date.now() + COOLDOWN_MS);
      lastError = e instanceof Error ? e : new Error(String(e));
      continue;
    }
  }
  throw lastError ?? new Error("沒有可用的 LLM provider（Keychain 中找不到 API key）");
}

// 要求模型輸出 JSON 並解析（自動剝除 code fence）
export async function chatJSON<T>(messages: ChatMessage[], opts?: { maxTokens?: number }): Promise<T> {
  const raw = await chat(messages, { ...opts, json: true }).catch(() => chat(messages, opts));
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const start = cleaned.search(/[{[]/);
  const end = Math.max(cleaned.lastIndexOf("}"), cleaned.lastIndexOf("]"));
  if (start === -1 || end === -1) throw new Error("模型未回傳有效 JSON");
  return JSON.parse(cleaned.slice(start, end + 1)) as T;
}
