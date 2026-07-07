import { execFileSync } from "child_process";

// 從 macOS Keychain 讀取 API key。金鑰只存在記憶體，絕不寫入檔案或 log。
const cache = new Map<string, string | null>();

function readKeychain(service: string): string | null {
  if (cache.has(service)) return cache.get(service)!;
  let value: string | null = null;
  try {
    value = execFileSync("security", ["find-generic-password", "-s", service, "-w"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim() || null;
  } catch {
    value = null;
  }
  cache.set(service, value);
  return value;
}

function firstKey(envName: string, services: string[]): string | null {
  if (process.env[envName]) return process.env[envName]!;
  for (const s of services) {
    const v = readKeychain(s);
    if (v) return v;
  }
  return null;
}

export function getGeminiKey() {
  return firstKey("GEMINI_API_KEY", ["ai-reporter.GEMINI_API_KEY", "gemini"]);
}
export function getOpenAIKey() {
  return firstKey("OPENAI_API_KEY", ["ai-reporter.OPENAI_API_KEY"]);
}
export function getNvidiaKey() {
  return firstKey("NVIDIA_API_KEY", ["ai-reporter.NVIDIA_API_KEY"]);
}
export function getOpenRouterKey() {
  return firstKey("OPENROUTER_API_KEY", ["apikey:openrouter"]);
}
