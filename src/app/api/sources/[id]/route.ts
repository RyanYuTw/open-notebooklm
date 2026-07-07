import { NextResponse } from "next/server";
import { db, touchNotebook } from "@/lib/db";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const source = db().prepare("SELECT * FROM sources WHERE id = ?").get(id);
  if (!source) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(source);
}

export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  const source = db().prepare("SELECT notebook_id FROM sources WHERE id = ?").get(id) as
    | { notebook_id: string }
    | undefined;
  db().prepare("DELETE FROM sources WHERE id = ?").run(id);
  if (source) touchNotebook(source.notebook_id);
  return NextResponse.json({ ok: true });
}
