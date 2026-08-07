import * as Crypto from 'expo-crypto';

import { getDatabase } from '@/database';

export type InvoiceDraftPayload = Record<string, unknown>;

export type InvoiceDraft<
  TPayload extends InvoiceDraftPayload = InvoiceDraftPayload,
> = {
  scopeKey: string;
  draftUuid: string;
  payload: TPayload;
  searchText: string;
  createdAt: string;
  updatedAt: string;
};

export type SaveInvoiceDraftInput<
  TPayload extends InvoiceDraftPayload = InvoiceDraftPayload,
> = {
  scopeKey: string;
  draftUuid?: string;
  payload: TPayload;
  searchText?: string;
};

type InvoiceDraftRow = {
  scope_key: string;
  draft_uuid: string;
  payload_json: string;
  search_text: string;
  created_at: string;
  updated_at: string;
};

function buildSearchText(payload: InvoiceDraftPayload): string {
  return Object.values(payload)
    .filter((value) => typeof value === 'string' || typeof value === 'number')
    .join(' ')
    .toLocaleLowerCase();
}

function mapDraftRow<TPayload extends InvoiceDraftPayload>(
  row: InvoiceDraftRow,
): InvoiceDraft<TPayload> {
  return {
    scopeKey: row.scope_key,
    draftUuid: row.draft_uuid,
    payload: JSON.parse(row.payload_json) as TPayload,
    searchText: row.search_text,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function saveInvoiceDraft<
  TPayload extends InvoiceDraftPayload = InvoiceDraftPayload,
>(input: SaveInvoiceDraftInput<TPayload>): Promise<InvoiceDraft<TPayload>> {
  const db = await getDatabase();
  const draftUuid = input.draftUuid ?? Crypto.randomUUID();
  const now = new Date().toISOString();
  const searchText = (input.searchText ?? buildSearchText(input.payload)).toLocaleLowerCase();

  await db.runAsync(
    `INSERT INTO invoice_drafts
      (scope_key, draft_uuid, payload_json, search_text, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (scope_key, draft_uuid) DO UPDATE SET
      payload_json = excluded.payload_json,
      search_text = excluded.search_text,
      updated_at = excluded.updated_at`,
    input.scopeKey,
    draftUuid,
    JSON.stringify(input.payload),
    searchText,
    now,
    now,
  );

  const saved = await getInvoiceDraft<TPayload>(input.scopeKey, draftUuid);
  if (!saved) throw new Error('Invoice draft could not be saved.');
  return saved;
}

export async function getInvoiceDraft<
  TPayload extends InvoiceDraftPayload = InvoiceDraftPayload,
>(scopeKey: string, draftUuid: string): Promise<InvoiceDraft<TPayload> | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<InvoiceDraftRow>(
    `SELECT scope_key, draft_uuid, payload_json, search_text, created_at, updated_at
     FROM invoice_drafts
     WHERE scope_key = ? AND draft_uuid = ?`,
    scopeKey,
    draftUuid,
  );

  return row ? mapDraftRow<TPayload>(row) : null;
}

export async function listInvoiceDrafts<
  TPayload extends InvoiceDraftPayload = InvoiceDraftPayload,
>(scopeKey: string, search = '', limit = 100): Promise<InvoiceDraft<TPayload>[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<InvoiceDraftRow>(
    `SELECT scope_key, draft_uuid, payload_json, search_text, created_at, updated_at
     FROM invoice_drafts
     WHERE scope_key = ? AND search_text LIKE ?
     ORDER BY updated_at DESC, created_at DESC
     LIMIT ?`,
    scopeKey,
    `%${search.toLocaleLowerCase()}%`,
    limit,
  );

  return rows.map((row) => mapDraftRow<TPayload>(row));
}

export async function deleteInvoiceDraft(
  scopeKey: string,
  draftUuid: string,
): Promise<boolean> {
  const db = await getDatabase();
  const result = await db.runAsync(
    'DELETE FROM invoice_drafts WHERE scope_key = ? AND draft_uuid = ?',
    scopeKey,
    draftUuid,
  );
  return result.changes > 0;
}
