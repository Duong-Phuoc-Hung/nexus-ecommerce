#!/usr/bin/env node

/**
 * =============================================================================
 * Project Nexus - Cloud All-in-One Runner (Render Free Tier / 0-VND Deploy)
 * Chạy toàn bộ 7 Microservices + API Gateway + Socket.IO (Auction & Chat)
 * trên CÙNG 1 cổng public (process.env.PORT) để deploy miễn phí lên Render.
 * =============================================================================
 */

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');

const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  require('dotenv').config({ path: envPath });
}

const PUBLIC_PORT = Number(process.env.PORT) || 4000;

// Đồng bộ secret JWT & internal S2S giữa các service chạy cùng container
const sharedAccessSecret = process.env.JWT_ACCESS_SECRET?.trim() || process.env.JWT_SECRET?.trim();
if (sharedAccessSecret) {
  process.env.JWT_ACCESS_SECRET = sharedAccessSecret;
  process.env.JWT_SECRET = sharedAccessSecret;
  if (!process.env.INTERNAL_SERVICE_JWT_SECRET?.trim()) {
    process.env.INTERNAL_SERVICE_JWT_SECRET = sharedAccessSecret;
  }
}

const s2sRootSecret = sharedAccessSecret || crypto.randomBytes(32).toString('hex');
if (!process.env.EMAIL_DELIVERY_SECRET?.trim()) {
  process.env.EMAIL_DELIVERY_SECRET = crypto
    .createHmac('sha256', s2sRootSecret)
    .update('nexus-email-delivery')
    .digest('hex');
}
if (!process.env.INTERNAL_SERVICE_SECRET?.trim()) {
  process.env.INTERNAL_SERVICE_SECRET = crypto
    .createHmac('sha256', s2sRootSecret)
    .update('nexus-internal-service')
    .digest('hex');
}

const INTERNAL_PORTS = {
  user: 4001,
  catalog: 4002,
  commerce: 4003,
  auction: 4004,
  fulfillment: 4005,
  notification: 4006,
  chat: 4008,
};

// Đảm bảo mọi giao tiếp nội bộ giữa các service đi qua 127.0.0.1 ngay cả khi NODE_ENV=production
process.env.USER_SERVICE_PORT = String(INTERNAL_PORTS.user);
process.env.CATALOG_SERVICE_PORT = String(INTERNAL_PORTS.catalog);
process.env.COMMERCE_SERVICE_PORT = String(INTERNAL_PORTS.commerce);
process.env.AUCTION_SERVICE_PORT = String(INTERNAL_PORTS.auction);
process.env.FULFILLMENT_SERVICE_PORT = String(INTERNAL_PORTS.fulfillment);
process.env.NOTIFICATION_SERVICE_PORT = String(INTERNAL_PORTS.notification);
process.env.CHAT_SERVICE_PORT = String(INTERNAL_PORTS.chat);

process.env.USER_SERVICE_URL = `http://127.0.0.1:${INTERNAL_PORTS.user}`;
process.env.CATALOG_SERVICE_URL = `http://127.0.0.1:${INTERNAL_PORTS.catalog}`;
process.env.COMMERCE_SERVICE_URL = `http://127.0.0.1:${INTERNAL_PORTS.commerce}`;
process.env.AUCTION_SERVICE_URL = `http://127.0.0.1:${INTERNAL_PORTS.auction}`;
process.env.FULFILLMENT_SERVICE_URL = `http://127.0.0.1:${INTERNAL_PORTS.fulfillment}`;
process.env.NOTIFICATION_SERVICE_URL = `http://127.0.0.1:${INTERNAL_PORTS.notification}`;
process.env.CHAT_SERVICE_URL = `http://127.0.0.1:${INTERNAL_PORTS.chat}`;

const WS_ROUTES = [
  { prefix: '/ws/auction/socket.io', targetPort: INTERNAL_PORTS.auction, rewriteTo: '/socket.io' },
  { prefix: '/ws/chat/socket.io', targetPort: INTERNAL_PORTS.chat, rewriteTo: '/socket.io' },
];

function resolveWsRoute(url = '') {
  for (const route of WS_ROUTES) {
    if (url.startsWith(route.prefix)) {
      const rest = url.slice(route.prefix.length);
      return {
        targetPort: route.targetPort,
        targetPath: `${route.rewriteTo}${rest || ''}`,
      };
    }
  }
  return null;
}

function proxyHttpRequest(req, res, targetPort, targetPath) {
  const headers = { ...req.headers, host: `127.0.0.1:${targetPort}` };
  const upstreamReq = http.request(
    {
      hostname: '127.0.0.1',
      port: targetPort,
      path: targetPath,
      method: req.method,
      headers,
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    },
  );

  upstreamReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'WebSocket upstream unavailable', details: err.message }));
    }
  });

  req.pipe(upstreamReq);
}

