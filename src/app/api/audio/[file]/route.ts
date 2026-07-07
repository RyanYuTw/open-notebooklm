import fs from "fs";
import path from "path";
import { AUDIO_DIR } from "@/lib/db";

export const runtime = "nodejs";

type Params = { params: Promise<{ file: string }> };

export async function GET(req: Request, { params }: Params) {
  const { file } = await params;
  const filePath = path.join(AUDIO_DIR, path.basename(file));
  if (!fs.existsSync(filePath)) return new Response("not found", { status: 404 });

  const stat = fs.statSync(filePath);
  const range = req.headers.get("range");

  // 支援 Range 讓 <audio> 可以拖曳進度條
  if (range) {
    const m = range.match(/bytes=(\d+)-(\d*)/);
    if (m) {
      const start = Number(m[1]);
      const end = m[2] ? Number(m[2]) : stat.size - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= stat.size) {
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${stat.size}` },
        });
      }
      const stream = fs.createReadStream(filePath, { start, end });
      return new Response(stream as unknown as ReadableStream, {
        status: 206,
        headers: {
          "Content-Type": "audio/wav",
          "Content-Range": `bytes ${start}-${end}/${stat.size}`,
          "Accept-Ranges": "bytes",
          "Content-Length": String(end - start + 1),
        },
      });
    }
  }

  return new Response(fs.createReadStream(filePath) as unknown as ReadableStream, {
    headers: {
      "Content-Type": "audio/wav",
      "Content-Length": String(stat.size),
      "Accept-Ranges": "bytes",
    },
  });
}
