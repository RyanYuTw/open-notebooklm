import fs from "fs";
import path from "path";
import { db, uid, SLIDES_DIR } from "./db";
import { chat, chatJSON } from "./llm";
import { synthesizeDialogue } from "./tts";
import { generateImageWith, generateImagePollinations, ImageProvider } from "./image-gen";
import { generateSlidesViaNotebookLM } from "./notebooklm-fallback";
import { deckPrompt, Deck, Slide, SlideStyle, esc, deckToMarkdown, renderHtml, renderPptx } from "./slides";

// 圖片風格統一附加，維持全簡報視覺一致
const IMAGE_STYLE = "; flat vector illustration style, minimalist, no text, no words, no letters";

function getCorpus(notebookId: string, maxPerSource = 12000): string {
  const sources = db()
    .prepare("SELECT title, content FROM sources WHERE notebook_id = ? AND status = 'ready'")
    .all(notebookId) as { title: string; content: string }[];
  if (sources.length === 0) throw new Error("此筆記本還沒有可用的來源");
  const budget = Math.max(3000, Math.floor(60000 / sources.length));
  return sources
    .map((s) => `【來源：${s.title}】\n${s.content.slice(0, Math.min(budget, maxPerSource))}`)
    .join("\n\n========\n\n");
}

const DOC_PROMPTS: Record<string, { title: string; prompt: string }> = {
  study_guide: {
    title: "學習指南",
    prompt:
      "根據來源內容撰寫一份「學習指南」：包含 8-10 題簡答題（附答案）、5 個申論題方向、關鍵詞彙表（名詞＋定義）。用 Markdown 分節。",
  },
  faq: {
    title: "常見問題",
    prompt: "根據來源內容撰寫「常見問題 FAQ」：列出 6-10 個最可能被問到的問題與詳細回答。用 Markdown，問題用 ### 標題。",
  },
  timeline: {
    title: "時間軸",
    prompt:
      "根據來源內容整理「時間軸」：按時間順序列出重要事件（日期＋事件說明），最後附上人物/角色列表。若來源沒有明確時間資訊，改以邏輯或流程順序整理。用 Markdown。",
  },
};

// 生成文件型產出（存為筆記）
export async function generateDoc(notebookId: string, type: keyof typeof DOC_PROMPTS): Promise<string> {
  const spec = DOC_PROMPTS[type];
  if (!spec) throw new Error(`未知的文件類型：${type}`);
  const corpus = getCorpus(notebookId);
  const content = await chat(
    [
      { role: "system", content: `你是專業的文件分析師。${spec.prompt} 全文使用繁體中文。直接輸出 Markdown 內容，不要加程式碼框。` },
      { role: "user", content: corpus },
    ],
    { maxTokens: 8192 }
  );
  const noteId = uid();
  db()
    .prepare("INSERT INTO notes (id, notebook_id, type, title, content) VALUES (?, ?, ?, ?, ?)")
    .run(noteId, notebookId, type, spec.title, content.trim());
  return noteId;
}

// ---------- 心智圖 ----------
export interface MindmapNode {
  label: string;
  children?: MindmapNode[];
}

export async function generateMindmap(notebookId: string, artifactId: string) {
  try {
    const corpus = getCorpus(notebookId, 8000);
    const tree = await chatJSON<MindmapNode>(
      [
        {
          role: "system",
          content:
            '將來源內容整理成心智圖。輸出 JSON（繁體中文）：{"label": "中心主題", "children": [{"label": "分支", "children": [...]}]}。第一層 4-7 個分支，最深 3 層，每個 label 不超過 15 字。只輸出 JSON。',
        },
        { role: "user", content: corpus },
      ],
      { maxTokens: 4096 }
    );
    db()
      .prepare("UPDATE artifacts SET status = 'ready', title = ?, data = ? WHERE id = ?")
      .run(tree.label ?? "心智圖", JSON.stringify(tree), artifactId);
  } catch (e) {
    db()
      .prepare("UPDATE artifacts SET status = 'error', error = ? WHERE id = ?")
      .run(e instanceof Error ? e.message : String(e), artifactId);
  }
}

// ---------- 語音摘要（雙主持人 Podcast） ----------
interface DialogueLine {
  speaker: "A" | "B";
  text: string;
}

