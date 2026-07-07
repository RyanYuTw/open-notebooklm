import { db } from "./db";
import { blobToVec, cosine, embedQueryWithModel } from "./embeddings";
import { chat, ChatMessage } from "./llm";

export interface Citation {
  n: number;
  sourceId: string;
  sourceTitle: string;
  text: string;
}

interface ChunkRow {
  id: number;
  source_id: string;
  text: string;
  embedding: Buffer;
  embed_model: string;
  source_title: string;
}

// 從選取的來源中檢索最相關的段落
export async function retrieve(sourceIds: string[], query: string, topK = 8): Promise<Citation[]> {
  if (sourceIds.length === 0) return [];
  const placeholders = sourceIds.map(() => "?").join(",");
  const rows = db()
    .prepare(
      `SELECT c.id, c.source_id, c.text, c.embedding, c.embed_model, s.title AS source_title
       FROM chunks c JOIN sources s ON s.id = c.source_id
       WHERE c.source_id IN (${placeholders}) AND c.embedding IS NOT NULL AND s.status = 'ready'`
    )
    .all(...sourceIds) as ChunkRow[];
  if (rows.length === 0) return [];

  // chunk 可能由不同嵌入模型產生，查詢向量按模型分組計算
  const models = [...new Set(rows.map((r) => r.embed_model))];
  const queryVecs = new Map<string, Float32Array>();
  for (const m of models) {
    const v = await embedQueryWithModel(query, m);
    if (v) queryVecs.set(m, v);
  }

  const scored = rows
    .map((r) => {
      const qv = queryVecs.get(r.embed_model);
      return { row: r, score: qv ? cosine(qv, blobToVec(r.embedding)) : -1 };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return scored.map((s, i) => ({
    n: i + 1,
    sourceId: s.row.source_id,
    sourceTitle: s.row.source_title,
    text: s.row.text,
  }));
}

export async function answerWithCitations(params: {
  sourceIds: string[];
  question: string;
  history: { role: "user" | "assistant"; content: string }[];
}): Promise<{ content: string; citations: Citation[] }> {
  const citations = await retrieve(params.sourceIds, params.question);

  const passages = citations
    .map((c) => `[${c.n}]（來源：${c.sourceTitle}）\n${c.text}`)
    .join("\n\n---\n\n");

  const system: ChatMessage = {
    role: "system",
    content: `你是 NotebookLM 風格的文件問答助手。嚴格根據下方提供的來源段落回答問題，不要使用外部知識。

規則：
1. 回答時在對應句子後面加上引用標記，格式為 [數字]，例如「地球是圓的 [1]。」數字對應下方段落編號。
2. 如果來源中找不到答案，直接說明來源未涵蓋此資訊，不要編造。
3. 用與使用者提問相同的語言回答（預設繁體中文）。
4. 使用 Markdown 排版，適當使用列表與粗體。

來源段落：
${passages || "（無相關段落）"}`,
  };

  const messages: ChatMessage[] = [
    system,
    ...params.history.slice(-8).map((m) => ({ role: m.role, content: m.content } as ChatMessage)),
    { role: "user", content: params.question },
  ];

  const content = await chat(messages, { maxTokens: 4096 });

  // 只保留實際被引用到的編號
  const used = new Set<number>();
  for (const m of content.matchAll(/\[(\d+)\]/g)) used.add(Number(m[1]));
  const usedCitations = citations.filter((c) => used.has(c.n));

  return { content, citations: usedCitations };
}
