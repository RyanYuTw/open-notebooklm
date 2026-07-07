import { getGeminiKey, getOpenAIKey } from "./keychain";

// 嵌入向量：Gemini text-embedding-004 優先，OpenAI text-embedding-3-small 備援。
// 向量以 Float32 BLOB 存 SQLite，查詢時暴力餘弦相似度（本地規模足夠）。

export interface EmbedResult {
  model: string;
  vectors: Float32Array[];
}

async function embedGemini(texts: string[]): Promise<EmbedResult | null> {
  const key = getGeminiKey();
  if (!key) return null;
  const model = "gemini-embedding-001";
  const dims = 768;
  const vectors: Float32Array[] = [];
  // batchEmbedContents 一次最多 100 筆
  for (let i = 0; i < texts.length; i += 100) {
    const batch = texts.slice(i, i + 100);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:batchEmbedContents`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          requests: batch.map((t) => ({
            model: `models/${model}`,
            content: { parts: [{ text: t.slice(0, 8000) }] },
            outputDimensionality: dims,
          })),
        }),
      }
    );
    if (!res.ok) throw new Error(`gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const json = await res.json();
    for (const e of json.embeddings) vectors.push(Float32Array.from(e.values));
  }
  return { model: `gemini/${model}`, vectors };
}

async function embedOpenAI(texts: string[]): Promise<EmbedResult | null> {
  const key = getOpenAIKey();
  if (!key) return null;
  const model = "text-embedding-3-small";
  const vectors: Float32Array[] = [];
  for (let i = 0; i < texts.length; i += 100) {
    const batch = texts.slice(i, i + 100).map((t) => t.slice(0, 8000));
    const res = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, input: batch }),
    });
    if (!res.ok) throw new Error(`openai ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const json = await res.json();
    for (const d of json.data) vectors.push(Float32Array.from(d.embedding));
  }
  return { model: `openai/${model}`, vectors };
}

export async function embed(texts: string[]): Promise<EmbedResult> {
  const reasons: string[] = [];
  for (const provider of [embedGemini, embedOpenAI]) {
    try {
      const result = await provider(texts);
      if (result) return result;
    } catch (e) {
      reasons.push(e instanceof Error ? e.message : String(e));
    }
  }
  throw new Error(
    reasons.length > 0
      ? `沒有可用的嵌入向量 provider（${reasons.join("；")}）`
      : "沒有可用的嵌入向量 provider（Keychain 中找不到 API key）"
  );
}

// 用指定模型嵌入單一查詢（讓查詢向量與 chunk 向量同模型才能比對）
// 呼叫失敗時回傳 null 而非拋出：讓檢索退化為略過該模型的 chunk，而不是整個查詢失敗
export async function embedQueryWithModel(text: string, model: string): Promise<Float32Array | null> {
  try {
    if (model.startsWith("gemini/")) {
      const r = await embedGemini([text]);
      return r?.vectors[0] ?? null;
    }
    if (model.startsWith("openai/")) {
      const r = await embedOpenAI([text]);
      return r?.vectors[0] ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

export function cosine(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return -1;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

export function vecToBlob(v: Float32Array): Buffer {
  return Buffer.from(v.buffer, v.byteOffset, v.byteLength);
}

export function blobToVec(b: Buffer): Float32Array {
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
}
