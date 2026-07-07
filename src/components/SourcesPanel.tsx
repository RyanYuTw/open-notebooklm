"use client";

import { useRef, useState } from "react";
import Modal from "./Modal";
import { Source, SOURCE_ICONS } from "./types";

export default function SourcesPanel({
  sources,
  selected,
  onToggle,
  onToggleAll,
  onChanged,
  notebookId,
}: {
  sources: Source[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: (all: boolean) => void;
  onChanged: () => void;
  notebookId: string;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [viewing, setViewing] = useState<(Source & { content?: string }) | null>(null);

  async function viewSource(s: Source) {
    const res = await fetch(`/api/sources/${s.id}`);
    setViewing(await res.json());
  }

  async function deleteSource(id: string) {
    if (!confirm("刪除這個來源？")) return;
    await fetch(`/api/sources/${id}`, { method: "DELETE" });
    onChanged();
  }

  const allSelected = sources.length > 0 && sources.every((s) => selected.has(s.id));

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <h2 className="font-medium">來源</h2>
      </div>

      <div className="px-4 pb-3">
        <button
          onClick={() => setShowAdd(true)}
          className="w-full border border-line rounded-full py-2 text-sm font-medium text-primary hover:bg-soft transition"
        >
          ＋ 新增來源
        </button>
      </div>

      {sources.length > 0 && (
        <label className="flex items-center gap-2.5 px-5 py-1.5 text-xs text-ink-2 cursor-pointer">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={(e) => onToggleAll(e.target.checked)}
            className="w-4 h-4 accent-primary"
          />
          選取所有來源
        </label>
      )}

      <div className="flex-1 overflow-y-auto px-2 pb-3">
        {sources.length === 0 ? (
          <div className="text-center text-ink-3 text-sm px-6 py-12">
            <p className="text-3xl mb-3">📄</p>
            <p>儲存的來源會顯示在這裡</p>
            <p className="mt-1 text-xs leading-relaxed">點選上方「新增來源」加入 PDF、網站或文字</p>
          </div>
        ) : (
          sources.map((s) => (
            <div
              key={s.id}
              className="group flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-soft cursor-pointer"
              onClick={() => viewSource(s)}
            >
              <span className="text-base shrink-0">{SOURCE_ICONS[s.type] ?? "📄"}</span>
              <span className="flex-1 text-sm truncate" title={s.title}>
                {s.title}
              </span>
              {s.status === "processing" && (
                <span className="flex items-center gap-1.5 text-xs text-ink-3 shrink-0">
                  <span className="inline-block w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  處理中…
                </span>
              )}
              {s.status === "error" && (
                <span className="text-xs text-red-600 shrink-0" title={s.error ?? ""}>
                  錯誤
                </span>
              )}
              <button
                onClick={(e) => { e.stopPropagation(); deleteSource(s.id); }}
                className="opacity-0 group-hover:opacity-100 text-ink-3 hover:text-red-600 text-xs shrink-0 w-6 h-6 rounded-full hover:bg-line/60"
                aria-label="刪除來源"
              >
                🗑
              </button>
              <input
                type="checkbox"
                checked={selected.has(s.id)}
                onClick={(e) => e.stopPropagation()}
                onChange={() => onToggle(s.id)}
                className="w-4 h-4 accent-primary shrink-0"
              />
            </div>
          ))
        )}
      </div>

      {showAdd && (
        <AddSourceDialog
          notebookId={notebookId}
          onClose={() => setShowAdd(false)}
          onAdded={() => { setShowAdd(false); onChanged(); }}
        />
      )}

      {viewing && (
        <Modal title={`${SOURCE_ICONS[viewing.type] ?? "📄"} ${viewing.title}`} onClose={() => setViewing(null)} wide>
          {viewing.url && /^https?:\/\//i.test(viewing.url) && (
            <a href={viewing.url} target="_blank" rel="noreferrer" className="text-primary text-sm underline break-all">
              {viewing.url}
            </a>
          )}
          <pre className="whitespace-pre-wrap text-sm leading-relaxed mt-3 font-sans text-ink-2">
            {viewing.content}
          </pre>
        </Modal>
      )}
    </div>
  );
}

