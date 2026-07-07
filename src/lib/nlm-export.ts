import fs from "fs";
import os from "os";
import path from "path";
import { db, AUDIO_DIR, SLIDES_DIR } from "./db";
import { nlm, safeCliText } from "./nlm-cli";
import { slidesHtmlToPdf } from "./slides-pdf";

// 將本地筆記本上傳至真正的 Google NotebookLM：
// 建立同名 notebook，逐一上傳所有 ready 來源（URL 型直接給網址讓 NotebookLM 自行抓取，
// 其餘用暫存 TXT 上傳全文），以及已生成的產出（語音摘要 WAV、心智圖轉 Markdown 大綱、
// 簡報 Markdown 文字版或 NotebookLM 生成的 PDF；NotebookLM 不收 PPTX/HTML）。
// 回傳 NotebookLM 網址。上傳失敗的項目記名回報、不中斷整批。

interface SourceRow {
  id: string;
  type: string;
  title: string;
  url: string | null;
  content: string | null;
}

export interface NlmExportResult {
  url: string;
  uploaded: number;
  failed: string[];
}

interface ArtifactRow {
  id: string;
  type: string;
  title: string | null;
  data: string | null;
}

interface MindNode {
  label?: string;
  children?: MindNode[];
}

function mindmapToMarkdown(node: MindNode, depth = 0): string {
  const line = `${"  ".repeat(depth)}- ${node.label ?? ""}`;
  return [line, ...(node.children ?? []).map((c) => mindmapToMarkdown(c, depth + 1))].join("\n");
}

// 找出該產出可上傳的實體檔案（回傳 null 表示無可上傳格式）。
// 心智圖沒有實體檔，臨時轉出 Markdown（cleanup 負責事後刪除）。
async function artifactFile(a: ArtifactRow): Promise<{ filePath: string; cleanup: boolean } | null> {
  if (a.type === "audio" && a.data) {
    const p = path.join(AUDIO_DIR, path.basename(a.data));
    return fs.existsSync(p) ? { filePath: p, cleanup: false } : null;
  }
  if (a.type === "slides" && a.data) {
    // 優先 PDF（保留完整版面；已存在的直接用，否則用 Chrome headless 從 HTML 現轉並快取），
    // 轉不出來才退回 Markdown 文字版
    const pdf = await slidesHtmlToPdf(path.basename(a.data));
    if (pdf) return { filePath: pdf, cleanup: false };
    const md = path.join(SLIDES_DIR, `${path.basename(a.data)}.md`);
    return fs.existsSync(md) ? { filePath: md, cleanup: false } : null;
  }
  if (a.type === "mindmap" && a.data) {
    try {
      const md = mindmapToMarkdown(JSON.parse(a.data) as MindNode);
      const tmp = path.join(os.tmpdir(), `nlm-export-mindmap-${a.id}.md`);
      fs.writeFileSync(tmp, md, "utf-8");
      return { filePath: tmp, cleanup: true };
    } catch {
      return null;
    }
  }
  return null;
}

export async function exportToNotebookLM(notebookId: string): Promise<NlmExportResult> {
  const nb = db().prepare("SELECT title FROM notebooks WHERE id = ?").get(notebookId) as
    | { title: string }
    | undefined;
  if (!nb) throw new Error("找不到筆記本");

  const sources = db()
    .prepare("SELECT id, type, title, url, content FROM sources WHERE notebook_id = ? AND status = 'ready'")
    .all(notebookId) as SourceRow[];
  if (sources.length === 0) throw new Error("沒有可上傳的來源");

  const createOut = await nlm(["notebook", "create", safeCliText(nb.title, "未命名筆記本"), "--json"], 30000);
  const nlmId = (JSON.parse(createOut) as { notebook_id?: string }).notebook_id;
  if (!nlmId) throw new Error("NotebookLM 建立筆記本失敗");

  const failed: string[] = [];
  let uploaded = 0;
  for (const s of sources) {
    const title = safeCliText(s.title, "來源");
    try {
      if (s.type === "url" && s.url) {
        await nlm(["source", "add", nlmId, "--url", s.url, "--title", title], 120000);
      } else if (s.content) {
        const tmp = path.join(os.tmpdir(), `nlm-export-${s.id}.txt`);
        fs.writeFileSync(tmp, s.content, "utf-8");
        try {
          await nlm(["source", "add", nlmId, "--file", tmp, "--title", title], 180000);
        } finally {
          fs.unlink(tmp, () => {});
        }
      } else {
        failed.push(s.title);
        continue;
      }
      uploaded++;
    } catch {
      failed.push(s.title);
    }
  }

  // 已生成的產出也一併上傳（nlm_export 自身除外）
  const artifacts = db()
    .prepare(
      "SELECT id, type, title, data FROM artifacts WHERE notebook_id = ? AND status = 'ready' AND type IN ('audio', 'mindmap', 'slides')"
    )
    .all(notebookId) as ArtifactRow[];
  for (const a of artifacts) {
    const displayName = a.title || a.type;
    const file = await artifactFile(a);
    if (!file) {
      failed.push(displayName);
      continue;
    }
    try {
      await nlm(["source", "add", nlmId, "--file", file.filePath, "--title", safeCliText(displayName, "產出")], 300000);
      uploaded++;
    } catch {
      failed.push(displayName);
    } finally {
      if (file.cleanup) fs.unlink(file.filePath, () => {});
    }
  }

  return {
    url: `https://notebooklm.google.com/notebook/${nlmId}`,
    uploaded,
    failed,
  };
}

// 佇列 handler：與 studio.ts 的生成函式同介面，由 src/lib/queue.ts 逐一執行。
// 成功時 data 存 NotebookLM 網址、title 存上傳摘要。
export async function runNlmExport(notebookId: string, artifactId: string) {
  try {
    const result = await exportToNotebookLM(notebookId);
    const title =
      result.failed.length > 0
        ? `已上傳 ${result.uploaded} 個來源（失敗：${result.failed.join("、")}）`
        : `已上傳 ${result.uploaded} 個來源`;
    db()
      .prepare("UPDATE artifacts SET status = 'ready', title = ?, data = ? WHERE id = ?")
      .run(title, result.url, artifactId);
  } catch (e) {
    db()
      .prepare("UPDATE artifacts SET status = 'error', error = ? WHERE id = ?")
      .run(e instanceof Error ? e.message : String(e), artifactId);
  }
}
