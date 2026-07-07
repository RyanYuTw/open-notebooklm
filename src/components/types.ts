export interface Notebook {
  id: string;
  title: string;
  emoji: string;
  summary: string | null;
  suggested_questions: string | null;
  created_at: string;
  updated_at: string;
  source_count?: number;
}

export interface Source {
  id: string;
  type: string;
  title: string;
  url: string | null;
  status: string;
  error: string | null;
  created_at: string;
}

export interface Citation {
  n: number;
  sourceId: string;
  sourceTitle: string;
  text: string;
}

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: string | null;
  created_at: string;
}

export interface Note {
  id: string;
  type: string;
  title: string;
  preview?: string;
  content?: string;
  created_at: string;
}

export interface Artifact {
  id: string;
  type: "audio" | "mindmap" | "slides" | "nlm_export";
  status: "queued" | "processing" | "ready" | "error";
  title: string | null;
  data: string | null;
  error: string | null;
  created_at: string;
}

export interface NotebookDetail {
  notebook: Notebook;
  sources: Source[];
  messages: Message[];
  notes: Note[];
  artifacts: Artifact[];
}

export const NOTE_TYPE_LABELS: Record<string, string> = {
  note: "筆記",
  briefing: "簡報文件",
  study_guide: "學習指南",
  faq: "常見問題",
  timeline: "時間軸",
};

export const ARTIFACT_TYPE_LABELS: Record<string, string> = {
  audio: "🎧 語音摘要",
  mindmap: "🧠 心智圖",
  slides: "📊 簡報",
  nlm_export: "⬆️ 上傳至 NotebookLM",
};

export const SOURCE_ICONS: Record<string, string> = {
  pdf: "📕",
  url: "🌐",
  text: "📋",
  file: "📄",
};
