import test from 'node:test';
import assert from 'node:assert/strict';
import { claimDevice } from '../deviceOwner.ts';

const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
};

test('a second account starts clean and the first gets its history back', () => {
  const s = store({ funun_recent_books_v1: 'A', funun_phrase_highlights_v1_x_1: 'H', funun_theme: 'dark' });
  assert.equal(claimDevice(s, 'a', false), false);
  assert.equal(claimDevice(s, 'b', true), true);
  assert.equal(s.getItem('funun_recent_books_v1'), null);
  assert.equal(s.getItem('funun_phrase_highlights_v1_x_1'), null);
  assert.equal(s.getItem('funun_theme'), 'dark');
  s.setItem('funun_recent_books_v1', 'B');
  claimDevice(s, 'a', false);
  assert.equal(s.getItem('funun_recent_books_v1'), 'A');
  assert.equal(s.getItem('funun_phrase_highlights_v1_x_1'), 'H');
  claimDevice(s, 'b', false);
  assert.equal(s.getItem('funun_recent_books_v1'), 'B');
});

test('history with no recorded owner stays for an old account, not for a brand new one', () => {
  const old = store({ funun_recent_books_v1: 'X' });
  claimDevice(old, 'a', false);
  assert.equal(old.getItem('funun_recent_books_v1'), 'X');
  const fresh = store({ funun_recent_books_v1: 'X' });
  claimDevice(fresh, 'new', true);
  assert.equal(fresh.getItem('funun_recent_books_v1'), null);
});
