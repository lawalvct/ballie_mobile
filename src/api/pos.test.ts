import { apiClient } from '@/api/client';
import {
  closePosSession,
  fetchAllPosProductStock,
  fetchPosSale,
  fetchRecentPosSales,
  openPosSession,
} from '@/api/pos';

jest.mock('@/api/client', () => ({
  apiClient: { get: jest.fn(), post: jest.fn() },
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

  it('loads every register-location stock page including out-of-stock products', async () => {
    const get = jest.mocked(apiClient.get);
    get
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: [{ id: 1, current_stock: 3 }],
          meta: { current_page: 1, last_page: 2 },
        },
      })
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: [{ id: 2, current_stock: 0 }],
          meta: { current_page: 2, last_page: 2 },
        },
      });

    await expect(fetchAllPosProductStock('acme')).resolves.toEqual([
      { id: 1, current_stock: 3 },
      { id: 2, current_stock: 0 },
    ]);
    expect(get).toHaveBeenNthCalledWith(1, '/tenant/acme/pos/products', {
      params: { in_stock: false, page: 1, per_page: 100 },
    });
  });

  it('closes the register with the counted balance and optional note', async () => {
    const post = jest.mocked(apiClient.post);
    post.mockResolvedValue({
      data: { success: true, summary: { session_id: 12, difference: -250 } },
    });

    await expect(closePosSession('acme', 24_750, '  Short by cash count  ')).resolves.toEqual({
      session_id: 12,
      difference: -250,
    });
    expect(post).toHaveBeenCalledWith('/tenant/acme/pos/session/close', {
      closing_balance: 24_750,
      closing_notes: 'Short by cash count',
    });
  });

  it('loads recent sales for the current register session', async () => {
    const get = jest.mocked(apiClient.get);
    get.mockResolvedValue({
      data: { success: true, data: [{ id: 41, sale_number: 'POS-0041' }] },
    });

    await expect(fetchRecentPosSales('acme', 12, 15)).resolves.toEqual([
      { id: 41, sale_number: 'POS-0041' },
    ]);
    expect(get).toHaveBeenCalledWith('/tenant/acme/pos/transactions', {
      params: { session_id: 12, per_page: 15 },
    });
  });

  it('loads the full sale used to review a receipt', async () => {
    const get = jest.mocked(apiClient.get);
    get.mockResolvedValue({
      data: {
        success: true,
        data: { id: 41, sale_number: 'POS-0041', items: [], payments: [] },
      },
    });

    await expect(fetchPosSale('acme', 41)).resolves.toMatchObject({
      id: 41,
      sale_number: 'POS-0041',
    });
    expect(get).toHaveBeenCalledWith('/tenant/acme/pos/transactions/41');
  });
});
