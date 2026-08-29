import { concisePosSyncError, posReceiptStatusLabel } from '@/features/pos/pos-receipt';

describe('POS receipt sync copy', () => {
  it('keeps receipt status copy compact', () => {
    expect(posReceiptStatusLabel('synced')).toBe('Synced');
    expect(posReceiptStatusLabel('pending')).toBe('Pending sync');
    expect(posReceiptStatusLabel('failed')).toBe('Sync failed');
    expect(posReceiptStatusLabel('conflict')).toBe('Review needed');
  });

  it('turns the stock rejection into an actionable item message', () => {
    expect(
      concisePosSyncError('Insufficient stock for product #1446. Available: 0.00 | 1446 | 0', [
        'Pexx',
      ]),
    ).toBe('Insufficient stock for Pexx. Available: 0.00.');
  });

  it('removes duplicated structured details from other errors', () => {
    expect(concisePosSyncError('Payment method not found | payment_method_sync_uuid', [])).toBe(
      'Payment method not found',
    );
  });
});
