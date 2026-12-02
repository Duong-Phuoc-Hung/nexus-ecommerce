import test from 'node:test';
import assert from 'node:assert/strict';
import { InMemoryProductRepository } from './infrastructure/repositories/InMemoryProductRepository';
import { DeleteProductUseCase } from './application/use-cases/DeleteProductUseCase';
import { Product, ProductStatus } from './domain/entities/Product';

test('Mục 14: Chặn xóa sản phẩm nếu đang nằm trong đơn PROCESSING hoặc SHIPPED', async () => {
  const repo = new InMemoryProductRepository();
  const product = new Product({
    id: 'prod_active_order_01',
    sellerId: 'seller_01',
    categoryId: 'cat_01',
    title: 'Bàn phím cơ',
    description: 'Test',
    price: 1_500_000,
    stockQuantity: 5,
    status: ProductStatus.ACTIVE,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await repo.save(product);

  const blockedUseCase = new DeleteProductUseCase(repo, {
    hasActiveOrdersForProduct: async () => true,
  });

  await assert.rejects(
    () =>
      blockedUseCase.execute({
        productId: 'prod_active_order_01',
        sellerId: 'seller_01',
        userRole: 'SELLER',
      }),
    /CONFLICT:/,
  );

  // Sản phẩm vẫn tồn tại và chưa bị xóa
  const stillExists = await repo.findById('prod_active_order_01');
  assert.ok(stillExists);

  // Khi không còn đơn PROCESSING/SHIPPED -> cho phép xóa bình thường
  const allowedUseCase = new DeleteProductUseCase(repo, {
    hasActiveOrdersForProduct: async () => false,
  });

  await allowedUseCase.execute({
    productId: 'prod_active_order_01',
    sellerId: 'seller_01',
    userRole: 'SELLER',
  });
});
