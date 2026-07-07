import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";
import { SLIDES_DIR } from "./db";

const execFileAsync = promisify(execFile);

// 用系統 Chrome headless 把 Reveal.js 簡報 HTML 印成 PDF（上傳 NotebookLM 當來源用）。
// 注意：不能加 reveal 的 ?print-pdf 查詢參數——headless 下會印出空白頁；
// 直接印一般模式即可，reveal.css 內建的 @media print 會自動一頁一張投影片。
const CHROME_PATHS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
];

export async function slidesHtmlToPdf(artifactBase: string): Promise<string | null> {
  const htmlPath = path.join(SLIDES_DIR, `${artifactBase}.html`);
  const pdfPath = path.join(SLIDES_DIR, `${artifactBase}.pdf`);
  if (fs.existsSync(pdfPath)) return pdfPath;
  if (!fs.existsSync(htmlPath)) return null;

  const chrome = CHROME_PATHS.find((p) => fs.existsSync(p));
  if (!chrome) return null;

  try {
    await execFileAsync(
      chrome,
      [
        "--headless",
        "--disable-gpu",
        "--no-pdf-header-footer",
        "--virtual-time-budget=20000", // 等 CDN 腳本與 Chart.js 畫完 canvas 再印
        `--print-to-pdf=${pdfPath}`,
        `file://${htmlPath}`,
      ],
      { timeout: 90000 }
    );
    // 空白 PDF 約 1KB，視為失敗
    if (fs.existsSync(pdfPath) && fs.statSync(pdfPath).size > 5000) return pdfPath;
    fs.unlink(pdfPath, () => {});
    return null;
  } catch {
    fs.unlink(pdfPath, () => {});
    return null;
  }
}
