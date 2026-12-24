import test from 'node:test';
import assert from 'node:assert/strict';
import { canBuyPlan, planExpired } from '../plans.ts';

const day = 86_400_000;

test('a bought plan ends after 30 days, a plan given by the admin does not', () => {
  const start = '2026-01-01T00:00:00Z';
  const at = (days) => Date.parse(start) + days * day;
  assert.equal(planExpired('payment', start, at(29)), false);
  assert.equal(planExpired('payment', start, at(30)), true);
  assert.equal(planExpired('admin', start, at(400)), false);
});

test('a plan is bought when none is running, when used up, or to move up', () => {
  assert.equal(canBuyPlan('p99', null), true);
  assert.equal(canBuyPlan('p99', { plan: 'p99', left: 500_000 }), false);
  assert.equal(canBuyPlan('p99', { plan: 'p99', left: 10_000 }), true);
  assert.equal(canBuyPlan('p500', { plan: 'p99', left: 500_000 }), true);
  assert.equal(canBuyPlan('p99', { plan: 'p500', left: 500_000 }), false);
});
