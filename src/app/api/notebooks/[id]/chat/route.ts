import { NextResponse } from "next/server";
import { db, uid, touchNotebook } from "@/lib/db";
import { answerWithCitations } from "@/lib/rag";

export const runtime = "nodejs";
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const { id: notebookId } = await params;
  const { question, sourceIds } = await req.json();
  if (!question?.trim()) return NextResponse.json({ error: "問題不可為空" }, { status: 400 });

  const history = db()
    .prepare("SELECT role, content FROM messages WHERE notebook_id = ? ORDER BY created_at DESC LIMIT 8")
    .all(notebookId)
    .reverse() as { role: "user" | "assistant"; content: string }[];

  try {
    const { content, citations } = await answerWithCitations({
      sourceIds: sourceIds ?? [],
      question,
      history,
    });

    const userMsgId = uid();
    const assistantMsgId = uid();
    const tx = db().transaction(() => {
      db()
        .prepare("INSERT INTO messages (id, notebook_id, role, content) VALUES (?, ?, 'user', ?)")
        .run(userMsgId, notebookId, question);
      db()
        .prepare("INSERT INTO messages (id, notebook_id, role, content, citations) VALUES (?, ?, 'assistant', ?, ?)")
        .run(assistantMsgId, notebookId, content, JSON.stringify(citations));
    });
    tx();
    touchNotebook(notebookId);

    return NextResponse.json({ id: assistantMsgId, content, citations });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "回答失敗" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  const { id: notebookId } = await params;
  db().prepare("DELETE FROM messages WHERE notebook_id = ?").run(notebookId);
  return NextResponse.json({ ok: true });
}