function proxyWebSocketUpgrade(req, clientSocket, head, targetPort, targetPath) {
  const upstreamSocket = net.connect({ host: '127.0.0.1', port: targetPort }, () => {
    const lines = [`${req.method || 'GET'} ${targetPath} HTTP/${req.httpVersion || '1.1'}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const key = req.rawHeaders[i];
      const val = req.rawHeaders[i + 1];
      if (key.toLowerCase() === 'host') {
        lines.push(`${key}: 127.0.0.1:${targetPort}`);
      } else {
        lines.push(`${key}: ${val}`);
      }
    }
    lines.push('', '');
    upstreamSocket.write(lines.join('\r\n'));
    if (head && head.length > 0) {
      upstreamSocket.write(head);
    }
    upstreamSocket.pipe(clientSocket);
    clientSocket.pipe(upstreamSocket);
  });

  const cleanup = () => {
    if (!clientSocket.destroyed) clientSocket.destroy();
    if (!upstreamSocket.destroyed) upstreamSocket.destroy();
  };

  upstreamSocket.on('error', cleanup);
  clientSocket.on('error', cleanup);
  upstreamSocket.on('close', () => {
    if (!clientSocket.destroyed) clientSocket.end();
  });
  clientSocket.on('close', () => {
    if (!upstreamSocket.destroyed) upstreamSocket.end();
  });
}

function listenAsync(server, port, host, label) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      console.log(`[Nexus Cloud] ${label} listening on http://${host}:${port}`);
      resolve(server);
    });
  });
}

async function startAllInOne() {
  console.log('\n======================================================================');
  console.log('[Nexus Cloud] Starting All-in-One Backend Cluster...');
  console.log('======================================================================\n');

  const backendDir = path.join(__dirname, '..', 'backend');
  const runningServers = [];

  const simpleServices = [
    { name: 'user-service', port: INTERNAL_PORTS.user, entry: 'user-service/dist/app' },
    { name: 'catalog-service', port: INTERNAL_PORTS.catalog, entry: 'catalog-service/dist/app' },
    { name: 'commerce-service', port: INTERNAL_PORTS.commerce, entry: 'commerce-service/dist/app' },
    {
      name: 'fulfillment-service',
      port: INTERNAL_PORTS.fulfillment,
      entry: 'fulfillment-service/dist/app',
    },
    {
      name: 'notification-service',
      port: INTERNAL_PORTS.notification,
      entry: 'notification-service/dist/app',
    },
  ];

  for (const svc of simpleServices) {
    const { createApplication } = require(path.join(backendDir, svc.entry));
    const app = createApplication();
    const server = http.createServer(app);
    await listenAsync(server, svc.port, '127.0.0.1', svc.name);
    runningServers.push(server);
  }

  // Auction service + Socket.IO
  {
    const { createApplication } = require(path.join(backendDir, 'auction-service/dist/app'));
    const { initAuctionSocket } = require(
      path.join(backendDir, 'auction-service/dist/infrastructure/websocket/socket'),
    );
    const server = http.createServer(createApplication());
    initAuctionSocket(server);
    await listenAsync(server, INTERNAL_PORTS.auction, '127.0.0.1', 'auction-service (+WS)');
    runningServers.push(server);
  }

  // Chat service + Socket.IO
  {
    const { createApplication } = require(path.join(backendDir, 'chat-service/dist/app'));
    const { initChatSocket } = require(
      path.join(backendDir, 'chat-service/dist/infrastructure/websocket/socket'),
    );
    const server = http.createServer(createApplication());
    initChatSocket(server);
    await listenAsync(server, INTERNAL_PORTS.chat, '127.0.0.1', 'chat-service (+WS)');
    runningServers.push(server);
  }

  // Public API Gateway + WebSocket Upgrade Router
  const { createApplication: createGatewayApp } = require(
    path.join(backendDir, 'api-gateway/dist/app'),
  );
  const gatewayApp = createGatewayApp();
  const gatewayServer = http.createServer((req, res) => {
    const wsRoute = resolveWsRoute(req.url || '');
    if (wsRoute) {
      proxyHttpRequest(req, res, wsRoute.targetPort, wsRoute.targetPath);
      return;
    }
    gatewayApp(req, res);
  });

  gatewayServer.on('upgrade', (req, clientSocket, head) => {
    const wsRoute = resolveWsRoute(req.url || '');
    if (!wsRoute) {
      clientSocket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      clientSocket.destroy();
      return;
    }
    proxyWebSocketUpgrade(req, clientSocket, head, wsRoute.targetPort, wsRoute.targetPath);
  });

  await listenAsync(gatewayServer, PUBLIC_PORT, '0.0.0.0', 'api-gateway (Public HTTP + WS)');
  runningServers.push(gatewayServer);

  const shutdown = () => {
    console.log('\n[Nexus Cloud] Shutting down servers...');
    for (const srv of runningServers) {
      try {
        srv.close();
      } catch {
        // ignore close errors
      }
    }
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startAllInOne().catch((err) => {
  console.error('[Nexus Cloud] Fatal startup error:', err);
  process.exit(1);
});
