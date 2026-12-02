import { Pool } from 'pg';
import { getCommerceDbPool } from '../database/pgPool';
import { PayOsGateway } from '../clients/PayOsGateway';
import { HttpCatalogClient } from '../clients/HttpCatalogClient';
import { generateUuidV7 } from '../utils/uuid';

export interface AuctionWonEventPayload {
  auctionId: string;
  winnerId: string;
  sellerId: string;
  productId: string;
  finalPrice: number;
  paymentDeadline?: string;
  settledAt?: string;
  productTitle?: string;
  sellerName?: string;
}

const DEFAULT_AUCTION_DEADLINE_MS = 48 * 60 * 60 * 1000;
const EXCHANGE_NAME = 'nexus.events';
const QUEUE_NAME = 'commerce.auction_won';
export const AUCTION_WON_DLX = 'nexus.events.dlx';
export const AUCTION_WON_DLQ = 'commerce.auction_won.dlq';
export const MAX_AUCTION_WON_RETRIES = 3;

function buildAuctionOrderCode(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `ORD-AUC-${ymd}-${rand}`;
}

/**
 * Consumer lắng nghe queue `commerce.auction_won` (routing key `auction.settled.won` / `auction.ended`)
 * để tự động khởi tạo đơn hàng `PENDING_PAYMENT` loại `AUCTION_SETTLEMENT` kèm link PayOS.
 */
export class AuctionWonConsumer {
  private connection: any = null;
  private channel: any = null;

  constructor(
    private readonly pool: Pool = getCommerceDbPool(),
    private readonly payOs: PayOsGateway = new PayOsGateway(),
    private readonly catalogClient: HttpCatalogClient = new HttpCatalogClient(),
    private readonly brokerUrl: string | undefined = process.env.RABBITMQ_URL,
  ) {}

  public async start(): Promise<void> {
    if (!this.brokerUrl) {
      console.warn('[AuctionWonConsumer] RABBITMQ_URL chưa được cấu hình, bỏ qua lắng nghe queue.');
      return;
    }

    try {
      // @ts-ignore
      const amqp = await import('amqplib');
      this.connection = await amqp.connect(this.brokerUrl);
      this.channel = await this.connection.createChannel();
      await this.channel.assertExchange(EXCHANGE_NAME, 'topic', { durable: true });
      await this.channel.assertExchange(AUCTION_WON_DLX, 'topic', { durable: true });
      await this.channel.assertQueue(AUCTION_WON_DLQ, { durable: true });
      await this.channel.bindQueue(AUCTION_WON_DLQ, AUCTION_WON_DLX, AUCTION_WON_DLQ);

      await this.channel.assertQueue(QUEUE_NAME, {
        durable: true,
        arguments: {
          'x-dead-letter-exchange': AUCTION_WON_DLX,
          'x-dead-letter-routing-key': AUCTION_WON_DLQ,
        },
      });
      await this.channel.bindQueue(QUEUE_NAME, EXCHANGE_NAME, 'auction.settled.won');
      await this.channel.bindQueue(QUEUE_NAME, EXCHANGE_NAME, 'auction.ended');

      await this.channel.consume(
        QUEUE_NAME,
        async (msg: any) => {
          if (!msg) return;
          await this.processBrokerMessage(msg, this.channel);
        },
        { noAck: false },
      );

      console.log(
        '[AuctionWonConsumer] Đang lắng nghe queue commerce.auction_won (có DLQ + retry)',
      );
    } catch (err: any) {
      console.warn('[AuctionWonConsumer] Không thể kết nối RabbitMQ:', err?.message || err);
    }
  }

  public async processBrokerMessage(msg: any, channel: any): Promise<'ACK' | 'RETRY' | 'DLQ'> {
    try {
      const raw = JSON.parse(msg.content.toString('utf8'));
      const payload: AuctionWonEventPayload = raw?.payload ?? raw;
      await this.handleAuctionWonEvent(payload);
      channel.ack(msg);
      return 'ACK';
    } catch (err) {
      const headers = msg?.properties?.headers || {};
      const retryCount = Number(headers['x-retry-count'] || 0);
      if (retryCount < MAX_AUCTION_WON_RETRIES) {
        console.warn(
          `[AuctionWonConsumer] Lỗi xử lý message, retry lần ${retryCount + 1}/${MAX_AUCTION_WON_RETRIES}:`,
          (err as Error)?.message || err,
        );
        channel.ack(msg);
        channel.sendToQueue(QUEUE_NAME, msg.content, {
          persistent: true,
          headers: {
            ...headers,
            'x-retry-count': retryCount + 1,
          },
        });
        return 'RETRY';
      }

      console.error(
        `[AuctionWonConsumer] Đã vượt quá ${MAX_AUCTION_WON_RETRIES} lần retry, đẩy message sang DLQ (${AUCTION_WON_DLQ}):`,
        err,
      );
      channel.nack(msg, false, false);
      return 'DLQ';
    }
  }

  public async stop(): Promise<void> {
    try {
      if (this.channel) await this.channel.close();
      if (this.connection) await this.connection.close();
    } catch {
      // ignore close errors
    } finally {
      this.channel = null;
      this.connection = null;
    }
  }

