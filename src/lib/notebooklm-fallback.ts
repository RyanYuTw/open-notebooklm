import fs from "fs";
import os from "os";
import path from "path";
import { nlm, nlmFireAndForget, isQuotaError, safeCliText } from "./nlm-cli";

// 最後手段：自家 NVIDIA 生圖額度用盡時，透過已授權的本機 nlm CLI（`nlm login`）
// 呼叫真正的 Google NotebookLM 服務直接生成整份簡報，取代自製但缺圖的版本。
// 流程：建立臨時 notebook → 灌入來源全文 → 生成投影片 → 輪詢完成 → 下載 PPTX/PDF → 清理 notebook。

async function pollSlideDeck(notebookId: string, deadline: number): Promise<"completed" | "failed" | "timeout"> {
  while (Date.now() < deadline) {
    const out = await nlm(["status", "artifacts", notebookId, "--json"], 30000);
    const artifacts = JSON.parse(out) as { type: string; status: string }[];
    const deck = artifacts.find((a) => a.type === "slide_deck");
    if (deck?.status === "completed") return "completed";
    if (deck?.status === "failed" || deck?.status === "error") return "failed";
    await new Promise((r) => setTimeout(r, 8000));
  }
  return "timeout";
}

export async function generateSlidesViaNotebookLM(
  title: string,
  corpus: string
): Promise<{ pptxPath: string; pdfPath: string } | null> {
  const stamp = Date.now();
  const sourceFile = path.join(os.tmpdir(), `nlm-src-${stamp}.txt`);
  const pptxPath = path.join(os.tmpdir(), `nlm-slides-${stamp}.pptx`);
  const pdfPath = path.join(os.tmpdir(), `nlm-slides-${stamp}.pdf`);
  let notebookId: string | null = null;

  try {
    fs.writeFileSync(sourceFile, corpus, "utf-8");

    // title 來自 LLM 輸出，需經 safeCliText 消毒（argv flag smuggling）
    const createOut = await nlm(["notebook", "create", safeCliText(title, "簡報"), "--json"], 30000);
    notebookId = (JSON.parse(createOut) as { notebook_id?: string }).notebook_id ?? null;
    if (!notebookId) return null;

    await nlm(["source", "add", notebookId, "--file", sourceFile, "--wait", "--wait-timeout", "180"], 200000);
    await nlm(["slides", "create", notebookId, "--confirm"], 30000);

    const result = await pollSlideDeck(notebookId, Date.now() + 5 * 60 * 1000);
    if (result !== "completed") return null;

    await nlm(["download", "slide-deck", notebookId, "--format", "pptx", "--output", pptxPath, "--no-progress"], 120000);
    await nlm(["download", "slide-deck", notebookId, "--format", "pdf", "--output", pdfPath, "--no-progress"], 120000);
    if (!fs.existsSync(pptxPath) || !fs.existsSync(pdfPath)) return null;
    return { pptxPath, pdfPath };
  } catch (e) {
    if (isQuotaError(e)) return null; // NotebookLM 本身額度也用盡，交給呼叫端改用 Pollinations
    return null;
  } finally {
    fs.unlink(sourceFile, () => {});
    if (notebookId) {
      nlmFireAndForget(["notebook", "delete", notebookId, "--confirm"]);
    }
  }
}
