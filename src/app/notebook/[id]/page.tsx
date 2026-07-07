"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ChatPanel from "@/components/ChatPanel";
import SourcesPanel from "@/components/SourcesPanel";
import StudioPanel from "@/components/StudioPanel";
import type { NotebookDetail } from "@/components/types";

export default function NotebookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<NotebookDetail | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editingTitle, setEditingTitle] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const knownSourceIds = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    const res = await fetch(`/api/notebooks/${id}`);
    if (!res.ok) return;
    const json: NotebookDetail = await res.json();
    setData(json);

    // 新來源預設勾選；已刪除的來源移除。ref 更新必須在 updater 外，
    // 否則 React StrictMode 雙呼叫 updater 會讓第二次看到已滿的 ref 而全部不勾。
    const newIds = json.sources.filter((s) => !knownSourceIds.current.has(s.id)).map((s) => s.id);
    const idSet = new Set(json.sources.map((s) => s.id));
    setSelected((prev) => {
      const next = new Set([...prev, ...newIds]);
      for (const sid of [...next]) if (!idSet.has(sid)) next.delete(sid);
      return next;
    });
    json.sources.forEach((s) => knownSourceIds.current.add(s.id));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // 來源處理中 or 摘要還沒生成時輪詢
  useEffect(() => {
    if (!data) return;
    const needPoll =
      data.sources.some((s) => s.status === "processing") ||
      (data.sources.some((s) => s.status === "ready") && !data.notebook.summary) ||
      data.artifacts.some((a) => a.status === "queued" || a.status === "processing");
    if (!needPoll) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [data, load]);

  async function saveTitle() {
    const title = titleRef.current?.value.trim();
    setEditingTitle(false);
    if (!title || title === data?.notebook.title) return;
    await fetch(`/api/notebooks/${id}`, { method: "PATCH", body: JSON.stringify({ title }) });
    load();
  }

  // 丟進背景佇列後立即回傳，狀態由輪詢 artifact.status 更新（見 src/lib/queue.ts）
  async function exportToNlm() {
    const readyCount = data?.sources.filter((s) => s.status === "ready").length ?? 0;
    const artifactCount =
      data?.artifacts.filter((a) => a.status === "ready" && a.type !== "nlm_export").length ?? 0;
    const artifactNote = artifactCount > 0 ? `與 ${artifactCount} 個產出（簡報/語音/心智圖）` : "";
    if (!confirm(`將此筆記本的 ${readyCount} 個來源${artifactNote}上傳至 Google NotebookLM？`)) return;
    try {
      const res = await fetch(`/api/notebooks/${id}/export-nlm`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "上傳失敗");
      load();
    } catch (e) {
      alert(e instanceof Error ? e.message : "上傳失敗");
    }
  }

  async function saveNote(content: string) {
    await fetch(`/api/notebooks/${id}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: content.replace(/[#*`\n]/g, " ").trim().slice(0, 40), content }),
    });
    load();
  }

  if (!data) {
    return <div className="flex-1 flex items-center justify-center text-ink-3">載入中…</div>;
  }

  return (
    <div className="h-full flex flex-col">
      <header className="h-16 shrink-0 flex items-center gap-3 px-5">
        <Link href="/" className="flex items-center gap-2 text-ink-2 hover:bg-soft rounded-full px-2 py-1.5">
          <span className="text-xl">📔</span>
        </Link>
        {editingTitle ? (
          <input
            ref={titleRef}
            defaultValue={data.notebook.title}
            autoFocus
            onBlur={saveTitle}
            onKeyDown={(e) => e.key === "Enter" && saveTitle()}
            className="text-lg font-medium bg-panel border border-line rounded-lg px-2 py-1 focus:outline-none focus:border-primary"
          />
        ) : (
          <button
            onClick={() => setEditingTitle(true)}
            className="text-lg font-medium hover:bg-soft rounded-lg px-2 py-1 truncate max-w-[50vw]"
            title="點擊重新命名"
          >
            {data.notebook.emoji} {data.notebook.title}
          </button>
        )}
        {(() => {
          const nlmExport = data.artifacts.find((a) => a.type === "nlm_export");
          const active = nlmExport?.status === "queued" || nlmExport?.status === "processing";
          return (
            <div className="ml-auto flex items-center gap-3">
              {nlmExport?.status === "ready" && nlmExport.data && (
                <a
                  href={nlmExport.data}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-primary hover:underline"
                  title={nlmExport.title ?? ""}
                >
                  在 NotebookLM 開啟 ↗
                </a>
              )}
              {nlmExport?.status === "error" && (
                <span className="text-xs text-red-600" title={nlmExport.error ?? ""}>
                  上傳失敗
                </span>
              )}
              <button
                onClick={exportToNlm}
                disabled={active || data.sources.every((s) => s.status !== "ready")}
                className="text-sm border border-line rounded-full px-4 py-1.5 text-ink-2 hover:bg-soft disabled:opacity-40 transition"
                title="在 Google NotebookLM 建立同名筆記本並上傳所有來源"
              >
                {active ? (
                  <span className="flex items-center gap-2">
                    <span className="inline-block w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                    {nlmExport?.status === "queued" ? "排隊中…" : "上傳中…"}
                  </span>
                ) : (
                  "⬆️ 上傳至 NotebookLM"
                )}
              </button>
            </div>
          );
        })()}
      </header>

      <main className="flex-1 min-h-0 flex gap-4 px-4 pb-4">
        <section className="w-[290px] shrink-0 bg-panel border border-line rounded-2xl overflow-hidden">
          <SourcesPanel
            sources={data.sources}
            selected={selected}
            onToggle={(sid) =>
              setSelected((prev) => {
                const next = new Set(prev);
                if (next.has(sid)) next.delete(sid);
                else next.add(sid);
                return next;
              })
            }
            onToggleAll={(all) => setSelected(all ? new Set(data.sources.map((s) => s.id)) : new Set())}
            onChanged={load}
            notebookId={id}
          />
        </section>

        <section className="flex-1 min-w-0 bg-panel border border-line rounded-2xl overflow-hidden">
          <ChatPanel
            notebook={data.notebook}
            messages={data.messages}
            selectedSourceIds={[...selected]}
            sourceCount={data.sources.filter((s) => s.status === "ready").length}
            onSaveNote={saveNote}
            onRefresh={load}
          />
        </section>

        <section className="w-[320px] shrink-0 bg-panel border border-line rounded-2xl overflow-hidden">
          <StudioPanel
            notebookId={id}
            notes={data.notes}
            artifacts={data.artifacts}
            sourceCount={data.sources.filter((s) => s.status === "ready").length}
            onRefresh={load}
          />
        </section>
      </main>
    </div>
  );
}
