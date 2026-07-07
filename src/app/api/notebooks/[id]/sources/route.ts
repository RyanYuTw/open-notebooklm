import { NextResponse } from "next/server";
import { createSource, extractPdf, extractUrl, refreshNotebookMeta } from "@/lib/ingest";

export const runtime = "nodejs";
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const { id: notebookId } = await params;
  const contentType = req.headers.get("content-type") || "";

  try {
    // 檔案上傳（PDF / txt / md）
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file") as File | null;
      if (!file) return NextResponse.json({ error: "缺少檔案" }, { status: 400 });
      const buffer = Buffer.from(await file.arrayBuffer());
      const name = file.name || "上傳的檔案";
      let text: string;
      let type = "file";
      if (name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf") {
        text = await extractPdf(buffer);
        type = "pdf";
      } else {
        text = buffer.toString("utf8");
      }
      if (!text.trim()) return NextResponse.json({ error: "檔案內容為空" }, { status: 400 });
      const sourceId = await createSource({
        notebookId,
        type,
        title: name.replace(/\.[^.]+$/, ""),
        content: text,
      });
      await refreshNotebookMeta(notebookId).catch(() => {});
      return NextResponse.json({ id: sourceId });
    }

    // JSON：網址或貼上文字
    const body = await req.json();
    if (body.type === "url") {
      const { title, text } = await extractUrl(body.url);
      const sourceId = await createSource({ notebookId, type: "url", title, content: text, url: body.url });
      await refreshNotebookMeta(notebookId).catch(() => {});
      return NextResponse.json({ id: sourceId });
    }
    if (body.type === "text") {
      const sourceId = await createSource({
        notebookId,
        type: "text",
        title: body.title?.trim() || "貼上的文字",
        content: body.text,
      });
      await refreshNotebookMeta(notebookId).catch(() => {});
      return NextResponse.json({ id: sourceId });
    }
    return NextResponse.json({ error: "不支援的來源類型" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "新增來源失敗" }, { status: 500 });
  }
}
