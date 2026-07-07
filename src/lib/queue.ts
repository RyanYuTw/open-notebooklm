import { db } from "./db";
import { generateAudioOverview, generateMindmap, generateSlides } from "./studio";
import { runNlmExport } from "./nlm-export";

type Handler = (notebookId: string, artifactId: string) => Promise<void>;

const HANDLERS: Record<string, Handler> = {
  audio: generateAudioOverview,
  mindmap: generateMindmap,
  slides: generateSlides,
  nlm_export: runNlmExport,
};

interface QueuedJob {
  id: string;
  notebook_id: string;
  type: string;
}

declare global {
  var __artifactQueueTimer: ReturnType<typeof setInterval> | undefined;
  var __artifactQueueBusy: boolean | undefined;
}

async function tick() {
  if (globalThis.__artifactQueueBusy) return; // 單一並行度：一次只跑一個任務，逐一執行
  const job = db()
    .prepare("SELECT id, notebook_id, type FROM artifacts WHERE status = 'queued' ORDER BY created_at LIMIT 1")
    .get() as QueuedJob | undefined;
  if (!job) return;

  const handler = HANDLERS[job.type];
  if (!handler) {
    db().prepare("UPDATE artifacts SET status = 'error', error = ? WHERE id = ?").run("未知的產出類型", job.id);
    return;
  }

  globalThis.__artifactQueueBusy = true;
  try {
    db().prepare("UPDATE artifacts SET status = 'processing' WHERE id = ?").run(job.id);
    await handler(job.notebook_id, job.id);
  } finally {
    globalThis.__artifactQueueBusy = false;
  }
}

// 常駐於 Node process 的背景 worker，與任何單一 HTTP request 的生命週期無關。
// Next.js 16 中 response 送出後未 await 的 promise 會被中斷（見專案 CLAUDE.md 踩坑記錄），
// 但這裡的 setInterval 不依附任何 request，因此不受影響。
// 每次呼叫都重建計時器：開發模式熱重載後，舊 module 的 closure 仍掛在舊計時器上跑「修改前的程式碼」，
// 清掉重建才能讓最新程式碼接手；busy 旗標放 globalThis 讓新舊 module 實例共用，避免瞬間並行兩個任務。
export function ensureQueueWorker() {
  if (globalThis.__artifactQueueTimer) {
    clearInterval(globalThis.__artifactQueueTimer);
  } else {
    // 首次註冊（process 剛啟動）：復原上次被強制中止、卡在 processing 的任務回佇列
    db().prepare("UPDATE artifacts SET status = 'queued' WHERE status = 'processing'").run();
  }
  globalThis.__artifactQueueTimer = setInterval(() => {
    tick().catch(() => {});
  }, 1500);
}
