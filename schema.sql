-- Circuit Simulator Database Schema

-- ユーザーテーブル
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,           -- Firebase UID
  email TEXT NOT NULL,
  display_name TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- コースファイルテーブル
CREATE TABLE IF NOT EXISTS course_files (
  id TEXT PRIMARY KEY,           -- UUID
  user_id TEXT NOT NULL,         -- Firebase UID
  name TEXT NOT NULL,            -- ファイル名（表示用）
  r2_key TEXT NOT NULL,          -- R2のオブジェクトキー
  is_shared INTEGER DEFAULT 0,   -- 共有フラグ (0/1)
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- ユーザーごとのファイル名ユニーク制約
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_name ON course_files(user_id, name);

-- 共有ファイル検索用インデックス
CREATE INDEX IF NOT EXISTS idx_shared ON course_files(is_shared) WHERE is_shared = 1;
