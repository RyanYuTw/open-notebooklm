import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

// 共用的 nlm CLI 呼叫層（notebooklm-mcp-cli，需先 `nlm login` 授權）。
// 沿用 ~/Documents/AI/research/ai_news_hub/app/translator.py 的 subprocess 呼叫模式。

export async function nlm(args: string[], timeoutMs: number): Promise<string> {
  const { stdout } = await execFileAsync("nlm", args, { timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024 });
  return stdout;
}

export function nlmFireAndForget(args: string[]): void {
  execFileAsync("nlm", args).catch(() => {});
}

export function isQuotaError(e: unknown): boolean {
  const text = [
    e instanceof Error ? e.message : String(e),
    (e as { stdout?: string })?.stdout,
    (e as { stderr?: string })?.stderr,
  ]
    .filter(Boolean)
    .join(" ");
  return /RESOURCE_EXHAUSTED|quota exceeded/i.test(text);
}

// 不可信文字（LLM 輸出、使用者輸入）作為 CLI 位置參數前，去除開頭的 "-"
// 避免被當成旗標解析（argv flag smuggling），並限制長度
export function safeCliText(s: string, fallback: string, max = 100): string {
  return s.replace(/^[-\s]+/, "").slice(0, max) || fallback;
}