export async function generateAudioOverview(notebookId: string, artifactId: string) {
  try {
    const corpus = getCorpus(notebookId, 8000);
    const script = await chatJSON<{ title: string; lines: DialogueLine[] }>(
      [
        {
          role: "system",
          content: `你是 Podcast 編劇。根據來源內容寫一段兩位主持人的深度對談節目腳本（繁體中文，口語自然、有互動感，像 NotebookLM 的語音摘要）。
主持人 A（男性，引導話題、提問）、主持人 B（女性，深入解說、舉例）。
開場簡短歡迎聽眾並介紹主題，結尾總結收束。總長 18-30 句對話。
輸出 JSON：{"title": "節目標題", "lines": [{"speaker": "A", "text": "..."}, {"speaker": "B", "text": "..."}]}。只輸出 JSON。`,
        },
        { role: "user", content: corpus },
      ],
      { maxTokens: 8192 }
    );

    const fileName = await synthesizeDialogue(artifactId, script.lines);
    db()
      .prepare("UPDATE artifacts SET status = 'ready', title = ?, data = ? WHERE id = ?")
      .run(script.title ?? "語音摘要", fileName, artifactId);
  } catch (e) {
    db()
      .prepare("UPDATE artifacts SET status = 'error', error = ? WHERE id = ?")
      .run(e instanceof Error ? e.message : String(e), artifactId);
  }
}

// ---------- 簡報（Reveal.js HTML + PPTX） ----------
interface DeckOutline {
  title?: string;
  subtitle?: string;
  cover_image_prompt?: string;
  slides?: Partial<Slide>[];
}

// 簡報生成選項（由前端指定，存 artifacts.options）
export interface SlidesOptions {
  imageProvider: ImageProvider | "notebooklm";
  imageCount: number; // 總圖數上限（封面優先佔一張），0 = 純文字簡報
  style: SlideStyle; // 視覺風格：tech（科技感深色）｜ mckinsey（顧問報告風格）
}

function readSlidesOptions(artifactId: string): SlidesOptions {
  const row = db().prepare("SELECT options FROM artifacts WHERE id = ?").get(artifactId) as
    | { options: string | null }
    | undefined;
  const defaults: SlidesOptions = { imageProvider: "nvidia", imageCount: 3, style: "tech" };
  if (!row?.options) return defaults;
  try {
    const parsed = JSON.parse(row.options) as Partial<SlidesOptions>;
    const providers = ["nvidia", "gemini", "pollinations", "notebooklm"];
    return {
      imageProvider: providers.includes(parsed.imageProvider ?? "")
        ? (parsed.imageProvider as SlidesOptions["imageProvider"])
        : defaults.imageProvider,
      imageCount: Math.min(Math.max(Number(parsed.imageCount ?? defaults.imageCount) || 0, 0), 6),
      style: parsed.style === "mckinsey" ? "mckinsey" : defaults.style,
    };
  } catch {
    return defaults;
  }
}

// NotebookLM 整份生成：寫檔＋更新 artifact，成功回傳 true
async function trySlidesViaNotebookLM(title: string, corpus: string, artifactId: string): Promise<boolean> {
  const escalated = await generateSlidesViaNotebookLM(title, corpus).catch(() => null);
  if (!escalated) return false;
  fs.copyFileSync(escalated.pptxPath, path.join(SLIDES_DIR, `${artifactId}.pptx`));
  fs.copyFileSync(escalated.pdfPath, path.join(SLIDES_DIR, `${artifactId}.pdf`));
  fs.writeFileSync(path.join(SLIDES_DIR, `${artifactId}.html`), notebookLmViewerHtml(title, artifactId), "utf-8");
  fs.unlink(escalated.pptxPath, () => {});
  fs.unlink(escalated.pdfPath, () => {});
  db()
    .prepare("UPDATE artifacts SET status = 'ready', title = ?, data = ? WHERE id = ?")
    .run(`${title}（NotebookLM 生成）`, artifactId, artifactId);
  return true;
}

// NotebookLM 直接生成的簡報只有 PPTX/PDF，沒有 Reveal.js 版本；
// 用一個內嵌 PDF 檢視器的極簡頁面頂替，讓「查看」連結一樣能用
function notebookLmViewerHtml(title: string, artifactId: string): string {
  return `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>${esc(title)}</title>
<style>
html,body{margin:0;height:100%;background:#525659;}
.bar{position:fixed;top:0;left:0;right:0;height:44px;padding:0 16px;background:#202124;color:#fff;
font:14px -apple-system,"Noto Sans TC",sans-serif;display:flex;justify-content:space-between;align-items:center;z-index:1;box-sizing:border-box;}
.bar a{color:#8ab4f8;text-decoration:none;}
embed{position:absolute;top:44px;left:0;right:0;bottom:0;width:100%;height:calc(100% - 44px);border:0;}
</style></head>
<body>
<div class="bar"><span>${esc(title)}（由 Google NotebookLM 直接生成）</span><a href="/api/slides/${artifactId}.pptx">下載 PPTX</a></div>
<embed src="/api/slides/${artifactId}.pdf" type="application/pdf"/>
</body></html>`;
}

