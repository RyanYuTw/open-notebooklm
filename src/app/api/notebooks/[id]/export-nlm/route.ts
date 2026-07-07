import { NextResponse } from "next/server";
import { db, uid } from "@/lib/db";
import { ensureQueueWorker } from "@/lib/queue";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

// 上傳至 Google NotebookLM：與其他產出一樣丟進背景佇列逐一執行，
// 前端輪詢 artifact.status 顯示排隊中/上傳中，完成後 data 存 NotebookLM 網址
export async function POST(_req: Request, { params }: Params) {
  const { id: notebookId } = await params;

  const active = db()
    .prepare(
      "SELECT id FROM artifacts WHERE notebook_id = ? AND type = 'nlm_export' AND status IN ('queued', 'processing')"
    )
    .get(notebookId);
  if (active) return NextResponse.json({ error: "已有上傳任務進行中" }, { status: 409 });

  // 只保留最新一筆上傳記錄，舊的（ready/error）先清掉
  db().prepare("DELETE FROM artifacts WHERE notebook_id = ? AND type = 'nlm_export'").run(notebookId);

  const artifactId = uid();
  db()
    .prepare("INSERT INTO artifacts (id, notebook_id, type, status, title) VALUES (?, ?, 'nlm_export', 'queued', ?)")
    .run(artifactId, notebookId, "上傳至 NotebookLM");
  ensureQueueWorker();

  const artifact = db().prepare("SELECT * FROM artifacts WHERE id = ?").get(artifactId);
  return NextResponse.json({ artifactId, artifact });
}
