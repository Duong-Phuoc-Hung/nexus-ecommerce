import assert from 'node:assert/strict';
import test from 'node:test';
import { PostgresAdminOrderReader } from './infrastructure/repositories/PostgresAdminOrderReader';

test('PostgresAdminOrderReader uses Prisma ORM (groupBy, aggregate, findMany) for dashboard metrics and analytics reports', async () => {
  const calls: Array<{ method: string; args: any }> = [];

  const todayVn = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const todayMidday = new Date(`${todayVn}T12:00:00.000+07:00`);

  const fakePrisma: any = {
    order: {
      groupBy: async (args: any) => {
        calls.push({ method: 'order.groupBy', args });
        if (args.where?.createdAt?.gte && !args.where?.createdAt?.lte) {
          // todayStatusGroups
          return [
            { status: 'DELIVERED', _count: { _all: 1 }, _sum: { totalAmount: '1000000' } },
            { status: 'PAID', _count: { _all: 1 }, _sum: { totalAmount: '500000' } },
          ];
        }
        if (args.where?.createdAt?.lte) {
          // current vs previous window
          const isPrev = args.where.createdAt.lte < new Date(`${todayVn}T00:00:00.000+07:00`);
          if (isPrev) {
            return [{ status: 'DELIVERED', _count: { _all: 1 }, _sum: { totalAmount: '600000' } }];
          }
          return [
            { status: 'DELIVERED', _count: { _all: 1 }, _sum: { totalAmount: '1000000' } },
            { status: 'PAID', _count: { _all: 1 }, _sum: { totalAmount: '500000' } },
            { status: 'REFUNDED', _count: { _all: 1 }, _sum: { totalAmount: '300000' } },
            { status: 'CANCELLED', _count: { _all: 1 }, _sum: { totalAmount: '200000' } },
          ];
        }
        return [
          { status: 'DELIVERED', _count: { _all: 2 }, _sum: { totalAmount: '1600000' } },
          { status: 'PAID', _count: { _all: 1 }, _sum: { totalAmount: '500000' } },
          { status: 'REFUNDED', _count: { _all: 1 }, _sum: { totalAmount: '300000' } },
        ];
      },
      aggregate: async (args: any) => {
        calls.push({ method: 'order.aggregate', args });
        return { _sum: { totalAmount: '2100000' } };
      },
      findMany: async (args: any) => {
        calls.push({ method: 'order.findMany', args });
        if (args.select?.timeline) {
          return [{ timeline: [{ status: 'REFUND_REQUESTED' }] }];
        }
        return [
          { status: 'DELIVERED', totalAmount: '1000000', createdAt: todayMidday },
          { status: 'PAID', totalAmount: '500000', createdAt: todayMidday },
          { status: 'REFUNDED', totalAmount: '300000', createdAt: todayMidday },
          { status: 'CANCELLED', totalAmount: '200000', createdAt: todayMidday },
        ];
      },
    },
  };

  const reader = new PostgresAdminOrderReader(fakePrisma);
  const metrics = await reader.getDashboardOrderMetrics('seller-orm-1');

  assert.equal(metrics.pendingProcessing, 1);
  assert.equal(metrics.refundPending, 1);
  assert.equal(metrics.todayCount, 2);
  assert.equal(metrics.todayRevenue, 1500000);
  assert.equal(metrics.monthRevenue, 2100000);
  assert.equal(metrics.totalOrders, 4);
  assert.equal(metrics.totalNetRevenue, 1800000);
  assert.equal(metrics.cancelRefundRate, 25);

  const report = await reader.getReports({
    from: new Date(`${todayVn}T00:00:00.000+07:00`),
    to: new Date(`${todayVn}T23:59:59.999+07:00`),
    fromStr: todayVn,
    toStr: todayVn,
    granularity: 'day',
    sellerId: 'seller-orm-1',
  });

  assert.equal(report.summary.totalOrders, 4);
  assert.equal(report.summary.grossRevenue, 1500000);
  assert.equal(report.summary.refundedAmount, 300000);
  assert.equal(report.summary.netRevenue, 1200000);
  assert.equal(report.summary.cancelRefundRate, 50);
  assert.equal(report.growth.previousNetRevenue, 600000);
  assert.equal(report.growth.revenueGrowthPercent, 100);
  assert.equal(report.statusBreakdown.length, 4);
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].netRevenue, 1200000);
  assert.ok(calls.some((c) => c.method === 'order.groupBy'));
  assert.ok(calls.some((c) => c.method === 'order.aggregate'));
  assert.ok(calls.some((c) => c.method === 'order.findMany'));
});