export async function generateSlides(notebookId: string, artifactId: string) {
  try {
    const opts = readSlidesOptions(artifactId);
    const corpus = getCorpus(notebookId, 8000);

    // 選 NotebookLM：不走自製流程，整份簡報直接交給 Google NotebookLM 生成
    if (opts.imageProvider === "notebooklm") {
      const nb = db().prepare("SELECT title FROM notebooks WHERE id = ?").get(notebookId) as
        | { title: string }
        | undefined;
      if (await trySlidesViaNotebookLM(nb?.title ?? "簡報", corpus, artifactId)) return;
      throw new Error("NotebookLM 簡報生成失敗（請確認 nlm login 授權與額度）");
    }

    const withCover = opts.imageCount >= 1;
    const slideImageBudget = Math.max(0, opts.imageCount - 1);
    const outline = await chatJSON<DeckOutline>(
      [
        { role: "system", content: deckPrompt(slideImageBudget, withCover, opts.style) },
        { role: "user", content: corpus },
      ],
      { maxTokens: 8192 }
    );
    const deck: Deck = {
      title: outline.title || "簡報",
      subtitle: outline.subtitle || "",
      slides: (outline.slides ?? []).map((s) => ({
        title: s.title ?? "",
        layout: s.layout ?? "bullets",
        bullets: s.bullets ?? [],
        items: s.items ?? [],
        meta: s.meta ?? {},
        notes: s.notes ?? "",
      })),
    };

    // 圖片生成失敗一律不中斷簡報主流程。用指定 provider 並行生成（封面優先佔額度）；
    // NVIDIA 因額度用盡（429）而缺圖時，先升級呼叫 NotebookLM 直接生成整份簡報，
    // 失敗才用 Pollinations 補齊缺漏；其他 provider 失敗直接用 Pollinations 補
    type ImageTask = { prompt: string; assign: (url: string) => void };
    const tasks: ImageTask[] = [];
    let remaining = opts.imageCount;
    if (withCover && outline.cover_image_prompt && remaining > 0) {
      remaining--;
      tasks.push({
        prompt: outline.cover_image_prompt + IMAGE_STYLE,
        assign: (url) => {
          deck.coverImage = url;
        },
      });
    }
    for (const sl of deck.slides) {
      const prompt = sl.meta.image_prompt;
      if (!prompt || remaining <= 0) continue;
      remaining--;
      tasks.push({
        prompt: prompt + IMAGE_STYLE,
        assign: (url) => {
          sl.meta.image = url;
        },
      });
    }

    const provider = opts.imageProvider;
    const results = await Promise.all(tasks.map((t) => generateImageWith(provider, t.prompt)));
    const pending: ImageTask[] = [];
    let nvidiaQuotaExceeded = false;
    results.forEach((r, i) => {
      if (r.url) tasks[i].assign(r.url);
      else {
        pending.push(tasks[i]);
        if (r.quotaExceeded) nvidiaQuotaExceeded = true;
      }
    });

    if (pending.length > 0 && nvidiaQuotaExceeded) {
      if (await trySlidesViaNotebookLM(deck.title, corpus, artifactId)) return;
    }

    if (pending.length > 0 && provider !== "pollinations") {
      await Promise.all(
        pending.map(async (t) => {
          const url = await generateImagePollinations(t.prompt);
          if (url) t.assign(url);
        })
      );
    }

    const html = renderHtml(deck, opts.style);
    const pptx = await renderPptx(deck, opts.style);
    fs.writeFileSync(path.join(SLIDES_DIR, `${artifactId}.html`), html, "utf-8");
    fs.writeFileSync(path.join(SLIDES_DIR, `${artifactId}.pptx`), pptx);
    fs.writeFileSync(path.join(SLIDES_DIR, `${artifactId}.md`), deckToMarkdown(deck), "utf-8");

    db()
      .prepare("UPDATE artifacts SET status = 'ready', title = ?, data = ? WHERE id = ?")
      .run(deck.title, artifactId, artifactId);
  } catch (e) {
    db()
      .prepare("UPDATE artifacts SET status = 'error', error = ? WHERE id = ?")
      .run(e instanceof Error ? e.message : String(e), artifactId);
  }
}
