import test from 'node:test';
import assert from 'node:assert/strict';
import { costInr, priceBook, USD_TO_INR } from '../pricing.ts';
import { UsageCollector, collectUsage, fromGemini, fromGroq, startUsageCall } from '../usage.ts';

const day = new Date('2026-12-23T10:00:00Z');

test('cached input is charged at the cached price, not twice', () => {
  const inr = costInr('gemini-3.5-flash-lite', { calls: 1, input: 1_000_000, cached: 400_000, output: 100_000 }, day);
  assert.ok(Math.abs(inr - (0.6 * 0.3 + 0.4 * 0.03 + 0.1 * 2.5) * USD_TO_INR) < 1e-9);
});

test('a price change applies from its own day', () => {
  const use = { calls: 1, input: 1_000_000, cached: 0, output: 0 };
  assert.equal(costInr('gemini-3.8-flash', use, new Date('2026-12-31T23:00:00Z')), 0.75 * USD_TO_INR);
  assert.equal(costInr('gemini-3.8-flash', use, new Date('2027-01-01T00:00:00Z')), 1.5 * USD_TO_INR);
});

test('a model without a price is unknown, not free', () => {
  assert.equal(costInr('some-new-model', { calls: 1, input: 10, cached: 0, output: 10 }, day), null);
});

test('running totals replace each other, calls add up, silent calls are left out', async () => {
  const c = new UsageCollector();
  async function* stream() {
    const report = startUsageCall('a');
    for (const n of [5, 9]) {
      await new Promise((r) => setImmediate(r));
      report(fromGemini({ promptTokenCount: 100, candidatesTokenCount: n, thoughtsTokenCount: 1 }));
      yield n;
    }
  }
  await collectUsage(c, async () => {
    startUsageCall('b');
    startUsageCall('a')(fromGroq({ prompt_tokens: 10, completion_tokens: 2, prompt_tokens_details: { cached_tokens: 4 } }));
    for await (const n of stream()) if (n === 9) break;
  });
  assert.deepEqual(c.totals(), { a: { calls: 2, input: 110, cached: 4, output: 12 } });
});

test('two questions at the same time do not mix', async () => {
  const run = async (model) => {
    const c = new UsageCollector();
    await collectUsage(c, async () => {
      await new Promise((r) => setImmediate(r));
      startUsageCall(model)({ input: 1, cached: 0, output: 1 });
    });
    return Object.keys(c.totals());
  };
  assert.deepEqual(await Promise.all([run('x'), run('y')]), [['x'], ['y']]);
});

test('a price typed in by the admin counts from its day on, older questions keep theirs', () => {
  const book = priceBook({
    rates: [{ from: '2026-12-28', rate: 100 }],
    prices: { 'gemini-3.5-flash-lite': [{ from: '2026-12-28', input: 1, cached: 0.1, output: 5 }, { from: 'soon', input: 9 }] },
  });
  const use = { calls: 1, input: 1_000_000, cached: 0, output: 0 };
  assert.equal(costInr('gemini-3.5-flash-lite', use, new Date('2026-12-27T12:00:00Z'), book), 0.3 * USD_TO_INR);
  assert.equal(costInr('gemini-3.5-flash-lite', use, new Date('2026-12-29T12:00:00Z'), book), 100);
});
