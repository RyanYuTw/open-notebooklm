import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { db, AUDIO_DIR, SLIDES_DIR } from "@/lib/db";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const artifact = db().prepare("SELECT * FROM artifacts WHERE id = ?").get(id);
  if (!artifact) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(artifact);
}

export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  const artifact = db().prepare("SELECT type, data FROM artifacts WHERE id = ?").get(id) as
    | { type: string; data: string | null }
    | undefined;
  if (artifact?.type === "audio" && artifact.data) {
    const file = path.join(AUDIO_DIR, path.basename(artifact.data));
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
  if (artifact?.type === "slides" && artifact.data) {
    const base = path.basename(artifact.data);
    for (const ext of [".html", ".pptx", ".pdf", ".md"]) {
      const file = path.join(SLIDES_DIR, `${base}${ext}`);
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
  }
  db().prepare("DELETE FROM artifacts WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
