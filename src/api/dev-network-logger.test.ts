import { sanitizeForNetworkLog } from '@/api/dev-network-logger';

describe('sanitizeForNetworkLog', () => {
  it('redacts credentials recursively while retaining useful payload fields', () => {
    expect(sanitizeForNetworkLog({
      email: 'owner@example.com',
      password: 'secret',
      headers: { Authorization: 'Bearer token' },
      nested: { token: 'abc', amount: 250 },
    })).toEqual({
      email: 'owner@example.com',
      password: '[REDACTED]',
      headers: { Authorization: '[REDACTED]' },
      nested: { token: '[REDACTED]', amount: 250 },
    });
  });
});
