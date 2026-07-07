import fs from "fs";
import path from "path";
import { SLIDES_DIR } from "@/lib/db";

export const runtime = "nodejs";

type Params = { params: Promise<{ file: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { file } = await params;
  const filePath = path.join(SLIDES_DIR, path.basename(file));
  if (!fs.existsSync(filePath)) return new Response("not found", { status: 404 });

  const ext = path.extname(filePath);
  // 白名單制：只有預期要被瀏覽器渲染的 .html 才給 text/html，其餘一律當附件下載，
  // 避免 LLM 生成內容（例如 .md 逐字稿）被當成 HTML 解析而觸發 XSS（Content-Type 混淆）
  const CONTENT_TYPES: Record<string, string> = {
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".pdf": "application/pdf",
    ".html": "text/html; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
  };
  const contentType = CONTENT_TYPES[ext] ?? "application/octet-stream";
  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
  };
  if (ext !== ".html") headers["Content-Disposition"] = `attachment; filename="${path.basename(filePath)}"`;

  return new Response(fs.createReadStream(filePath) as unknown as ReadableStream, { headers });
}
