export type SyncMutation = {
  client_mutation_id: string;
  table: string;
  action: 'create' | 'update' | 'delete';
  sync_uuid: string;
  data: Record<string, unknown>;
  base_server_version: number | null;
};

export type BootstrapData = {
  sync: {
    schema_version: number;
    server_time: string;
    pullable_tables: string[];
    pushable_tables: string[];
  };
};

export type PullTable = {
  records: Array<Record<string, unknown>>;
  deletions: Array<{ sync_uuid: string; server_id?: string | number; deleted_at?: string }>;
  has_more: boolean;
  next_cursor: string | null;
};

export type PullData = { server_time: string; tables: Record<string, PullTable> };

export type PushResult = {
  client_mutation_id: string;
  table: string;
  sync_uuid: string;
  status: 'applied' | 'skipped' | 'conflict' | 'failed';
  code?: string;
  message?: string;
  server_response?: { conflict_id?: number; server?: Record<string, unknown> };
};

export type PushData = { results: PushResult[]; applied_count: number; conflict_count: number; failed_count: number };
