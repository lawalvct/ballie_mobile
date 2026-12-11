export type SyncMutation = {
  client_mutation_id: string;
  table: string;
  action: 'create' | 'update' | 'delete';
  sync_uuid: string;
  data: Record<string, unknown>;
  base_server_version: number | null;
};

export type BootstrapData = {
  tenant: {
    id: number;
    slug: string;
    name: string;
    logo_url?: string | null;
    is_active: boolean;
    enabled_modules: string[];
    module_features: Record<string, unknown>;
    subscription: {
      status: string;
      trial_ends_at?: string | null;
      subscription_ends_at?: string | null;
      can_access: boolean;
    };
    currency?: { code?: string; symbol?: string };
    currency_code?: string;
    multi_currency?: {
      enabled: boolean;
      base_currency_code: string;
      enabled_currencies: string[];
      currencies: Record<string, { name: string; symbol: string; decimal_places: number }>;
    };
  };
  user: { id: number; name: string; email: string; role?: string };
  permissions: string[];
  sync: {
    schema_version: number;
    server_time: string;
    pullable_tables: string[];
    pushable_tables: string[];
    tables?: Record<
      string,
      {
        pullable: boolean;
        pushable: boolean;
        allowed_actions: string[];
        dependencies: string[];
      }
    >;
  };
};

export type PullTable = {
  records: Record<string, unknown>[];
  deletions: { sync_uuid: string; server_id?: string | number; deleted_at?: string }[];
  has_more: boolean;
  has_more_records: boolean;
  has_more_deletions: boolean;
  next_cursor: string | null;
  next_deletion_cursor: string | null;
};

export type PullData = { server_time: string; tables: Record<string, PullTable> };

export type PushResult = {
  client_mutation_id: string;
  table: string;
  sync_uuid: string;
  status: 'applied' | 'skipped' | 'conflict' | 'failed';
  error_code?: string;
  error_message?: string;
  errors?: Record<string, string[] | string>;
  server_response?: {
    conflict_id?: number;
    server_id?: string | number;
    server_version?: number;
    server?: Record<string, unknown>;
    [key: string]: unknown;
  };
};

export type PushData = {
  results: PushResult[];
  applied_count: number;
  conflict_count: number;
  failed_count: number;
};

/**
 * PHP's json_encode() emits a gapped integer-keyed array as an object rather
 * than a JSON array (e.g. array_unique() without array_values()). Normalising
 * here keeps list fields iterable no matter which server build answered.
 */
export function toStringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  if (value && typeof value === 'object')
    return Object.values(value).filter((item): item is string => typeof item === 'string');
  return [];
}

export function normalizeBootstrap<T extends BootstrapData | null | undefined>(bootstrap: T): T {
  if (!bootstrap) return bootstrap;
  return {
    ...bootstrap,
    tenant: {
      ...bootstrap.tenant,
      enabled_modules: toStringList(bootstrap.tenant?.enabled_modules),
    },
    permissions: toStringList(bootstrap.permissions),
    sync: {
      ...bootstrap.sync,
      pullable_tables: toStringList(bootstrap.sync?.pullable_tables),
      pushable_tables: toStringList(bootstrap.sync?.pushable_tables),
    },
  };
}
