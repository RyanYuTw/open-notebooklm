import { db, uid, touchNotebook } from "./db";
import { embed, vecToBlob } from "./embeddings";
import { chat, chatJSON } from "./llm";
import { assertPublicHttpUrl, pinnedDispatcher } from "./ssrf";

// ---------- 切塊 ----------
export function chunkText(text: string, size = 1200, overlap = 200): string[] {
  const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const p of paras) {
    if (current.length + p.length + 2 <= size) {
      current = current ? `${current}\n\n${p}` : p;
    } else {
      if (current) chunks.push(current);
      if (p.length <= size) {
        current = p;
      } else {
        for (let i = 0; i < p.length; i += size - overlap) {
          chunks.push(p.slice(i, i + size));
        }
        current = "";
      }
    }
  }
  if (current) chunks.push(current);
  return chunks.filter((c) => c.trim().length > 20);
}

// ---------- 內容擷取 ----------
export async function extractUrl(url: string): Promise<{ title: string; text: string }> {
  // SSRF 防護：手動跟隨 redirect，每一跳都重新驗證目標為公開 http(s) 位址
  let current = url;
  let res: Response | null = null;
  for (let hop = 0; hop < 5; hop++) {
    const addresses = await assertPublicHttpUrl(current);
    // 把實際連線釘在剛驗證過的位址，防止驗證通過後 DNS 記錄被置換（DNS rebinding）
    const dispatcher = pinnedDispatcher(addresses);
    res = await fetch(current, {
      headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" },
      signal: AbortSignal.timeout(30000),
      redirect: "manual",
      dispatcher,
    } as RequestInit & { dispatcher: unknown });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) break;
      current = new URL(location, current).toString();
      continue;
    }
    break;
  }
  if (!res) throw new Error("無法讀取網址");
  if (res.status >= 300 && res.status < 400) throw new Error("網址重新導向次數過多");
  if (!res.ok) throw new Error(`無法讀取網址（HTTP ${res.status}）`);
  const finalUrl = current;
  const html = await res.text();
  const { JSDOM } = await import("jsdom");
  const { Readability } = await import("@mozilla/readability");
  const dom = new JSDOM(html, { url: finalUrl });
  const article = new Readability(dom.window.document).parse();
  if (!article?.textContent?.trim()) throw new Error("無法從此網頁擷取文章內容");
  return {
    title: article.title || new URL(finalUrl).hostname,
    text: article.textContent.replace(/\n{3,}/g, "\n\n").trim(),
  };
}

export async function extractPdf(buffer: Buffer): Promise<string> {
  // 直接 import lib 內部檔避免 pdf-parse 的 debug 模式副作用
  const pdfParse = (await import("pdf-parse/lib/pdf-parse.js")).default;
  const data = await pdfParse(buffer);
  const text = (data.text || "").replace(/\n{3,}/g, "\n\n").trim();
  if (!text) throw new Error("PDF 中沒有可擷取的文字");
  return text;
}

// ---------- 建立來源（切塊 + 嵌入） ----------
export async function createSource(params: {
  notebookId: string;
  type: string;
  title: string;
  content: string;
  url?: string;
}): Promise<string> {
  const sourceId = uid();
  db()
    .prepare("INSERT INTO sources (id, notebook_id, type, title, url, content, status) VALUES (?, ?, ?, ?, ?, ?, 'processing')")
    .run(sourceId, params.notebookId, params.type, params.title.slice(0, 200), params.url ?? null, params.content);
  touchNotebook(params.notebookId);

  try {
    const chunks = chunkText(params.content);
    if (chunks.length > 0) {
      const { model, vectors } = await embed(chunks);
      const insert = db().prepare(
        "INSERT INTO chunks (source_id, seq, text, embedding, embed_model) VALUES (?, ?, ?, ?, ?)"
      );
      const tx = db().transaction(() => {
        chunks.forEach((text, i) => insert.run(sourceId, i, text, vecToBlob(vectors[i]), model));
      });
      tx();
    }
    db().prepare("UPDATE sources SET status = 'ready' WHERE id = ?").run(sourceId);
  } catch (e) {
    db()
      .prepare("UPDATE sources SET status = 'error', error = ? WHERE id = ?")
      .run(e instanceof Error ? e.message : String(e), sourceId);
    throw e;
  }

  return sourceId;
}

// ---------- 筆記本摘要 + 建議問題 ----------
export async function refreshNotebookMeta(notebookId: string) {
  const sources = db()
    .prepare("SELECT title, substr(content, 1, 3000) AS excerpt FROM sources WHERE notebook_id = ? AND status = 'ready'")
    .all(notebookId) as { title: string; excerpt: string }[];
  if (sources.length === 0) return;

  const corpus = sources.map((s, i) => `【來源 ${i + 1}：${s.title}】\n${s.excerpt}`).join("\n\n");

  let summary: string;
  let questions: { questions: string[] };
  // 序列執行，避免併發打爆 Gemini 免費層的每分鐘請求上限（併發易觸發 429）
  try {
    summary = await chat([
      {
        role: "system",
        content: "你是文件摘要助手。用繁體中文為以下來源集合寫一段 2-3 句的整體摘要，直接輸出摘要內容，不加任何前綴。",
      },
      { role: "user", content: corpus },
    ], { maxTokens: 500 });
  } catch {
    return;
  }
  questions = await chatJSON<{ questions: string[] }>([
    {
      role: "system",
      content:
        '根據以下來源內容，生成 4 個使用者可能想問的問題（繁體中文，每個不超過 25 字）。輸出 JSON：{"questions": ["...", "..."]}',
    },
    { role: "user", content: corpus },
  ], { maxTokens: 500 }).catch(() => ({ questions: [] }));

  db()
    .prepare("UPDATE notebooks SET summary = ?, suggested_questions = ? WHERE id = ?")
    .run(summary.trim(), JSON.stringify(questions.questions ?? []), notebookId);

  // 如果筆記本還是預設標題，自動命名
  const nb = db().prepare("SELECT title FROM notebooks WHERE id = ?").get(notebookId) as { title: string } | undefined;
  if (nb && (nb.title === "未命名筆記本" || nb.title === "Untitled notebook")) {
    try {
      const title = await chat([
        { role: "system", content: "為以下內容取一個 8 字以內的繁體中文標題，直接輸出標題文字。" },
        { role: "user", content: summary },
      ], { maxTokens: 50 });
      db().prepare("UPDATE notebooks SET title = ? WHERE id = ?").run(title.trim().slice(0, 30), notebookId);
    } catch {}
  }
}
