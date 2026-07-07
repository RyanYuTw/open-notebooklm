export async function register() {
  // 只在 Node.js runtime 啟動，process 一起來就恢復背景 worker，
  // 避免重啟後卡在 queued 的任務要等到有人再打一次 studio/export-nlm API 才會被撿起來跑
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { ensureQueueWorker } = await import("@/lib/queue");
    ensureQueueWorker();
  }
}
