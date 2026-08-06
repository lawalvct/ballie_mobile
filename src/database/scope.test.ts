import { sessionScopeKey } from '@/database/scope';
import type { AuthSession } from '@/types/api';

function session(userId: number, tenantId: number): AuthSession {
  return {
    token: 'test-token',
    tokenType: 'Bearer',
    user: { id: userId, name: 'Test User', email: 'test@example.com' },
    tenant: { id: tenantId, slug: `tenant-${tenantId}`, name: 'Test Company' },
  };
}

describe('sessionScopeKey', () => {
  it('isolates cached data by both signed-in user and company', () => {
    expect(sessionScopeKey(session(7, 12))).toBe('7:12');
    expect(sessionScopeKey(session(8, 12))).not.toBe(sessionScopeKey(session(7, 12)));
    expect(sessionScopeKey(session(7, 13))).not.toBe(sessionScopeKey(session(7, 12)));
  });
});
