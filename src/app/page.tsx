"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Notebook } from "@/components/types";

export default function HomePage() {
  const router = useRouter();
  const [notebooks, setNotebooks] = useState<Notebook[] | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/notebooks");
    if (!res.ok) return;
    setNotebooks(await res.json());
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const close = () => setMenuFor(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  async function createNotebook() {
    setCreating(true);
    try {
      const res = await fetch("/api/notebooks", { method: "POST", body: JSON.stringify({}) });
      if (!res.ok) return;
      const { id } = await res.json();
      router.push(`/notebook/${id}`);
    } finally {
      setCreating(false);
    }
  }

  async function deleteNotebook(id: string) {
    if (!confirm("確定要刪除這個筆記本嗎？所有來源與對話都會一併刪除。")) return;
    await fetch(`/api/notebooks/${id}`, { method: "DELETE" });
    load();
  }

  async function renameNotebook(nb: Notebook) {
    const title = prompt("重新命名筆記本", nb.title);
    if (!title?.trim()) return;
    await fetch(`/api/notebooks/${nb.id}`, { method: "PATCH", body: JSON.stringify({ title }) });
    load();
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <header className="sticky top-0 z-10 bg-page/90 backdrop-blur border-b border-line">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center gap-3">
          <span className="text-[22px]">📔</span>
          <h1 className="text-xl font-medium tracking-tight">NotebookLM</h1>
          <span className="text-xs text-ink-3 border border-line rounded-full px-2 py-0.5 ml-1">本地版</span>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-10">
        <h2 className="text-3xl font-medium mb-8">歡迎使用 NotebookLM</h2>

        <div className="flex items-center justify-between mb-5">
          <h3 className="text-lg font-medium">我的筆記本</h3>
          <button
            onClick={createNotebook}
            disabled={creating}
            className="flex items-center gap-2 bg-ink text-white rounded-full px-5 py-2.5 text-sm font-medium hover:opacity-85 disabled:opacity-50 transition"
          >
            <span className="text-lg leading-none">+</span> 建立新筆記本
          </button>
        </div>

        {notebooks === null ? (
          <p className="text-ink-3 text-sm py-10">載入中…</p>
        ) : notebooks.length === 0 ? (
          <div className="border border-dashed border-line rounded-2xl py-20 text-center text-ink-3">
            <p className="text-4xl mb-3">📔</p>
            <p>還沒有筆記本，點右上角「建立新筆記本」開始。</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {notebooks.map((nb) => (
              <div
                key={nb.id}
                onClick={() => router.push(`/notebook/${nb.id}`)}
                className="relative bg-panel border border-line rounded-2xl p-5 h-44 flex flex-col cursor-pointer hover:shadow-md transition-shadow"
              >
                <div className="flex items-start justify-between">
                  <span className="text-3xl">{nb.emoji}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuFor(menuFor === nb.id ? null : nb.id);
                    }}
                    className="w-8 h-8 rounded-full hover:bg-soft text-ink-3 text-lg leading-none"
                    aria-label="更多動作"
                  >
                    ⋮
                  </button>
                </div>
                <p className="font-medium mt-3 line-clamp-2 leading-snug">{nb.title}</p>
                <p className="text-xs text-ink-3 mt-auto">
                  {new Date(nb.updated_at + "Z").toLocaleDateString("zh-TW")} · {nb.source_count ?? 0} 個來源
                </p>

                {menuFor === nb.id && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-3 top-12 z-20 bg-panel border border-line rounded-xl shadow-lg py-1 w-36 text-sm"
                  >
                    <button onClick={() => { setMenuFor(null); renameNotebook(nb); }} className="w-full text-left px-4 py-2 hover:bg-soft">
                      ✏️ 重新命名
                    </button>
                    <button onClick={() => { setMenuFor(null); deleteNotebook(nb.id); }} className="w-full text-left px-4 py-2 hover:bg-soft text-red-700">
                      🗑️ 刪除
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
