import { NextResponse } from "next/server";
import { db, uid, touchNotebook } from "@/lib/db";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const { id: notebookId } = await params;
  const body = await req.json();
  const id = uid();
  db()
    .prepare("INSERT INTO notes (id, notebook_id, type, title, content) VALUES (?, ?, 'note', ?, ?)")
    .run(id, notebookId, body.title?.trim() || "新筆記", body.content ?? "");
  touchNotebook(notebookId);
  return NextResponse.json({ id });
}
