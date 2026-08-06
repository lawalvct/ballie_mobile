import type { AuthSession } from '@/types/api';

export function sessionScopeKey(session: AuthSession): string {
  return `${session.user.id}:${session.tenant.id}`;
}
