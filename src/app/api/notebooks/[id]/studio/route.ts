import { NextResponse } from "next/server";
import { db, uid, touchNotebook } from "@/lib/db";
import { generateDoc } from "@/lib/studio";
import { ensureQueueWorker } from "@/lib/queue";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

const DOC_TYPES = ["study_guide", "faq", "timeline"];
const ARTIFACT_TITLES: Record<string, string> = { audio: "語音摘要", mindmap: "心智圖", slides: "簡報" };

export async function POST(req: Request, { params }: Params) {
  const { id: notebookId } = await params;
  const { type, options } = await req.json();
  touchNotebook(notebookId);

  try {
    // 文件類：生成後存為筆記
    if (DOC_TYPES.includes(type)) {
      const noteId = await generateDoc(notebookId, type);
      return NextResponse.json({ noteId });
    }

    // 心智圖 / 語音摘要 / 簡報：丟進背景佇列後立即回傳，由常駐 worker 逐一生成
    // （前端輪詢 artifact.status 顯示排隊中/生成中，可同時排多個不必等待）
    if (type === "mindmap" || type === "audio" || type === "slides") {
      // 防止重複點擊在同一筆記本對同一類型灌入多筆排隊/生成中的任務
      const pending = db()
        .prepare(
          "SELECT * FROM artifacts WHERE notebook_id = ? AND type = ? AND status IN ('queued', 'processing') ORDER BY created_at DESC LIMIT 1"
        )
        .get(notebookId, type);
      if (pending) {
        return NextResponse.json({ artifactId: (pending as { id: string }).id, artifact: pending });
      }

      const artifactId = uid();
      db()
        .prepare("INSERT INTO artifacts (id, notebook_id, type, status, title, options) VALUES (?, ?, ?, 'queued', ?, ?)")
        .run(
          artifactId,
          notebookId,
          type,
          ARTIFACT_TITLES[type],
          type === "slides" && options ? JSON.stringify(options) : null
        );
      ensureQueueWorker();

      const artifact = db().prepare("SELECT * FROM artifacts WHERE id = ?").get(artifactId);
      return NextResponse.json({ artifactId, artifact });
    }

    return NextResponse.json({ error: "未知的產出類型" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "生成失敗" }, { status: 500 });
  }
}
