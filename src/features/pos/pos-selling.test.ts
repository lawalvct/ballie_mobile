import type { LocalRecord } from '@/database/repository';
import {
  applyPosCartStock,
  filterPosProducts,
  findPosProductByBarcode,
  mergePosStockSnapshot,
  posCategoryRecordId,
  posProductImageUri,
  posProductImageUris,
  posProductPrice,
  posProductStock,
} from '@/features/pos/pos-selling';

function product(
  syncUuid: string,
  data: Record<string, unknown>,
  serverId: string | null = null,
): LocalRecord {
  return {
    syncUuid,
    serverId,
    serverVersion: 1,
    syncStatus: 'synced',
    data,
    updatedAt: null,
  };
}

describe('POS selling helpers', () => {
  const products = [
    product('soap', {
      name: 'Ivory Soap',
      sku: 'SOAP-01',
      barcode: '123456',
      sales_rate: '2000',
      category_id: 8,
      current_stock: 88,
      is_featured: true,
      image_url: 'https://ballie.co/soap.jpg',
    }),
    product('bag', {
      name: 'Industrial Bag',
      sku: 'BAG-02',
      barcode: '9988',
      selling_price: 3500,
      category_id: 9,
      current_stock: 4,
    }),
  ];

  it('filters cached products by search, featured state, and normalized category id', () => {
    expect(filterPosProducts(products, 'soap-01', 'all')).toEqual([products[0]]);
    expect(filterPosProducts(products, '', 'featured')).toEqual([products[0]]);
    expect(filterPosProducts(products, '', 'category:9')).toEqual([products[1]]);
    expect(posCategoryRecordId(product('category', { id: 9, name: 'Bags' }))).toBe('9');
  });

  it('finds an exact barcode or SKU without case sensitivity', () => {
    expect(findPosProductByBarcode(products, ' 123456 ')).toBe(products[0]);
    expect(findPosProductByBarcode(products, 'bag-02')).toBe(products[1]);
    expect(findPosProductByBarcode(products, 'missing')).toBeNull();
  });

  it('normalizes price, image, and stock presentation', () => {
    expect(posProductPrice(products[0])).toBe(2000);
    expect(posProductPrice(products[1])).toBe(3500);
    expect(posProductImageUri(products[0])).toBe('https://ballie.co/soap.jpg');
    expect(posProductImageUri(products[0], 'file:///queued.jpg')).toBe('file:///queued.jpg');
    expect(posProductImageUris(products[0], 'file:///queued.jpg')).toEqual([
      'file:///queued.jpg',
      'https://ballie.co/soap.jpg',
    ]);
    expect(
      posProductImageUri(
        product('relative', { image_url: '/storage/products/cream.jpg' }),
        undefined,
        'http://192.168.18.3:8000/api/v1',
      ),
    ).toBe('http://192.168.18.3:8000/storage/products/cream.jpg');
    expect(
      posProductImageUris(
        product('legacy', {
          image_path: 'products/cream.jpg',
          gallery_images: [{ url: '/storage/products/cream-back.jpg', sort_order: 2 }],
          primary_image: { image_url: 'http://localhost:8000/storage/products/cream-front.jpg' },
        }),
        undefined,
        'http://192.168.18.3:8000/api/v1',
      ),
    ).toEqual([
      'http://192.168.18.3:8000/storage/products/cream-front.jpg',
      'http://192.168.18.3:8000/storage/products/cream.jpg',
      'http://192.168.18.3:8000/storage/products/cream-back.jpg',
    ]);
    expect(posProductStock(products[0]).tone).toBe('healthy');
    expect(posProductStock(products[1]).tone).toBe('low');
    expect(posProductStock(product('none', { maintain_stock: false })).tone).toBe('untracked');
  });

  it('allows POS stock to become negative and shows the shortage', () => {
    const adjusted = applyPosCartStock(products, [{ product: products[1], quantity: 5 }]);
    expect(adjusted[1].data.current_stock).toBe(-1);
    expect(posProductStock(adjusted[1])).toMatchObject({
      quantity: -1,
      label: '-1 in stock',
      tone: 'empty',
    });
    expect(
      applyPosCartStock(
        [product('service', { maintain_stock: false, current_stock: 0 })],
        [{ product: product('service', { maintain_stock: false }), quantity: 500 }],
      )[0].data.current_stock,
    ).toBe(0);
  });

  it('merges register-location stock without replacing the cached product record', () => {
    const merged = mergePosStockSnapshot(
      [product('soap', { id: 10, name: 'Soap', current_stock: 88 }, '10')],
      [{ id: 10, sync_uuid: 'soap', current_stock: 3 }],
    );
    expect(merged[0].data.current_stock).toBe(3);
    expect(merged[0].data.name).toBe('Soap');
  });
});
