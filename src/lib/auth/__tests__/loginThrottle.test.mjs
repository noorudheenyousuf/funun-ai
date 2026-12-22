import test from 'node:test';
import assert from 'node:assert/strict';
import { clearLoginAttempts, consumeLoginAttempt } from '../loginThrottle.ts';

/** Minimal in-memory stand-in for the supabase-js calls the throttle makes. */
function fakeDb({ fail = false } = {}) {
  const rows = new Map();
  const from = () => {
    const filters = [];
    let op = 'select';
    let payload;
    const run = async () => {
      await new Promise((r) => setImmediate(r));
      if (fail) return { data: null, error: { message: 'down' } };
      if (op === 'insert') {
        if (rows.has(payload.bucket_key)) return { error: { code: '23505', message: 'duplicate' } };
        rows.set(payload.bucket_key, { ...payload });
        return { error: null };
      }
      const hits = [...rows.values()].filter((r) => filters.every((f) => f(r)));
      if (op === 'update') hits.forEach((r) => Object.assign(r, payload));
      if (op === 'delete') hits.forEach((r) => rows.delete(r.bucket_key));
      return { data: hits.map((r) => ({ ...r })), error: null };
    };
    const q = {
      select: () => q,
      insert: (p) => ((op = 'insert'), (payload = p), q),
      update: (p) => ((op = 'update'), (payload = p), q),
      delete: () => ((op = 'delete'), q),
      eq: (c, v) => (filters.push((r) => r[c] === v), q),
      in: (c, v) => (filters.push((r) => v.includes(r[c])), q),
      maybeSingle: async () => {
        const { data, error } = await run();
        return { data: data?.[0] ?? null, error };
      },
      then: (ok, bad) => run().then(ok, bad),
    };
    return q;
  };
  return { from, rows };
}

const tryTimes = async (db, n, ip = '1.1.1.1') => {
  const out = [];
  for (let i = 0; i < n; i++) out.push(await consumeLoginAttempt(db, 'a@b.c', ip));
  return out;
};

test('the sixth attempt is blocked, only for that address', async () => {
  const db = fakeDb();
  assert.deepEqual(await tryTimes(db, 7), [true, true, true, true, true, false, false]);
  assert.equal(await consumeLoginAttempt(db, 'A@b.c ', '1.1.1.1'), false);
  assert.equal(await consumeLoginAttempt(db, 'a@b.c', '2.2.2.2'), true);
  assert.equal(await consumeLoginAttempt(db, 'other@b.c', '1.1.1.1'), true);
});

test('the block ends 15 minutes after the last counted attempt', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const db = fakeDb();
  await tryTimes(db, 5);
  t.mock.timers.tick(14 * 60_000);
  assert.deepEqual(await tryTimes(db, 1), [false]);
  t.mock.timers.tick(60_000);
  assert.deepEqual(await tryTimes(db, 1), [true]);
});

test('many addresses together are stopped at the account limit', async () => {
  const db = fakeDb();
  let allowed = 0;
  for (let i = 0; i < 30; i++) if ((await tryTimes(db, 1, `10.0.0.${i}`))[0]) allowed++;
  assert.equal(allowed, 20);
});

test('parallel attempts cannot exceed the limit', async () => {
  const db = fakeDb();
  const results = await Promise.all(Array.from({ length: 40 }, () => consumeLoginAttempt(db, 'a@b.c', '1.1.1.1')));
  assert.ok(results.filter(Boolean).length <= 5);
});

test('a correct password clears the counters; no email or address is stored', async () => {
  const db = fakeDb();
  await tryTimes(db, 4);
  assert.ok([...db.rows.keys()].every((k) => !k.includes('a@b.c') && !k.includes('1.1.1.1')));
  await clearLoginAttempts(db, 'a@b.c', '1.1.1.1');
  assert.equal(db.rows.size, 0);
});

test('a database failure does not lock people out', async (t) => {
  t.mock.method(console, 'error', () => {});
  assert.equal(await consumeLoginAttempt(fakeDb({ fail: true }), 'a@b.c', '1.1.1.1'), true);
});
