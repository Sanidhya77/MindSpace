import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");
import { getDataDir } from "./config";
import { decryptSecret, encryptSecret } from "./crypto";
import type {
  AiStatus,
  CaptureItem,
  ItemStatus,
  ItemType,
  PairedDevice,
  SearchFilters,
  StorageMode,
  UserAccount,
} from "./types";

let cachedDb: DatabaseSyncType | null = null;
let cachedDbPath: string | null = null;

export function getDb(): DatabaseSyncType {
  const dataDir = getDataDir();
  const dbPath = path.join(dataDir, "savelater.db");

  if (cachedDb && cachedDbPath === dbPath) {
    return cachedDb;
  }

  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      name TEXT NOT NULL,
      avatar_url TEXT,
      mode TEXT NOT NULL,
      ai_opt_in INTEGER NOT NULL DEFAULT 0,
      drive_folder_id TEXT,
      drive_sheet_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS oauth_tokens (
      user_id TEXT PRIMARY KEY,
      access_token_enc TEXT NOT NULL,
      refresh_token_enc TEXT,
      expires_at INTEGER NOT NULL,
      scope TEXT,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS pairing_codes (
      code TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      code_challenge TEXT,
      device_name TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS device_tokens (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      device_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_used_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS items (
      id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      capture_time TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      source_url TEXT NOT NULL DEFAULT '',
      user_note TEXT NOT NULL DEFAULT '',
      raw_text TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      drive_file_id TEXT,
      drive_web_view_link TEXT,
      local_file_name TEXT,
      mime_type TEXT,
      file_size INTEGER,
      status TEXT NOT NULL,
      last_error TEXT,
      extracted_text TEXT NOT NULL DEFAULT '',
      ai_summary TEXT NOT NULL DEFAULT '',
      ai_status TEXT NOT NULL DEFAULT 'disabled',
      ai_error TEXT,
      source_app TEXT,
      storage_mode TEXT NOT NULL,
      sheet_row_number INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (id, user_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_items_user_time ON items(user_id, capture_time DESC);
  `);

  cachedDb = db;
  cachedDbPath = dbPath;
  return db;
}

export function resetDbForTests() {
  if (cachedDb) {
    try {
      cachedDb.close();
    } catch {
      // ignore
    }
  }
  cachedDb = null;
  cachedDbPath = null;
}

function mapUser(row: Record<string, unknown>): UserAccount {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    mode: String(row.mode) as StorageMode,
    aiOptIn: Boolean(row.ai_opt_in),
    driveFolderId: row.drive_folder_id ? String(row.drive_folder_id) : null,
    driveSheetId: row.drive_sheet_id ? String(row.drive_sheet_id) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapItem(row: Record<string, unknown>): CaptureItem {
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(String(row.tags_json || "[]"));
    if (Array.isArray(parsed)) {
      tags = parsed.map((t) => String(t));
    }
  } catch {
    tags = [];
  }
  return {
    id: String(row.id),
    userId: String(row.user_id),
    captureTime: String(row.capture_time),
    type: String(row.type) as ItemType,
    title: String(row.title ?? ""),
    sourceUrl: String(row.source_url ?? ""),
    userNote: String(row.user_note ?? ""),
    rawText: String(row.raw_text ?? ""),
    tags,
    driveFileId: row.drive_file_id ? String(row.drive_file_id) : null,
    driveWebViewLink: row.drive_web_view_link
      ? String(row.drive_web_view_link)
      : null,
    localFileName: row.local_file_name ? String(row.local_file_name) : null,
    mimeType: row.mime_type ? String(row.mime_type) : null,
    fileSize:
      typeof row.file_size === "number" ? row.file_size : null,
    status: String(row.status) as ItemStatus,
    lastError: row.last_error ? String(row.last_error) : null,
    extractedText: String(row.extracted_text ?? ""),
    aiSummary: String(row.ai_summary ?? ""),
    aiStatus: String(row.ai_status ?? "disabled") as AiStatus,
    aiError: row.ai_error ? String(row.ai_error) : null,
    sourceApp: row.source_app ? String(row.source_app) : null,
    storageMode: String(row.storage_mode) as StorageMode,
    sheetRowNumber:
      typeof row.sheet_row_number === "number" ? row.sheet_row_number : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function getUserById(userId: string): UserAccount | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(userId) as Record<string, unknown> | undefined;
  return row ? mapUser(row) : null;
}

export function upsertUser(input: {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  mode: StorageMode;
}): UserAccount {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = getUserById(input.id);
  if (existing) {
    db.prepare(
      `UPDATE users SET email = ?, name = ?, avatar_url = ?, mode = ?, updated_at = ? WHERE id = ?`
    ).run(
      input.email,
      input.name,
      input.avatarUrl ?? existing.avatarUrl,
      input.mode,
      now,
      input.id
    );
    return getUserById(input.id)!;
  }

  db.prepare(
    `INSERT INTO users (id, email, name, avatar_url, mode, ai_opt_in, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(
    input.id,
    input.email,
    input.name,
    input.avatarUrl ?? null,
    input.mode,
    now,
    now
  );
  return getUserById(input.id)!;
}

export function updateUserSettings(
  userId: string,
  updates: {
    aiOptIn?: boolean;
    driveFolderId?: string | null;
    driveSheetId?: string | null;
  }
): UserAccount | null {
  const db = getDb();
  const existing = getUserById(userId);
  if (!existing) return null;
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE users SET ai_opt_in = ?, drive_folder_id = ?, drive_sheet_id = ?, updated_at = ? WHERE id = ?`
  ).run(
    updates.aiOptIn !== undefined
      ? updates.aiOptIn
        ? 1
        : 0
      : existing.aiOptIn
        ? 1
        : 0,
    updates.driveFolderId !== undefined
      ? updates.driveFolderId
      : existing.driveFolderId,
    updates.driveSheetId !== undefined
      ? updates.driveSheetId
      : existing.driveSheetId,
    now,
    userId
  );
  return getUserById(userId);
}

export function saveOAuthTokens(
  userId: string,
  tokens: {
    accessToken: string;
    refreshToken?: string | null;
    expiresAt: number;
    scope?: string | null;
  }
) {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = getOAuthTokens(userId);
  const refreshToStore = tokens.refreshToken ?? existing?.refreshToken ?? null;
  db.prepare(
    `INSERT INTO oauth_tokens (user_id, access_token_enc, refresh_token_enc, expires_at, scope, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       access_token_enc = excluded.access_token_enc,
       refresh_token_enc = COALESCE(excluded.refresh_token_enc, oauth_tokens.refresh_token_enc),
       expires_at = excluded.expires_at,
       scope = COALESCE(excluded.scope, oauth_tokens.scope),
       updated_at = excluded.updated_at`
  ).run(
    userId,
    encryptSecret(tokens.accessToken),
    refreshToStore ? encryptSecret(refreshToStore) : null,
    tokens.expiresAt,
    tokens.scope ?? existing?.scope ?? null,
    now
  );
}

export function getOAuthTokens(userId: string): {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  scope: string | null;
} | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM oauth_tokens WHERE user_id = ?")
    .get(userId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    accessToken: decryptSecret(String(row.access_token_enc)),
    refreshToken: row.refresh_token_enc
      ? decryptSecret(String(row.refresh_token_enc))
      : null,
    expiresAt: Number(row.expires_at),
    scope: row.scope ? String(row.scope) : null,
  };
}

export function createPairingCode(input: {
  code: string;
  userId: string;
  codeChallenge?: string | null;
  deviceName: string;
  expiresAt: number;
}) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO pairing_codes (code, user_id, code_challenge, device_name, expires_at, used, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`
  ).run(
    input.code,
    input.userId,
    input.codeChallenge ?? null,
    input.deviceName,
    input.expiresAt,
    now
  );
}

export function consumePairingCode(code: string): {
  userId: string;
  codeChallenge: string | null;
  deviceName: string;
} | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM pairing_codes WHERE code = ?")
    .get(code) as Record<string, unknown> | undefined;
  if (!row) return null;
  if (Number(row.used) !== 0) return null;
  if (Date.now() > Number(row.expires_at)) return null;
  db.prepare("UPDATE pairing_codes SET used = 1 WHERE code = ?").run(code);
  return {
    userId: String(row.user_id),
    codeChallenge: row.code_challenge ? String(row.code_challenge) : null,
    deviceName: String(row.device_name),
  };
}

export function createDeviceToken(input: {
  id: string;
  tokenHash: string;
  userId: string;
  deviceName: string;
}) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO device_tokens (id, token_hash, user_id, device_name, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(input.id, input.tokenHash, input.userId, input.deviceName, now);
}

export function findDeviceByTokenHash(tokenHash: string): {
  id: string;
  userId: string;
  deviceName: string;
} | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM device_tokens WHERE token_hash = ?")
    .get(tokenHash) as Record<string, unknown> | undefined;
  if (!row) return null;
  const now = new Date().toISOString();
  db.prepare("UPDATE device_tokens SET last_used_at = ? WHERE id = ?").run(
    now,
    String(row.id)
  );
  return {
    id: String(row.id),
    userId: String(row.user_id),
    deviceName: String(row.device_name),
  };
}

export function listPairedDevices(userId: string): PairedDevice[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT id, user_id, device_name, created_at, last_used_at FROM device_tokens WHERE user_id = ? ORDER BY created_at DESC"
    )
    .all(userId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    deviceName: String(r.device_name),
    createdAt: String(r.created_at),
    lastUsedAt: r.last_used_at ? String(r.last_used_at) : null,
  }));
}

export function revokePairedDevice(userId: string, deviceId: string): boolean {
  const db = getDb();
  const res = db
    .prepare("DELETE FROM device_tokens WHERE id = ? AND user_id = ?")
    .run(deviceId, userId);
  return Number(res.changes) > 0;
}

export function getItemById(userId: string, itemId: string): CaptureItem | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM items WHERE id = ? AND user_id = ?")
    .get(itemId, userId) as Record<string, unknown> | undefined;
  return row ? mapItem(row) : null;
}

