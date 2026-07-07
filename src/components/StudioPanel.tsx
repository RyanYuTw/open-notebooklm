"use client";

import { useState } from "react";
import Markdown from "./Markdown";
import Modal from "./Modal";
import MindmapView, { MindmapNode } from "./MindmapView";
import { Artifact, Note, NOTE_TYPE_LABELS, ARTIFACT_TYPE_LABELS } from "./types";

const DOC_BUTTONS = [
  { type: "study_guide", label: "學習指南", icon: "📖" },
  { type: "faq", label: "常見問題", icon: "❓" },
  { type: "timeline", label: "時間軸", icon: "🕰️" },
];

export default function StudioPanel({
  notebookId,
  notes,
  artifacts,
  sourceCount,
  onRefresh,
}: {
  notebookId: string;
  notes: Note[];
  artifacts: Artifact[];
  sourceCount: number;
  onRefresh: () => void;
}) {
  const [docBusy, setDocBusy] = useState<string | null>(null); // 正在生成的筆記文件類型（同步等待，較快）
  const [error, setError] = useState<string | null>(null);
  const [showSlidesOpts, setShowSlidesOpts] = useState(false);
  const [imageProvider, setImageProvider] = useState("nvidia");
  const [imageCount, setImageCount] = useState(3);
  const [slideStyle, setSlideStyle] = useState<"tech" | "mckinsey">("tech");
  const [viewingNote, setViewingNote] = useState<(Note & { content: string }) | null>(null);
  const [viewingMindmap, setViewingMindmap] = useState<Artifact | null>(null);

  const audioArtifact = artifacts.find((a) => a.type === "audio");
  const mindmapArtifacts = artifacts.filter((a) => a.type === "mindmap");
  const slidesArtifacts = artifacts.filter((a) => a.type === "slides");
  const isActive = (a: Artifact) => a.status === "queued" || a.status === "processing";
  const STATUS_LABEL: Record<string, string> = { queued: "排隊中…", processing: "生成中…" };
  // 佇列清單依 worker 的執行順序（created_at 升冪）排列，見 src/lib/queue.ts
  const activeJobs = artifacts.filter(isActive).sort((a, b) => a.created_at.localeCompare(b.created_at));

  // 丟進背景佇列後立即回傳，不阻塞 UI；狀態由 onRefresh 輪詢 artifact.status 更新，
  // 因此可以同時排多個、不同類型互不阻塞（見 src/lib/queue.ts）
  async function generateArtifact(type: string, options?: Record<string, unknown>) {
    setError(null);
    try {
      const res = await fetch(`/api/notebooks/${notebookId}/studio`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, options }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "生成失敗");
      onRefresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "生成失敗");
    }
  }

  async function generateDoc(type: string) {
    if (docBusy) return;
    setError(null);
    setDocBusy(type);
    try {
      const res = await fetch(`/api/notebooks/${notebookId}/studio`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "生成失敗");
      onRefresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "生成失敗");
    } finally {
      setDocBusy(null);
    }
  }

  async function openNote(note: Note) {
    const res = await fetch(`/api/notes/${note.id}`);
    setViewingNote(await res.json());
  }

  async function deleteNote(id: string) {
    if (!confirm("刪除這則筆記？")) return;
    await fetch(`/api/notes/${id}`, { method: "DELETE" });
    onRefresh();
  }

  async function deleteArtifact(id: string) {
    await fetch(`/api/artifacts/${id}`, { method: "DELETE" });
    onRefresh();
  }

  const disabled = sourceCount === 0;

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-4 pb-2">
        <h2 className="font-medium">Studio</h2>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-4">
        {/* 處理中任務佇列：sticky 釘在捲動區頂部，捲動 Studio 時仍可見 */}
        {activeJobs.length > 0 && (
          <div className="sticky top-0 z-10 bg-panel border border-line rounded-2xl p-4 shadow-[0_8px_16px_-10px_rgba(0,0,0,0.25)]">
            <div className="flex items-center gap-2 mb-2">
              <span>⏳</span>
              <p className="text-sm font-medium">處理中任務（{activeJobs.length}）</p>
            </div>
            <div className="space-y-1.5">
              {activeJobs.map((a, i) => (
                <div key={a.id} className="flex items-center gap-2 text-xs">
                  {a.status === "processing" ? (
                    <span className="inline-block w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin shrink-0" />
                  ) : (
                    <span className="w-3 text-center text-ink-3 shrink-0">{i + 1}</span>
                  )}
                  <span className="truncate text-ink-2">{ARTIFACT_TYPE_LABELS[a.type] ?? a.type}</span>
                  <span className="ml-auto text-ink-3 shrink-0">
                    {a.status === "processing" ? (a.type === "nlm_export" ? "上傳中…" : "生成中…") : "排隊中"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 語音摘要 */}
        <div className="bg-soft rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <span>🎧</span>
            <p className="text-sm font-medium">語音摘要</p>
          </div>
          {!audioArtifact && (
            <>
              <p className="text-xs text-ink-3 leading-relaxed mb-3">
                兩位 AI 主持人根據你的來源進行深度對談
              </p>
              <button
                onClick={() => generateArtifact("audio")}
                disabled={disabled}
                className="w-full bg-primary text-white rounded-full py-2 text-sm font-medium hover:bg-primary-dark disabled:opacity-40 transition"
              >
                生成
              </button>
            </>
          )}
          {audioArtifact && isActive(audioArtifact) && (
            <p className="text-xs text-ink-3 py-2 flex items-center gap-2">
              <span className="inline-block w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              {audioArtifact.status === "queued" ? "排隊中…" : "正在生成語音摘要（約 1-3 分鐘，請勿關閉頁面）…"}
            </p>
          )}
          {audioArtifact?.status === "error" && (
            <div className="text-xs text-red-600 py-1">
              生成失敗：{audioArtifact.error}
              <button onClick={() => deleteArtifact(audioArtifact.id)} className="block mt-1 underline">
                移除後重試
              </button>
            </div>
          )}
          {audioArtifact?.status === "ready" && audioArtifact.data && (
            <div>
              <p className="text-xs text-ink-2 mb-2">{audioArtifact.title}</p>
              <audio controls className="w-full h-9" src={`/api/audio/${audioArtifact.data}`} />
              <button
                onClick={() => deleteArtifact(audioArtifact.id)}
                className="text-xs text-ink-3 hover:text-red-600 mt-2"
              >
                刪除並重新生成
              </button>
            </div>
          )}
        </div>

        {/* 心智圖 */}
        <div className="bg-soft rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <span>🧠</span>
            <p className="text-sm font-medium">心智圖</p>
          </div>
          {!mindmapArtifacts.some(isActive) && (
            <button
              onClick={() => generateArtifact("mindmap")}
              disabled={disabled}
              className="w-full border border-line bg-panel rounded-full py-2 text-sm font-medium text-primary hover:bg-chip/40 disabled:opacity-40 transition"
            >
              生成
            </button>
          )}
          {mindmapArtifacts.map((a) => (
            <div key={a.id} className="mt-1">
              {isActive(a) && (
                <p className="text-xs text-ink-3 py-1 flex items-center gap-2">
                  <span className="inline-block w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  {STATUS_LABEL[a.status]}
                </p>
              )}
              {a.status === "error" && (
                <div className="text-xs text-red-600 py-1">
                  生成失敗：{a.error}
                  <button onClick={() => deleteArtifact(a.id)} className="block mt-1 underline">移除後重試</button>
                </div>
              )}
              {a.status === "ready" && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setViewingMindmap(a)}
                    className="flex-1 text-left text-sm text-primary hover:underline truncate"
                  >
                    🗺️ {a.title}
                  </button>
                  <button onClick={() => deleteArtifact(a.id)} className="text-xs text-ink-3 hover:text-red-600" aria-label="刪除心智圖">
                    🗑
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* 簡報 */}
        <div className="bg-soft rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <span>📊</span>
            <p className="text-sm font-medium">簡報</p>
          </div>
          {!slidesArtifacts.some(isActive) && !showSlidesOpts && (
            <button
              onClick={() => setShowSlidesOpts(true)}
              disabled={disabled}
              className="w-full border border-line bg-panel rounded-full py-2 text-sm font-medium text-primary hover:bg-chip/40 disabled:opacity-40 transition"
            >
              生成
            </button>
          )}
          {!slidesArtifacts.some(isActive) && showSlidesOpts && (
            <div className="space-y-2 border border-line rounded-xl p-3 bg-panel">
              {imageProvider !== "notebooklm" && (
                <label className="flex items-center justify-between gap-2 text-xs text-ink-2">
                  簡報風格
                  <select
                    value={slideStyle}
                    onChange={(e) => setSlideStyle(e.target.value as "tech" | "mckinsey")}
                    className="border border-line rounded-lg px-2 py-1 bg-panel text-xs max-w-[170px]"
                  >
                    <option value="tech">科技感（深色）</option>
                    <option value="mckinsey">McKinsey（顧問報告）</option>
                  </select>
                </label>
              )}
              <label className="flex items-center justify-between gap-2 text-xs text-ink-2">
                生圖方式
                <select
                  value={imageProvider}
                  onChange={(e) => setImageProvider(e.target.value)}
                  className="border border-line rounded-lg px-2 py-1 bg-panel text-xs max-w-[170px]"
                >
                  <option value="nvidia">NVIDIA（免費額度）</option>
                  <option value="gemini">Gemini（需開通計費）</option>
                  <option value="pollinations">免費 API（Pollinations）</option>
                  <option value="notebooklm">NotebookLM 直接生成整份</option>
                </select>
              </label>
              {imageProvider !== "notebooklm" && (
                <label className="flex items-center justify-between gap-2 text-xs text-ink-2">
                  圖片張數（0 = 純文字）
                  <select
                    value={imageCount}
                    onChange={(e) => setImageCount(Number(e.target.value))}
                    className="border border-line rounded-lg px-2 py-1 bg-panel text-xs"
                  >
                    {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>{n} 張</option>
                    ))}
                  </select>
                </label>
              )}
              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => {
                    setShowSlidesOpts(false);
                    generateArtifact("slides", { imageProvider, imageCount, style: slideStyle });
                  }}
                  className="flex-1 bg-primary text-white rounded-full py-1.5 text-xs font-medium hover:bg-primary-dark transition"
                >
                  開始生成
                </button>
                <button
                  onClick={() => setShowSlidesOpts(false)}
                  className="px-3 text-xs text-ink-3 hover:text-ink-2"
                >
                  取消
                </button>
              </div>
            </div>
          )}
          {slidesArtifacts.map((a) => (
            <div key={a.id} className="mt-2">
              {isActive(a) && (
                <p className="text-xs text-ink-3 py-1 flex items-center gap-2">
                  <span className="inline-block w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  {a.status === "queued" ? "排隊中…" : "正在生成簡報（約 1-2 分鐘）…"}
                </p>
              )}
              {a.status === "error" && (
                <div className="text-xs text-red-600 py-1">
                  生成失敗：{a.error}
                  <button onClick={() => deleteArtifact(a.id)} className="block mt-1 underline">移除後重試</button>
                </div>
              )}
              {a.status === "ready" && a.data && (
                <div className="flex items-center gap-2">
                  <a
                    href={`/api/slides/${a.data}.html`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 text-left text-sm text-primary hover:underline truncate"
                  >
                    📊 {a.title}
                  </a>
                  <a
                    href={`/api/slides/${a.data}.pptx`}
                    className="text-xs text-ink-3 hover:text-primary shrink-0"
                    title="下載 PPTX"
                  >
                    下載
                  </a>
                  <button onClick={() => deleteArtifact(a.id)} className="text-xs text-ink-3 hover:text-red-600 shrink-0" aria-label="刪除簡報">
                    🗑
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* 筆記 */}
        <div>
          <p className="text-sm font-medium mb-2 px-1">筆記</p>
          <div className="grid grid-cols-2 gap-2 mb-3">
            {DOC_BUTTONS.map((b) => (
              <button
                key={b.type}
                onClick={() => generateDoc(b.type)}
                disabled={disabled || !!docBusy}
                className="border border-line rounded-xl py-2.5 px-2 text-xs font-medium text-ink-2 hover:bg-soft disabled:opacity-40 transition"
              >
                {docBusy === b.type ? "生成中…" : `${b.icon} ${b.label}`}
              </button>
            ))}
          </div>

          {error && <p className="text-xs text-red-600 mb-2">{error}</p>}

          {notes.length === 0 ? (
            <p className="text-xs text-ink-3 text-center py-6">
              儲存的筆記與生成的文件會顯示在這裡
            </p>
          ) : (
            <div className="space-y-2">
              {notes.map((n) => (
                <div
                  key={n.id}
                  onClick={() => openNote(n)}
                  className="group bg-panel border border-line rounded-xl p-3 cursor-pointer hover:shadow-sm transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium truncate">{n.title}</p>
                    <button
                      onClick={(e) => { e.stopPropagation(); deleteNote(n.id); }}
                      className="opacity-0 group-hover:opacity-100 text-ink-3 hover:text-red-600 text-xs shrink-0"
                      aria-label="刪除筆記"
                    >
                      🗑
                    </button>
                  </div>
                  <p className="text-xs text-ink-3 mt-1 line-clamp-2">{n.preview}</p>
                  <span className="inline-block text-[10px] text-ink-3 bg-soft rounded-full px-2 py-0.5 mt-2">
                    {NOTE_TYPE_LABELS[n.type] ?? n.type}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {viewingNote && (
        <Modal title={viewingNote.title} onClose={() => setViewingNote(null)} wide>
          <Markdown content={viewingNote.content} />
        </Modal>
      )}

      {viewingMindmap?.data && (
        <Modal title={`🗺️ ${viewingMindmap.title}`} onClose={() => setViewingMindmap(null)} wide>
          <MindmapView root={JSON.parse(viewingMindmap.data) as MindmapNode} />
        </Modal>
      )}
    </div>
  );
}
