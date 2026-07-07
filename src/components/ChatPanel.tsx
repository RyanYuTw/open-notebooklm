"use client";

import { useEffect, useRef, useState } from "react";
import Markdown from "./Markdown";
import { Citation, Message, Notebook } from "./types";

interface LocalMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: Citation[];
}

export default function ChatPanel({
  notebook,
  messages,
  selectedSourceIds,
  sourceCount,
  onSaveNote,
  onRefresh,
}: {
  notebook: Notebook;
  messages: Message[];
  selectedSourceIds: string[];
  sourceCount: number;
  onSaveNote: (content: string) => void;
  onRefresh: () => void;
}) {
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<string | null>(null); // 送出中的問題
  const [error, setError] = useState<string | null>(null);
  const [activeCitation, setActiveCitation] = useState<Citation | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const localMessages: LocalMessage[] = messages.map((m) => ({
    id: m.id,
    role: m.role,
    content: m.content,
    citations: m.citations ? JSON.parse(m.citations) : [],
  }));

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, pending]);

  async function ask(question: string) {
    if (!question.trim() || pending) return;
    if (selectedSourceIds.length === 0) {
      setError("請先在左側選取至少一個來源");
      return;
    }
    setError(null);
    setPending(question);
    setInput("");
    try {
      const res = await fetch(`/api/notebooks/${notebook.id}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, sourceIds: selectedSourceIds }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "回答失敗");
      onRefresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "回答失敗");
    } finally {
      setPending(null);
    }
  }

  async function clearChat() {
    if (!confirm("清除所有對話紀錄？")) return;
    await fetch(`/api/notebooks/${notebook.id}/chat`, { method: "DELETE" });
    onRefresh();
  }

  const suggestions: string[] = notebook.suggested_questions
    ? JSON.parse(notebook.suggested_questions)
    : [];

  return (
    <div className="flex flex-col h-full relative">
      <div className="flex items-center justify-between px-5 pt-4 pb-2">
        <h2 className="font-medium">對話</h2>
        {localMessages.length > 0 && (
          <button onClick={clearChat} className="text-xs text-ink-3 hover:text-ink-2">
            清除對話
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-5 pb-4">
        {sourceCount === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-ink-3">
            <p className="text-4xl mb-4">💬</p>
            <p className="font-medium text-ink-2">新增來源即可開始</p>
            <p className="text-sm mt-1">加入來源後，NotebookLM 會依據來源內容回答你的問題</p>
          </div>
        ) : (
          <>
            {notebook.summary && (
              <div className="bg-soft rounded-2xl p-5 mb-4">
                <p className="text-xs font-medium text-ink-3 mb-1.5">
                  {notebook.emoji} {notebook.title} · {sourceCount} 個來源
                </p>
                <p className="text-sm leading-relaxed text-ink-2">{notebook.summary}</p>
              </div>
            )}

            {localMessages.map((m) =>
              m.role === "user" ? (
                <div key={m.id} className="flex justify-end my-3">
                  <div className="bg-user-bubble rounded-2xl rounded-tr-md px-4 py-2.5 max-w-[85%] text-sm leading-relaxed">
                    {m.content}
                  </div>
                </div>
              ) : (
                <div key={m.id} className="my-4 group">
                  <Markdown
                    content={m.content}
                    hasCitation={(n) => m.citations.some((c) => c.n === n)}
                    onCite={(n) => {
                      const c = m.citations.find((c) => c.n === n);
                      if (c) setActiveCitation(c);
                    }}
                  />
                  <div className="mt-2 opacity-0 group-hover:opacity-100 transition">
                    <button
                      onClick={() => onSaveNote(m.content)}
                      className="text-xs text-primary border border-line rounded-full px-3 py-1 hover:bg-soft"
                    >
                      📌 儲存至筆記
                    </button>
                  </div>
                </div>
              )
            )}

            {pending && (
              <>
                <div className="flex justify-end my-3">
                  <div className="bg-user-bubble rounded-2xl rounded-tr-md px-4 py-2.5 max-w-[85%] text-sm">
                    {pending}
                  </div>
                </div>
                <div className="flex gap-1.5 items-center my-4 px-1">
                  <span className="typing-dot w-2 h-2 rounded-full bg-primary" />
                  <span className="typing-dot w-2 h-2 rounded-full bg-primary" />
                  <span className="typing-dot w-2 h-2 rounded-full bg-primary" />
                </div>
              </>
            )}
            <div ref={bottomRef} />
          </>
        )}
      </div>

      {/* 建議問題 */}
      {sourceCount > 0 && suggestions.length > 0 && localMessages.length === 0 && !pending && (
        <div className="px-5 pb-2 flex flex-wrap gap-2">
          {suggestions.map((q, i) => (
            <button
              key={i}
              onClick={() => ask(q)}
              className="text-xs bg-soft hover:bg-chip text-ink-2 rounded-full px-3.5 py-2 transition text-left"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {error && <p className="px-5 pb-1 text-xs text-red-600">{error}</p>}

      {/* 輸入框 */}
      <div className="px-5 pb-4 pt-1">
        <div className="flex items-center gap-2 border border-line rounded-full pl-5 pr-2 py-1.5 bg-panel focus-within:border-primary transition">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && ask(input)}
            placeholder={sourceCount === 0 ? "請先新增來源" : "開始輸入內容…"}
            disabled={sourceCount === 0 || !!pending}
            className="flex-1 text-sm py-2 focus:outline-none bg-transparent disabled:opacity-50"
          />
          <span className="text-xs text-ink-3 shrink-0">{selectedSourceIds.length} 個來源</span>
          <button
            onClick={() => ask(input)}
            disabled={!input.trim() || !!pending || sourceCount === 0}
            className="w-9 h-9 rounded-full bg-primary text-white disabled:opacity-30 hover:bg-primary-dark transition shrink-0"
            aria-label="送出"
          >
            ➤
          </button>
        </div>
      </div>

      {/* 引用內容浮層 */}
      {activeCitation && (
        <div className="absolute inset-x-4 bottom-20 z-30 bg-panel border border-line rounded-2xl shadow-xl p-4 max-h-72 overflow-y-auto">
          <div className="flex items-start justify-between mb-2">
            <p className="text-sm font-medium">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-chip text-chip-ink text-[10px] mr-2">
                {activeCitation.n}
              </span>
              {activeCitation.sourceTitle}
            </p>
            <button onClick={() => setActiveCitation(null)} className="text-ink-3 hover:text-ink px-1" aria-label="關閉引用">
              ✕
            </button>
          </div>
          <p className="text-sm text-ink-2 leading-relaxed whitespace-pre-wrap">{activeCitation.text}</p>
        </div>
      )}
    </div>
  );
}
