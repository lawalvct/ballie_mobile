import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';

const DATABASE_NAME = 'ballie.db';
const DATABASE_KEY = 'ballie.database.key.v1';
let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getEncryptionKey(): Promise<string> {
  const existing = await SecureStore.getItemAsync(DATABASE_KEY);
  if (existing) return existing;
  const bytes = await Crypto.getRandomBytesAsync(32);
  const key = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(DATABASE_KEY, key, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return key;
}

async function openDatabase(): Promise<SQLite.SQLiteDatabase> {
  const key = await getEncryptionKey();
  const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
  await db.execAsync(`PRAGMA key = "x'${key}'";`);
  await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  await migrate(db);
  return db;
}

async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      applied_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_state (
      tenant_slug TEXT NOT NULL,
      table_name TEXT NOT NULL,
      last_pulled_at TEXT,
      PRIMARY KEY (tenant_slug, table_name)
    );
    CREATE TABLE IF NOT EXISTS sync_records (
      tenant_slug TEXT NOT NULL,
      table_name TEXT NOT NULL,
      sync_uuid TEXT NOT NULL,
      server_id TEXT,
      server_version INTEGER,
      payload_json TEXT NOT NULL,
      updated_at TEXT,
      PRIMARY KEY (tenant_slug, table_name, sync_uuid)
    );
    CREATE INDEX IF NOT EXISTS sync_records_lookup
      ON sync_records (tenant_slug, table_name, updated_at);
    CREATE TABLE IF NOT EXISTS outbox (
      client_mutation_id TEXT PRIMARY KEY NOT NULL,
      tenant_slug TEXT NOT NULL,
      table_name TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
      sync_uuid TEXT NOT NULL,
      data_json TEXT NOT NULL,
      base_server_version INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS outbox_pending
      ON outbox (tenant_slug, status, created_at);
    CREATE TABLE IF NOT EXISTS sync_conflicts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_slug TEXT NOT NULL,
      server_conflict_id INTEGER,
      client_mutation_id TEXT NOT NULL,
      table_name TEXT NOT NULL,
      sync_uuid TEXT NOT NULL,
      server_json TEXT,
      created_at TEXT NOT NULL,
      resolved_at TEXT
    );
    INSERT OR IGNORE INTO schema_migrations (version, applied_at)
      VALUES (1, datetime('now'));

    CREATE TABLE IF NOT EXISTS sync_state_v2 (
      scope_key TEXT NOT NULL,
      table_name TEXT NOT NULL,
      record_cursor TEXT,
      deletion_cursor TEXT,
      last_pulled_at TEXT,
      last_successful_at TEXT,
      PRIMARY KEY (scope_key, table_name)
    );
    CREATE TABLE IF NOT EXISTS sync_records_v2 (
      scope_key TEXT NOT NULL,
      table_name TEXT NOT NULL,
      sync_uuid TEXT NOT NULL,
      server_id TEXT,
      server_version INTEGER,
      payload_json TEXT NOT NULL,
      search_text TEXT NOT NULL DEFAULT '',
      sync_status TEXT NOT NULL DEFAULT 'synced',
      updated_at TEXT,
      PRIMARY KEY (scope_key, table_name, sync_uuid)
    );
    CREATE INDEX IF NOT EXISTS sync_records_v2_lookup
      ON sync_records_v2 (scope_key, table_name, updated_at);
    CREATE INDEX IF NOT EXISTS sync_records_v2_search
      ON sync_records_v2 (scope_key, table_name, search_text);
    CREATE TABLE IF NOT EXISTS outbox_v2 (
      client_mutation_id TEXT PRIMARY KEY NOT NULL,
      scope_key TEXT NOT NULL,
      table_name TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
      sync_uuid TEXT NOT NULL,
      data_json TEXT NOT NULL,
      base_server_version INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS outbox_v2_pending
      ON outbox_v2 (scope_key, status, created_at);
    CREATE TABLE IF NOT EXISTS sync_conflicts_v2 (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scope_key TEXT NOT NULL,
      server_conflict_id INTEGER,
      client_mutation_id TEXT NOT NULL,
      table_name TEXT NOT NULL,
      sync_uuid TEXT NOT NULL,
      server_json TEXT,
      created_at TEXT NOT NULL,
      resolved_at TEXT
    );
    CREATE INDEX IF NOT EXISTS sync_conflicts_v2_pending
      ON sync_conflicts_v2 (scope_key, resolved_at, created_at);
    CREATE TABLE IF NOT EXISTS app_meta (
      scope_key TEXT NOT NULL,
      meta_key TEXT NOT NULL,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (scope_key, meta_key)
    );
    INSERT OR IGNORE INTO schema_migrations (version, applied_at)
      VALUES (2, datetime('now'));

    CREATE TABLE IF NOT EXISTS invoice_drafts (
      scope_key TEXT NOT NULL,
      draft_uuid TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      search_text TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (scope_key, draft_uuid)
    );
    CREATE INDEX IF NOT EXISTS invoice_drafts_scope_updated
      ON invoice_drafts (scope_key, updated_at DESC);
    INSERT OR IGNORE INTO schema_migrations (version, applied_at)
      VALUES (3, datetime('now'));

    CREATE TABLE IF NOT EXISTS product_media_outbox (
      scope_key TEXT NOT NULL,
      client_media_uuid TEXT NOT NULL,
      product_sync_uuid TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('primary', 'gallery')),
      local_uri TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_name TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'uploading', 'failed')),
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (scope_key, client_media_uuid)
    );
    CREATE INDEX IF NOT EXISTS product_media_outbox_pending
      ON product_media_outbox (scope_key, status, created_at);
    CREATE INDEX IF NOT EXISTS product_media_outbox_product
      ON product_media_outbox (scope_key, product_sync_uuid, role, sort_order);
    INSERT OR IGNORE INTO schema_migrations (version, applied_at)
      VALUES (4, datetime('now'));

    CREATE TABLE IF NOT EXISTS category_image_outbox (
      scope_key TEXT NOT NULL,
      client_media_uuid TEXT NOT NULL,
      category_sync_uuid TEXT NOT NULL,
      local_uri TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_name TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'uploading', 'failed')),
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (scope_key, client_media_uuid)
    );
    CREATE INDEX IF NOT EXISTS category_image_outbox_pending
      ON category_image_outbox (scope_key, status, created_at);
    CREATE INDEX IF NOT EXISTS category_image_outbox_category
      ON category_image_outbox (scope_key, category_sync_uuid);
    INSERT OR IGNORE INTO schema_migrations (version, applied_at)
      VALUES (5, datetime('now'));
  `);
}

export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  databasePromise ??= openDatabase();
  return databasePromise;
}

export async function enqueueMutation(input: {
  scopeKey: string;
  table: string;
  action: 'create' | 'update' | 'delete';
  syncUuid: string;
  data?: Record<string, unknown>;
  baseServerVersion?: number | null;
}): Promise<string> {
  const db = await getDatabase();
  const id = Crypto.randomUUID();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO outbox_v2
      (client_mutation_id, scope_key, table_name, action, sync_uuid, data_json,
       base_server_version, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    id, input.scopeKey, input.table, input.action, input.syncUuid,
    JSON.stringify(input.data ?? {}), input.baseServerVersion ?? null, now, now,
  );
  return id;
}

export async function resetDatabaseConnectionForTests(): Promise<void> {
  if (!databasePromise) return;
  const db = await databasePromise;
  await db.closeAsync();
  databasePromise = null;
}