export function listItems(
  userId: string,
  filters: SearchFilters = {}
): CaptureItem[] {
  const db = getDb();
  const clauses: string[] = ["user_id = ?"];
  const params: (string | number)[] = [userId];

  if (filters.type && filters.type !== "all") {
    clauses.push("type = ?");
    params.push(filters.type);
  }

  if (filters.status && filters.status !== "all") {
    clauses.push("status = ?");
    params.push(filters.status);
  }

  const q = filters.q?.trim().toLowerCase();
  if (q) {
    const pattern = `%${q}%`;
    clauses.push(
      `(LOWER(title) LIKE ? OR LOWER(user_note) LIKE ? OR LOWER(source_url) LIKE ? OR LOWER(raw_text) LIKE ? OR LOWER(tags_json) LIKE ? OR LOWER(extracted_text) LIKE ? OR LOWER(ai_summary) LIKE ?)`
    );
    params.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern);
  }

  const sql = `SELECT * FROM items WHERE ${clauses.join(" AND ")} ORDER BY capture_time DESC, created_at DESC`;
  const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  return rows.map(mapItem);
}

export function upsertItem(item: CaptureItem): CaptureItem {
  const db = getDb();
  db.prepare(
    `INSERT INTO items (
      id, user_id, capture_time, type, title, source_url, user_note, raw_text,
      tags_json, drive_file_id, drive_web_view_link, local_file_name, mime_type,
      file_size, status, last_error, extracted_text, ai_summary, ai_status,
      ai_error, source_app, storage_mode, sheet_row_number, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id, user_id) DO UPDATE SET
      capture_time = excluded.capture_time,
      type = excluded.type,
      title = excluded.title,
      source_url = excluded.source_url,
      user_note = excluded.user_note,
      raw_text = excluded.raw_text,
      tags_json = excluded.tags_json,
      drive_file_id = excluded.drive_file_id,
      drive_web_view_link = excluded.drive_web_view_link,
      local_file_name = excluded.local_file_name,
      mime_type = excluded.mime_type,
      file_size = excluded.file_size,
      status = excluded.status,
      last_error = excluded.last_error,
      extracted_text = excluded.extracted_text,
      ai_summary = excluded.ai_summary,
      ai_status = excluded.ai_status,
      ai_error = excluded.ai_error,
      source_app = excluded.source_app,
      storage_mode = excluded.storage_mode,
      sheet_row_number = excluded.sheet_row_number,
      updated_at = excluded.updated_at`
  ).run(
    item.id,
    item.userId,
    item.captureTime,
    item.type,
    item.title,
    item.sourceUrl,
    item.userNote,
    item.rawText,
    JSON.stringify(item.tags),
    item.driveFileId,
    item.driveWebViewLink,
    item.localFileName,
    item.mimeType,
    item.fileSize,
    item.status,
    item.lastError,
    item.extractedText,
    item.aiSummary,
    item.aiStatus,
    item.aiError,
    item.sourceApp,
    item.storageMode,
    item.sheetRowNumber,
    item.createdAt,
    item.updatedAt
  );
  return getItemById(item.userId, item.id)!;
}

export function deleteItem(userId: string, itemId: string): boolean {
  const db = getDb();
  const res = db
    .prepare("DELETE FROM items WHERE id = ? AND user_id = ?")
    .run(itemId, userId);
  return Number(res.changes) > 0;
}