  public async handleAuctionWonEvent(
    payload: AuctionWonEventPayload,
  ): Promise<{ created: boolean; orderId?: string }> {
    const auctionId = String(payload?.auctionId || '').trim();
    const winnerId = String(payload?.winnerId || '').trim();
    const sellerId = String(payload?.sellerId || '').trim();
    const productId = String(payload?.productId || '').trim();
    const amount = Math.round(Number(payload?.finalPrice || 0));

    if (!auctionId || !winnerId || !productId || !Number.isFinite(amount) || amount <= 0) {
      return { created: false };
    }

    const parsedDeadline = payload.paymentDeadline ? new Date(payload.paymentDeadline) : null;
    const expiresAt =
      parsedDeadline && !Number.isNaN(parsedDeadline.getTime())
        ? parsedDeadline
        : new Date(Date.now() + DEFAULT_AUCTION_DEADLINE_MS);

    let productTitle = String(payload.productTitle || '').trim();
    let sellerName = String(payload.sellerName || '').trim() || 'Người bán Nexus';
    let resolvedSellerId = sellerId;

    if (!productTitle || !resolvedSellerId) {
      const catalogProduct = await this.catalogClient.findProduct(productId).catch(() => null);
      if (catalogProduct) {
        productTitle = productTitle || catalogProduct.title;
        resolvedSellerId = resolvedSellerId || catalogProduct.sellerId;
      }
    }
    productTitle = productTitle || `Sản phẩm đấu giá #${productId}`;
    resolvedSellerId = resolvedSellerId || 'unknown-seller';

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `auction-order:${auctionId}`,
      ]);

      const existing = await client.query(
        `SELECT id FROM commerce_orders
         WHERE auction_id = $1 AND buyer_id = $2 AND UPPER(status) <> 'CANCELLED'
         LIMIT 1`,
        [auctionId, winnerId],
      );
      if (existing.rows.length > 0) {
        await client.query('COMMIT');
        return { created: false, orderId: String(existing.rows[0].id) };
      }

      const createdOrderId = generateUuidV7();
      const createdOrderCode = buildAuctionOrderCode();
      const nowIso = new Date().toISOString();
      const initialTimeline = [
        {
          status: 'PENDING_PAYMENT',
          timestamp: nowIso,
          note: `Tự động tạo đơn thắng đấu giá (AUCTION_SETTLEMENT) từ phiên #${auctionId}`,
        },
      ];

      await client.query(
        `INSERT INTO commerce_orders (
          id, order_code, buyer_id, seller_id, buyer_name, buyer_email, seller_name,
          total_amount, shipping_fee, discount_amount, status, shipping_address,
          checkout_session_expires_at, timeline, order_source, auction_id, auction_winning_bid
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,0,0,'PENDING_PAYMENT',$9::jsonb,$10,$11::jsonb,'AUCTION',$12,$13)`,
        [
          createdOrderId,
          createdOrderCode,
          winnerId,
          resolvedSellerId,
          'Người thắng đấu giá',
          '',
          sellerName,
          amount,
          JSON.stringify({}),
          expiresAt.toISOString(),
          JSON.stringify(initialTimeline),
          auctionId,
          amount,
        ],
      );

      await client.query(
        `INSERT INTO commerce_order_items (order_id, product_id, product_title, unit_price, quantity, subtotal)
         VALUES ($1, $2, $3, $4, 1, $4)`,
        [createdOrderId, productId, productTitle, amount],
      );

      await client.query(
        `INSERT INTO commerce_stock_reservations (order_id, product_id, quantity, status, expires_at)
         VALUES ($1, $2, 1, 'ACTIVE', $3)`,
        [createdOrderId, productId, expiresAt.toISOString()],
      );

      let payosOrderCode = 0;
      try {
        const seqRes = await client.query(`SELECT nextval('commerce_payos_order_code_seq') AS v`);
        payosOrderCode = Number(seqRes.rows[0]?.v || Math.floor(1000000 + Math.random() * 9000000));
      } catch {
        payosOrderCode = Math.floor(1000000 + Math.random() * 9000000);
      }

      let paymentLinkId: string | null = null;
      let checkoutUrl = '';
      let qrCode: string | null = null;
      let bankDetails: (string | null)[] = [null, null, null, null];

      if (this.payOs.isConfigured()) {
        try {
          const link = await this.payOs.createPaymentLink({
            orderId: createdOrderId,
            orderCode: payosOrderCode,
            amount,
            description: `Dau gia ${createdOrderCode}`.slice(0, 25),
            expiresAt,
            items: [{ name: productTitle.slice(0, 80), quantity: 1, price: amount }],
          });
          paymentLinkId = link.paymentLinkId || null;
          checkoutUrl = link.checkoutUrl || '';
          qrCode = link.qrCode || null;
          bankDetails = [
            link.bin ?? null,
            link.accountNumber ?? null,
            link.accountName ?? null,
            link.description ?? null,
          ];
        } catch (payErr) {
          console.warn(
            '[AuctionWonConsumer] PayOS createPaymentLink failed, order created as PENDING_PAYMENT:',
            (payErr as Error).message,
          );
        }
      }

      await client.query(
        `INSERT INTO commerce_payments (
          order_id, payment_method, idempotency_key, amount, currency, status,
          payos_order_code, payment_link_id, checkout_url, qr_code, expires_at,
          bank_bin, account_number, account_name, transfer_description
        ) VALUES ($1, 'PAYOS', $2, $3, 'VND', 'PENDING', $4, $5, $6, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (idempotency_key) DO NOTHING`,
        [
          createdOrderId,
          `auction-order:${auctionId}:${winnerId}`,
          amount,
          payosOrderCode,
          paymentLinkId,
          checkoutUrl || null,
          qrCode,
          expiresAt.toISOString(),
          bankDetails[0],
          bankDetails[1],
          bankDetails[2],
          bankDetails[3],
        ],
      );

      await client.query('COMMIT');
      return { created: true, orderId: createdOrderId };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}
