import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { db, AUDIO_DIR, SLIDES_DIR } from "@/lib/db";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const notebook = db().prepare("SELECT * FROM notebooks WHERE id = ?").get(id);
  if (!notebook) return NextResponse.json({ error: "not found" }, { status: 404 });
  const sources = db()
    .prepare("SELECT id, type, title, url, status, error, created_at FROM sources WHERE notebook_id = ? ORDER BY created_at")
    .all(id);
  const messages = db()
    .prepare("SELECT * FROM messages WHERE notebook_id = ? ORDER BY created_at")
    .all(id);
  const notes = db()
    .prepare("SELECT id, type, title, substr(content,1,150) AS preview, created_at FROM notes WHERE notebook_id = ? ORDER BY created_at DESC")
    .all(id);
  const artifacts = db()
    .prepare("SELECT * FROM artifacts WHERE notebook_id = ? ORDER BY created_at DESC")
    .all(id);
  return NextResponse.json({ notebook, sources, messages, notes, artifacts });
}

export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  const body = await req.json();
  if (typeof body.title === "string" && body.title.trim()) {
    db().prepare("UPDATE notebooks SET title = ?, updated_at = datetime('now') WHERE id = ?").run(body.title.trim(), id);
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  // DB 的 artifacts 列會靠 ON DELETE CASCADE 清掉，但硬碟上的產出檔案不會跟著消失，先手動清理
  const artifacts = db()
    .prepare("SELECT type, data FROM artifacts WHERE notebook_id = ?")
    .all(id) as { type: string; data: string | null }[];
  for (const artifact of artifacts) {
    if (!artifact.data) continue;
    if (artifact.type === "audio") {
      const file = path.join(AUDIO_DIR, path.basename(artifact.data));
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
    if (artifact.type === "slides") {
      const base = path.basename(artifact.data);
      for (const ext of [".html", ".pptx", ".pdf", ".md"]) {
        const file = path.join(SLIDES_DIR, `${base}${ext}`);
        if (fs.existsSync(file)) fs.unlinkSync(file);
      }
    }
  }
  db().prepare("DELETE FROM notebooks WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
