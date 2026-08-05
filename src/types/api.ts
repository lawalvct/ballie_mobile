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
};

export type AuthSession = {
  token: string;
  tokenType: 'Bearer';
  user: SessionUser;
  tenant: TenantSummary;
};

export type WorkspaceOption = {
  tenant_id: number;
  tenant_slug: string;
  tenant_name: string;
  user_role?: string;
};

export type LoginData =
  | {
      multiple_tenants: true;
      email: string;
      tenants: WorkspaceOption[];
      message?: string;
    }
  | {
      user: SessionUser;
      token: string;
      token_type: 'Bearer';
      tenant: TenantSummary;
      multiple_tenants?: false;
    };
