import { IOrderSafetyClient } from '../../application/use-cases/DeleteProductUseCase';
import { buildServiceAuthHeader } from '../security/internal-service-auth';

export class HttpCommerceOrderSafetyClient implements IOrderSafetyClient {
  private readonly baseUrl: string;

  constructor(
    baseUrl: string = process.env.COMMERCE_SERVICE_URL ||
      `http://127.0.0.1:${process.env.COMMERCE_SERVICE_PORT || 4003}`,
  ) {
    this.baseUrl = baseUrl.replace('http://localhost:', 'http://127.0.0.1:').replace(/\/$/, '');
  }

  public async hasActiveOrdersForProduct(productId: string): Promise<boolean> {
    try {
      const response = await fetch(
        `${this.baseUrl}/api/v1/orders/internal/products/${encodeURIComponent(productId)}/active-orders`,
        {
          method: 'GET',
          headers: buildServiceAuthHeader({
            issuer: 'catalog-service',
            audience: 'commerce-service',
            scope: 'order:product:check',
            resource: productId,
          }),
          signal: AbortSignal.timeout(4000),
        },
      );

      if (!response.ok) {
        throw new Error(
          `SERVICE_UNAVAILABLE: Không thể xác minh trạng thái đơn hàng từ Commerce Service (HTTP ${response.status}).`,
        );
      }

      const body = (await response.json()) as {
        success?: boolean;
        data?: { hasActiveOrders?: boolean };
      };
      return Boolean(body?.data?.hasActiveOrders);
    } catch (err: any) {
      if (err?.message?.startsWith('SERVICE_UNAVAILABLE:')) {
        throw err;
      }
      throw new Error(
        'SERVICE_UNAVAILABLE: Không thể kết nối Commerce Service để kiểm tra đơn hàng đang xử lý.',
      );
    }
  }
}
