# NotebookLM 本地復刻版

以 Next.js 全端打造的 NotebookLM 1:1 復刻，資料存本地 SQLite，API key 從 macOS Keychain 讀取（不落地）。

## 功能

- **來源管理**：上傳 PDF / TXT / Markdown、貼上網址（自動擷取正文）、貼上文字
- **RAG 問答**：向量檢索 + 來源限定回答，答案附可點擊的 `[n]` 引用晶片，點擊看原文片段
- **自動摘要**：加入來源後自動生成筆記本摘要、標題與 4 個建議問題
- **Studio 產出**：
  - 學習指南 / 簡報文件 / 常見問題 / 時間軸（存為筆記）
  - **語音摘要**：雙主持人 Podcast 對談（Gemini 多說話者 TTS）
  - **心智圖**：可縮放、拖曳、收合的互動式心智圖

## LLM Provider 鏈

依序 fallback，額度不足或逾時自動切換，並以 circuit breaker 冷卻失敗的 provider：

`Gemini → OpenAI → NVIDIA → OpenRouter`

- 對話/摘要：OpenAI 相容 `chat/completions` 介面
- 嵌入向量：Gemini `gemini-embedding-001`（768 維）→ OpenAI `text-embedding-3-small`
- TTS：Gemini `gemini-2.5-flash-preview-tts`（多說話者）→ OpenAI `gpt-4o-mini-tts`

API key 從 macOS Keychain 讀取（service 名稱見 `src/lib/keychain.ts`），也可用環境變數覆蓋（`GEMINI_API_KEY` 等）。

## 執行

```bash
npm install
npm run dev      # http://localhost:3000
```

資料庫與音檔存於 `data/`（已 gitignore）。

## 技術棧

- Next.js 16（App Router）+ TypeScript + Tailwind v4
- better-sqlite3（含向量 BLOB，暴力餘弦相似度檢索）
- pdf-parse、@mozilla/readability（內容擷取）
- react-markdown（引用晶片渲染）

## 架構備註

Studio 的語音摘要與心智圖採**同步生成**（在 request 主鏈完成），因 Next.js 16 會中斷 response 送出後未 await 的背景任務、且 `after()` 內的 patched fetch 會 hang。前端顯示 loading 並等待完成。
