export type ApiEnvelope<T> = {
  success: boolean;
  message: string;
  data: T;
  errors?: Record<string, string[]>;
};

export type SessionUser = {
  id: number;
  name: string;
  email: string;
  role?: string;
};

export type TenantSummary = {
  id: number;
  slug: string;
  name: string;
  logo_url?: string | null;
};

export type AuthSession = {
  token: string;
  tokenType: 'Bearer';
  user: SessionUser;
  tenant: TenantSummary;
};

export type LoginData = {
  user: SessionUser;
  token: string;
  token_type: 'Bearer';
  tenant: TenantSummary;
};
