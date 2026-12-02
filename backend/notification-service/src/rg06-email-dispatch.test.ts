import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { NotificationController } from './interfaces/http/controllers/NotificationController';
import { NotificationStatus } from './domain/entities/Notification';

function createMockRepo() {
  const saved: any[] = [];
  return {
    saved,
    save: async (entity: any) => {
      saved.push(entity);
    },
  } as any;
}

function createMockResponse() {
  let statusCode = 200;
  let body: any = null;
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: any) {
      body = payload;
      return res;
    },
  } as unknown as Response;
  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body,
  };
}

function createInternalRequest(
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
) {
  return {
    body,
    headers: {
      'x-internal-service-key': process.env.INTERNAL_SERVICE_SECRET || 'nexus-internal-service-key',
      ...headers,
    },
  } as unknown as Request;
}

test('RG-06: dispatchInternal EMAIL calls emailService.sendEmail and only marks SENT on success', async () => {
  const repo = createMockRepo();
  const calls: Array<{ to: string; subject: string; html: string }> = [];
  const emailService = {
    sendEmail: async (opts: { to: string; subject: string; html: string }) => {
      calls.push(opts);
      return { success: true, messageId: 'msg-1' };
    },
  } as any;

  const controller = new NotificationController({} as any, emailService, repo);
  const { res, getStatus, getBody } = createMockResponse();
  await controller.dispatchInternal(
    createInternalRequest({
      recipientId: 'buyer-1',
      recipientEmail: 'buyer@example.com',
      channel: 'EMAIL',
      category: 'ORDER',
      title: 'Order Confirmed',
      body: '<p>Thank you</p>',
      idempotencyKey: 'order-email-1',
    }),
    res,
  );

  assert.equal(getStatus(), 201);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].to, 'buyer@example.com');
  assert.equal(getBody().success, true);
  assert.equal(getBody().data.status, NotificationStatus.SENT);
});

test('RG-06: dispatchInternal EMAIL records FAILED and allows idempotent retry when emailService fails first', async () => {
  const repo = createMockRepo();
  let attempt = 0;
  const emailService = {
    sendEmail: async () => {
      attempt += 1;
      if (attempt === 1) {
        return { success: false };
      }
      return { success: true, messageId: 'msg-retry' };
    },
  } as any;

  const controller = new NotificationController({} as any, emailService, repo);

  const first = createMockResponse();
  await controller.dispatchInternal(
    createInternalRequest({
      recipientId: 'buyer@example.com',
      channel: 'EMAIL',
      title: 'Order Confirmed',
      body: '<p>Attempt 1</p>',
      idempotencyKey: 'order-email-retry-1',
    }),
    first.res,
  );

  assert.equal(first.getStatus(), 502);
  assert.equal(first.getBody().success, false);
  assert.equal(first.getBody().data.status, NotificationStatus.FAILED);

  const second = createMockResponse();
  await controller.dispatchInternal(
    createInternalRequest({
      recipientId: 'buyer@example.com',
      channel: 'EMAIL',
      title: 'Order Confirmed',
      body: '<p>Attempt 2</p>',
      idempotencyKey: 'order-email-retry-1',
    }),
    second.res,
  );

  assert.equal(second.getStatus(), 201);
  assert.equal(second.getBody().success, true);
  assert.equal(second.getBody().data.status, NotificationStatus.SENT);
  assert.equal(attempt, 2);

  const third = createMockResponse();
  await controller.dispatchInternal(
    createInternalRequest({
      recipientId: 'buyer@example.com',
      channel: 'EMAIL',
      title: 'Order Confirmed',
      body: '<p>Attempt 3</p>',
      idempotencyKey: 'order-email-retry-1',
    }),
    third.res,
  );

  assert.equal(third.getStatus(), 200);
  assert.equal(third.getBody().deduplicated, true);
  assert.equal(attempt, 2);
});

test('RG-06: dispatchInternal EMAIL rejects missing/invalid recipientEmail with 400 without calling emailService', async () => {
  const repo = createMockRepo();
  let called = 0;
  const emailService = {
    sendEmail: async () => {
      called += 1;
      return { success: true };
    },
  } as any;

  const controller = new NotificationController({} as any, emailService, repo);
  const { res, getStatus, getBody } = createMockResponse();
  await controller.dispatchInternal(
    createInternalRequest({
      recipientId: 'buyer-uuid-only',
      channel: 'EMAIL',
      title: 'Order Confirmed',
      body: '<p>No email</p>',
    }),
    res,
  );

  assert.equal(getStatus(), 400);
  assert.equal(getBody().success, false);
  assert.equal(called, 0);
});