function AddSourceDialog({
  notebookId,
  onClose,
  onAdded,
}: {
  notebookId: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [tab, setTab] = useState<"file" | "url" | "text">("file");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [textTitle, setTextTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  async function submit(body: FormData | object) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/notebooks/${notebookId}/sources`, {
        method: "POST",
        ...(body instanceof FormData
          ? { body }
          : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "新增失敗");
      onAdded();
    } catch (e) {
      setError(e instanceof Error ? e.message : "新增失敗");
      setBusy(false);
    }
  }

  function uploadFiles(files: FileList | File[]) {
    const file = Array.from(files)[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    submit(fd);
  }

  const tabs = [
    { key: "file" as const, label: "上傳檔案", icon: "📄" },
    { key: "url" as const, label: "網站", icon: "🌐" },
    { key: "text" as const, label: "複製的文字", icon: "📋" },
  ];

  return (
    <Modal title="新增來源" onClose={onClose}>
      <p className="text-sm text-ink-2 mb-4 leading-relaxed">
        來源可讓 NotebookLM 根據對你最重要的資訊提供回覆。支援 PDF、純文字檔、網站文章與貼上的文字。
      </p>

      <div className="flex gap-2 mb-4">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 rounded-full text-sm font-medium border transition ${
              tab === t.key ? "bg-chip text-chip-ink border-transparent" : "border-line text-ink-2 hover:bg-soft"
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {tab === "file" && (
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); uploadFiles(e.dataTransfer.files); }}
          onClick={() => fileRef.current?.click()}
          className={`border-2 border-dashed rounded-2xl py-14 text-center cursor-pointer transition ${
            dragOver ? "border-primary bg-soft" : "border-line hover:bg-soft"
          }`}
        >
          <p className="text-3xl mb-2">⬆️</p>
          <p className="text-sm font-medium">拖曳檔案到這裡，或點擊選擇</p>
          <p className="text-xs text-ink-3 mt-1">支援 PDF、TXT、Markdown</p>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.txt,.md,.markdown"
            className="hidden"
            onChange={(e) => e.target.files && uploadFiles(e.target.files)}
          />
        </div>
      )}

      {tab === "url" && (
        <div>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="貼上網址，例如 https://example.com/article"
            className="w-full border border-line rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-primary"
            onKeyDown={(e) => e.key === "Enter" && url.trim() && submit({ type: "url", url: url.trim() })}
          />
          <button
            onClick={() => submit({ type: "url", url: url.trim() })}
            disabled={!url.trim() || busy}
            className="mt-4 bg-primary text-white rounded-full px-6 py-2.5 text-sm font-medium disabled:opacity-40 hover:bg-primary-dark transition"
          >
            插入
          </button>
        </div>
      )}

      {tab === "text" && (
        <div>
          <input
            value={textTitle}
            onChange={(e) => setTextTitle(e.target.value)}
            placeholder="標題（選填）"
            className="w-full border border-line rounded-xl px-4 py-2.5 text-sm mb-3 focus:outline-none focus:border-primary"
          />
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="在此貼上文字…"
            rows={8}
            className="w-full border border-line rounded-xl px-4 py-3 text-sm resize-none focus:outline-none focus:border-primary"
          />
          <button
            onClick={() => submit({ type: "text", text, title: textTitle })}
            disabled={!text.trim() || busy}
            className="mt-3 bg-primary text-white rounded-full px-6 py-2.5 text-sm font-medium disabled:opacity-40 hover:bg-primary-dark transition"
          >
            插入
          </button>
        </div>
      )}

      {busy && (
        <p className="flex items-center gap-2 text-sm text-ink-3 mt-4">
          <span className="inline-block w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          處理中（擷取內容＋建立索引）…
        </p>
      )}
      {error && <p className="text-sm text-red-600 mt-4">{error}</p>}
    </Modal>
  );
}
