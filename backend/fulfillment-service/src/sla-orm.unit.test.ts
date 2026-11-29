import assert from 'node:assert/strict';
import test from 'node:test';
import { PostgresSupportCaseRepository } from './infrastructure/repositories/PostgresSupportCaseRepository';

test('PostgresSupportCaseRepository.getSlaAnalytics uses Prisma ORM supportCase.findMany and computes SLA metrics', async () => {
  const todayVn = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const createdAt = new Date(`${todayVn}T09:00:00.000+07:00`);
  const onTimeUpdated = new Date(`${todayVn}T09:30:00.000+07:00`);
  const onTimeDeadline = new Date(`${todayVn}T12:00:00.000+07:00`);
  const lateUpdated = new Date(`${todayVn}T11:00:00.000+07:00`);
  const lateDeadline = new Date(`${todayVn}T10:00:00.000+07:00`);

  let capturedArgs: any = null;
  const fakePrisma: any = {
    supportCase: {
      findMany: async (args: any) => {
        capturedArgs = args;
        return [
          {
            status: 'RESOLVED',
            slaDeadline: onTimeDeadline,
            createdAt,
            updatedAt: onTimeUpdated,
          },
          {
            status: 'REJECTED',
            slaDeadline: lateDeadline,
            createdAt,
            updatedAt: lateUpdated,
          },
          {
            status: 'PENDING',
            slaDeadline: new Date(Date.now() + 2 * 3600000),
            createdAt,
            updatedAt: createdAt,
          },
        ];
      },
    },
  };

  const repo = new PostgresSupportCaseRepository(fakePrisma);
  const res = await repo.getSlaAnalytics({
    from: new Date(`${todayVn}T00:00:00.000+07:00`),
    to: new Date(`${todayVn}T23:59:59.999+07:00`),
    fromStr: todayVn,
    toStr: todayVn,
    granularity: 'day',
  });

  assert.ok(capturedArgs?.where?.createdAt?.gte);
  assert.equal(res.summary.totalCases, 3);
  assert.equal(res.summary.resolvedCases, 2);
  assert.equal(res.summary.onTimeResolvedCases, 1);
  assert.equal(res.summary.overdueCases, 1);
  assert.equal(res.summary.openCases, 1);
  assert.equal(res.summary.avgHandlingMinutes, 75);
  assert.equal(res.summary.slaComplianceRate, 50);
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0].slaComplianceRate, 50);
});
