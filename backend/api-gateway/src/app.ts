import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';
import {
  userSpec,
  catalogSpec,
  auctionSpec,
  commerceSpec,
  fulfillmentSpec,
  chatSpec,
} from './swagger-specs';

export function createApplication(): Application {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ limit: '25mb', extended: true }));

  const normalizeUrl = (url: string) => url.replace('http://localhost:', 'http://127.0.0.1:');

  const SERVICE_ENDPOINTS = {
    user: normalizeUrl(
      process.env.USER_SERVICE_URL || `http://127.0.0.1:${process.env.USER_SERVICE_PORT || 4001}`,
    ),
    catalog: normalizeUrl(
      process.env.CATALOG_SERVICE_URL ||
        `http://127.0.0.1:${process.env.CATALOG_SERVICE_PORT || 4002}`,
    ),
    commerce: normalizeUrl(
      process.env.COMMERCE_SERVICE_URL ||
        `http://127.0.0.1:${process.env.COMMERCE_SERVICE_PORT || 4003}`,
    ),
    auction: normalizeUrl(
      process.env.AUCTION_SERVICE_URL ||
        `http://127.0.0.1:${process.env.AUCTION_SERVICE_PORT || 4004}`,
    ),
    fulfillment: normalizeUrl(
      process.env.FULFILLMENT_SERVICE_URL ||
        `http://127.0.0.1:${process.env.FULFILLMENT_SERVICE_PORT || 4005}`,
    ),
    chat: normalizeUrl(
      process.env.CHAT_SERVICE_URL || `http://127.0.0.1:${process.env.CHAT_SERVICE_PORT || 4008}`,
    ),
    notification: normalizeUrl(
      process.env.NOTIFICATION_SERVICE_URL ||
        `http://127.0.0.1:${process.env.NOTIFICATION_SERVICE_PORT || 4006}`,
    ),
  };

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'UP',
      gateway: 'api-gateway',
      timestamp: new Date().toISOString(),
      services: SERVICE_ENDPOINTS,
    });
  });

  app.get('/health/ready', async (_req: Request, res: Response) => {
    const auctionRedisUrl = `${SERVICE_ENDPOINTS.auction}/health/redis`;
    let auctionRedisStatus: 'UP' | 'DOWN' = 'DOWN';
    let auctionRedisCode: number | undefined;
    try {
      const probeRes = await fetch(auctionRedisUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(2500),
      });
      auctionRedisCode = probeRes.status;
      if (probeRes.ok) {
        auctionRedisStatus = 'UP';
      }
    } catch {
      auctionRedisStatus = 'DOWN';
    }

    const ready = auctionRedisStatus === 'UP';
    res.status(ready ? 200 : 503).json({
      status: ready ? 'UP' : 'DEGRADED',
      gateway: 'api-gateway',
      timestamp: new Date().toISOString(),
      dependencies: {
        auctionRedis: {
          status: auctionRedisStatus,
          endpoint: auctionRedisUrl,
          httpStatus: auctionRedisCode ?? null,
        },
      },
    });
  });

  app.get('/api/v1', (_req: Request, res: Response) => {
    res.status(200).json({
      name: 'Nexus E-Commerce & Auction API Gateway',
      version: '1.0.0',
      boundedContexts: [
        { name: 'Auth', prefix: '/api/v1/auth', target: SERVICE_ENDPOINTS.user },
        { name: 'User & IAM', prefix: '/api/v1/users', target: SERVICE_ENDPOINTS.user },
        {
          name: 'Seller Applications',
          prefix: '/api/v1/seller-applications',
          target: SERVICE_ENDPOINTS.user,
        },
        {
          name: 'Admin Seller Applications',
          prefix: '/api/v1/admin/seller-applications',
          target: SERVICE_ENDPOINTS.user,
        },
        {
          name: 'Ratings & Reputation',
          prefix: '/api/v1/ratings',
          target: SERVICE_ENDPOINTS.user,
        },
        { name: 'Catalog', prefix: '/api/v1/products', target: SERVICE_ENDPOINTS.catalog },
        { name: 'Categories', prefix: '/api/v1/categories', target: SERVICE_ENDPOINTS.catalog },
        { name: 'Commerce & Orders', prefix: '/api/v1/orders', target: SERVICE_ENDPOINTS.commerce },
        { name: 'Cart', prefix: '/api/v1/cart', target: SERVICE_ENDPOINTS.commerce },
        {
          name: 'Auction & Bidding',
          prefix: '/api/v1/auctions',
          target: SERVICE_ENDPOINTS.auction,
        },
        {
          name: 'Fulfillment & Shipping',
          prefix: '/api/v1/fulfillments',
          target: SERVICE_ENDPOINTS.fulfillment,
        },
        {
          name: 'Support & Staff Portal',
          prefix: '/api/v1/support',
          target: SERVICE_ENDPOINTS.fulfillment,
        },
        {
          name: 'Notification',
          prefix: '/api/v1/notifications',
          target: SERVICE_ENDPOINTS.notification,
        },
        {
          name: 'Event Logs (Notification Audit)',
          prefix: '/api/v1/event-logs',
          target: SERVICE_ENDPOINTS.notification,
        },
        {
          name: 'AI Chat & Support',
          prefix: '/api/v1/chat',
          target: SERVICE_ENDPOINTS.chat,
        },
      ],
    });
  });

  // Endpoints cung cấp spec cho từng Service
  app.get('/docs-json/user', (_req: Request, res: Response) => res.json(userSpec));
  app.get('/docs-json/catalog', (_req: Request, res: Response) => res.json(catalogSpec));
  app.get('/docs-json/auction', (_req: Request, res: Response) => res.json(auctionSpec));
  app.get('/docs-json/commerce', (_req: Request, res: Response) => res.json(commerceSpec));
  app.get('/docs-json/fulfillment', (_req: Request, res: Response) => res.json(fulfillmentSpec));
  app.get('/docs-json/chat', (_req: Request, res: Response) => res.json(chatSpec));

  const swaggerUrls = [
    { name: '1. User & Auth Service', url: '/docs-json/user' },
    { name: '2. Catalog Service (Sản phẩm)', url: '/docs-json/catalog' },
    { name: '3. Auction Service (Đấu giá)', url: '/docs-json/auction' },
    { name: '4. Commerce Service (Đơn hàng & Support)', url: '/docs-json/commerce' },
    { name: '5. Fulfillment Service (Vận chuyển & Support)', url: '/docs-json/fulfillment' },
    { name: '6. AI Chat & Support Service (Chatbot & Policy FAQ)', url: '/docs-json/chat' },
  ];

  // Swagger UI tổng với Dropdown chọn từng Service
  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(undefined, {
      explorer: true,
      swaggerUrls: swaggerUrls,
      persistAuthorization: true,
      swaggerOptions: {
        persistAuthorization: true,
      },
      customCss: `
        .swagger-ui .topbar { display: block !important; background-color: #1b1b1b; padding: 10px 0; }
        .swagger-ui .topbar .download-url-wrapper { display: flex !important; align-items: center; justify-content: flex-end; }
        .swagger-ui .topbar .download-url-wrapper select { min-width: 320px; font-weight: bold; padding: 6px 12px; font-size: 14px; border-radius: 4px; }
      `,
    } as any),
  );

  const createProxy = (serviceName: string, targetBaseUrl: string) => {
    return async (req: Request, res: Response): Promise<void> => {
      try {
        const headers = new Headers();
        for (const [name, value] of Object.entries(req.headers)) {
          if (
            [
              'host',
              'content-length',
              'connection',
              'transfer-encoding',
              'content-encoding',
              'expect',
            ].includes(name.toLowerCase()) ||
            name.toLowerCase().startsWith('x-user-') ||
            ['x-internal-service-key', 'x-email-delivery-key', 'x-service-authorization'].includes(
              name.toLowerCase(),
            )
          )
            continue;
          if (Array.isArray(value)) {
            for (const item of value) headers.append(name, item);
          } else if (value !== undefined) {
            headers.set(name, value);
          }
        }

        const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
        if (hasBody && !headers.has('content-type')) {
          headers.set('content-type', 'application/json');
        }
        const upstream = await fetch(`${targetBaseUrl}${req.originalUrl}`, {
          method: req.method,
          headers,
          body: hasBody ? JSON.stringify(req.body ?? {}) : undefined,
        });

        res.status(upstream.status);
        const contentType = upstream.headers.get('content-type') || 'application/json';
        const isStream =
          req.originalUrl.includes('/stream') || contentType.includes('text/event-stream');

        if (isStream && upstream.body) {
          res.writeHead(upstream.status, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          });
          const { Readable } = await import('node:stream');
          Readable.fromWeb(upstream.body as any).pipe(res);
          req.on('close', () => {
            try {
              (upstream.body as any)?.cancel();
            } catch {}
          });
          return;
        }

        const text = await upstream.text();
        res.setHeader('content-type', contentType);
        res.setHeader('content-length', Buffer.byteLength(text));
        res.end(text);
      } catch (proxyErr) {
        console.error(`[Gateway Proxy Error -> ${serviceName}]:`, proxyErr);
        res.status(502).json({
          success: false,
          error: `${serviceName} is currently unavailable. Vui lòng kiểm tra cổng service đã được bật chưa.`,
        });
      }
    };
  };

  app.use('/api/v1/auth', createProxy('User Service', SERVICE_ENDPOINTS.user));
  app.use('/api/v1/users', createProxy('User Service', SERVICE_ENDPOINTS.user));
  app.use('/api/v1/audit-logs', createProxy('User Service', SERVICE_ENDPOINTS.user));
  app.use('/api/v1/system', createProxy('User Service', SERVICE_ENDPOINTS.user));
  app.use('/api/v1/seller-applications', createProxy('User Service', SERVICE_ENDPOINTS.user));
  app.use('/api/v1/admin/seller-applications', createProxy('User Service', SERVICE_ENDPOINTS.user));
  app.use('/api/v1/ratings', createProxy('User Service', SERVICE_ENDPOINTS.user));
  app.use('/api/v1/products', createProxy('Catalog Service', SERVICE_ENDPOINTS.catalog));
  app.use('/api/v1/categories', createProxy('Catalog Service', SERVICE_ENDPOINTS.catalog));
  app.use('/api/v1/favorites', createProxy('Catalog Service', SERVICE_ENDPOINTS.catalog));
  app.use('/api/v1/auctions', createProxy('Auction Service', SERVICE_ENDPOINTS.auction));
  app.use('/api/v1/orders', createProxy('Commerce Service', SERVICE_ENDPOINTS.commerce));
  app.use('/api/v1/checkout', createProxy('Commerce Service', SERVICE_ENDPOINTS.commerce));
  app.use('/api/v1/payments', createProxy('Commerce Service', SERVICE_ENDPOINTS.commerce));
  app.use('/api/v1/cart', createProxy('Commerce Service', SERVICE_ENDPOINTS.commerce));
  app.use(
    '/api/v1/fulfillments',
    createProxy('Fulfillment Service', SERVICE_ENDPOINTS.fulfillment),
  );
  app.use('/api/v1/fulfillment', createProxy('Fulfillment Service', SERVICE_ENDPOINTS.fulfillment));
  app.use(
    '/api/v1/support',
    createProxy('Support / Fulfillment Service', SERVICE_ENDPOINTS.fulfillment),
  );
  app.use(
    '/api/v1/notifications',
    createProxy('Notification Service', SERVICE_ENDPOINTS.notification),
  );
  app.use(
    '/api/v1/event-logs',
    createProxy('Notification Service', SERVICE_ENDPOINTS.notification),
  );
  app.use('/api/v1/chat', createProxy('Chat Service', SERVICE_ENDPOINTS.chat));
  app.use('/api/v1/conversations', createProxy('Chat Service', SERVICE_ENDPOINTS.chat));

  return app;
}
