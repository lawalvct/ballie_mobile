import { apiClient } from '@/api/client';
import { openPosSession } from '@/api/pos';

jest.mock('@/api/client', () => ({
  apiClient: { post: jest.fn() },
  tenantApiPath: (tenantSlug: string, path: string) => `/tenant/${tenantSlug}/${path}`,
}));

describe('POS API', () => {
  it('sends the optional opening note with the drawer balance', async () => {
    const post = jest.mocked(apiClient.post);
    post.mockResolvedValue({ data: { success: true, session: { id: 12 } } });

    await openPosSession('acme', 7, 5_000, '  Float counted by Tola  ');

    expect(post).toHaveBeenCalledWith('/tenant/acme/pos/session/open', {
      cash_register_id: 7,
      opening_balance: 5_000,
      opening_notes: 'Float counted by Tola',
    });
  });
});
