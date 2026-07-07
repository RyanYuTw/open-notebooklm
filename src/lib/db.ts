import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const DATA_DIR = path.join(process.cwd(), "data");
export const AUDIO_DIR = path.join(DATA_DIR, "audio");
export const SLIDES_DIR = path.join(DATA_DIR, "slides");

let _db: Database.Database | null = null;

export function db(): Database.Database {
  if (_db) return _db;
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  fs.mkdirSync(SLIDES_DIR, { recursive: true });
  _db = new Database(path.join(DATA_DIR, "app.db"));
  _db.pragma("journal_mode = WAL");
  _db.exec(`
    CREATE TABLE IF NOT EXISTS notebooks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      emoji TEXT DEFAULT '📓',
      summary TEXT,
      suggested_questions TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS sources (
      id TEXT PRIMARY KEY,
      notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
      type TEXT NOT NULL,            -- text | url | pdf | file
      title TEXT NOT NULL,
      url TEXT,
      content TEXT,
      status TEXT DEFAULT 'ready',   -- processing | ready | error
      error TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS chunks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL,
      text TEXT NOT NULL,
      embedding BLOB,
      embed_model TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_chunks_source ON chunks(source_id);
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
      role TEXT NOT NULL,            -- user | assistant
      content TEXT NOT NULL,
      citations TEXT,                -- JSON
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
      type TEXT DEFAULT 'note',      -- note | briefing | study_guide | faq | timeline
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS artifacts (
      id TEXT PRIMARY KEY,
      notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
      type TEXT NOT NULL,            -- audio | mindmap | slides
      status TEXT DEFAULT 'queued',  -- queued | processing | ready | error
      title TEXT,
      data TEXT,                     -- mindmap JSON / audio file name
      error TEXT,
      options TEXT,                  -- 生成選項 JSON（如簡報的生圖 provider/張數）
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);
  // 既有資料庫的欄位遷移（CREATE TABLE IF NOT EXISTS 不會補新欄位）
  const artifactCols = _db.prepare("PRAGMA table_info(artifacts)").all() as { name: string }[];
  if (!artifactCols.some((c) => c.name === "options")) {
    _db.exec("ALTER TABLE artifacts ADD COLUMN options TEXT");
  }
  _db.pragma("foreign_keys = ON");
  return _db;
}

export function uid() {
  return crypto.randomUUID();
}

export function touchNotebook(id: string) {
  db().prepare("UPDATE notebooks SET updated_at = datetime('now') WHERE id = ?").run(id);
}
