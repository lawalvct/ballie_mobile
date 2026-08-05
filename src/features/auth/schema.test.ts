import { loginSchema } from '@/features/auth/schema';

describe('loginSchema', () => {
  it('accepts a valid Ballie login', () => {
    expect(loginSchema.safeParse({ email: 'owner@example.com', password: 'secret' }).success).toBe(true);
  });

  it('rejects malformed credentials', () => {
    expect(loginSchema.safeParse({ email: 'not-an-email', password: '' }).success).toBe(false);
  });
});
