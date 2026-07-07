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
  const isPptx = ext === ".pptx";
  const isPdf = ext === ".pdf";
  const headers: Record<string, string> = {
    "Content-Type": isPptx
      ? "application/vnd.openxmlformats-officedocument.presentationml.presentation"
      : isPdf
        ? "application/pdf"
        : "text/html; charset=utf-8",
  };
  if (isPptx) headers["Content-Disposition"] = `attachment; filename="${path.basename(filePath)}"`;

  return new Response(fs.createReadStream(filePath) as unknown as ReadableStream, { headers });
}
