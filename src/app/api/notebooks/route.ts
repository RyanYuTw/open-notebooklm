import { NextResponse } from "next/server";
import { db, uid } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  const notebooks = db()
    .prepare(
      `SELECT n.*, (SELECT COUNT(*) FROM sources s WHERE s.notebook_id = n.id) AS source_count
       FROM notebooks n ORDER BY n.updated_at DESC`
    )
    .all();
  return NextResponse.json(notebooks);
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const id = uid();
  const emojis = ["📓", "📘", "📗", "📙", "🧠", "🔬", "📊", "🗂️", "💡", "🌏"];
  const emoji = emojis[Math.floor(Math.random() * emojis.length)];
  db()
    .prepare("INSERT INTO notebooks (id, title, emoji) VALUES (?, ?, ?)")
    .run(id, body.title || "未命名筆記本", emoji);
  return NextResponse.json({ id });
}
