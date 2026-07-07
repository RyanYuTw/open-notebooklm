import { getGeminiKey, getNvidiaKey } from "./keychain";

// 圖片生成 provider（由簡報生成選項指定，預設 NVIDIA）：
// - nvidia：NIM（build.nvidia.com/black-forest-labs/flux.2-klein-4b），免費額度但總量有限，
//   額度用盡（HTTP 429）時呼叫端（studio.ts）會升級到真正的 NotebookLM 直接生成整份簡報
// - gemini：gemini-2.5-flash-preview-image（注意：免費層額度為 0，需開通計費才可用）
// - pollinations：Pollinations.ai，第三方、免 key、無需登入
// （OpenAI 生圖無免費額度且該帳號無餘額，已移除）
// 皆失敗一律回傳 null，讓呼叫端把圖片視為「錦上添花」而非必要步驟，不影響簡報主流程。
const NVIDIA_MODEL = process.env.NVIDIA_IMAGE_MODEL || "black-forest-labs/flux.2-klein-4b";

export type ImageProvider = "nvidia" | "gemini" | "pollinations";

export interface NvidiaImageResult {
  url: string | null;
  quotaExceeded: boolean;
}

export async function generateImageNvidia(prompt: string): Promise<NvidiaImageResult> {
  const key = getNvidiaKey();
  if (!key) return { url: null, quotaExceeded: false };
  try {
    const res = await fetch(`https://ai.api.nvidia.com/v1/genai/${NVIDIA_MODEL}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, Accept: "application/json" },
      body: JSON.stringify({ prompt, width: 1024, height: 1024, seed: 0, steps: 4 }),
      signal: AbortSignal.timeout(40000),
    });
    if (res.status === 429) return { url: null, quotaExceeded: true };
    if (!res.ok) return { url: null, quotaExceeded: false };
    const json = await res.json();
    const artifact = json?.artifacts?.[0];
    if (!artifact?.base64 || artifact.finishReason !== "SUCCESS") return { url: null, quotaExceeded: false };
    return { url: `data:image/jpeg;base64,${artifact.base64}`, quotaExceeded: false };
  } catch {
    return { url: null, quotaExceeded: false };
  }
}

// 2026-07 實測：Pollinations 只剩 sana 一個模型，model/enhance 參數都被忽略（同 seed 回傳相同 bytes）。
// 保留環境變數掛鉤，之後官方恢復多模型（GET /models 查詢）時設定 POLLINATIONS_IMAGE_MODEL 即可切換。
const POLLINATIONS_MODEL = process.env.POLLINATIONS_IMAGE_MODEL || "";

export async function generateImagePollinations(prompt: string): Promise<string | null> {
  try {
    const modelParam = POLLINATIONS_MODEL ? `&model=${encodeURIComponent(POLLINATIONS_MODEL)}` : "";
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1024&height=1024&seed=0&nologo=true${modelParam}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(40000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const mime = res.headers.get("content-type") || "image/jpeg";
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

async function generateImageGemini(prompt: string): Promise<string | null> {
  const key = getGeminiKey();
  if (!key) return null;
  try {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-image:generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
        }),
        signal: AbortSignal.timeout(60000),
      }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const parts: { inlineData?: { mimeType?: string; data?: string } }[] =
      json.candidates?.[0]?.content?.parts ?? [];
    const img = parts.find((p) => p.inlineData?.data);
    if (!img?.inlineData?.data) return null;
    return `data:${img.inlineData.mimeType || "image/png"};base64,${img.inlineData.data}`;
  } catch {
    return null;
  }
}

// 依指定 provider 生圖。quotaExceeded 只有 NVIDIA 會回報（429），
// 供呼叫端決定是否升級到 NotebookLM 整份生成。
export async function generateImageWith(provider: ImageProvider, prompt: string): Promise<NvidiaImageResult> {
  switch (provider) {
    case "nvidia":
      return generateImageNvidia(prompt);
    case "gemini":
      return { url: await generateImageGemini(prompt), quotaExceeded: false };
    case "pollinations":
      return { url: await generateImagePollinations(prompt), quotaExceeded: false };
  }
}
