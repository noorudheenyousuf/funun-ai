import test from 'node:test';
import assert from 'node:assert/strict';
import { createHarakatMatcher } from '../harakatMatch.ts';

const PAGE = 'بَابُ الْبَيْعِ\nوَلَا يَصِحُّ بَيْعُ   الْفُضُولِيِّ';

test('keyword mode finds vowelled words anywhere on the page', () => {
  assert.ok(createHarakatMatcher('الْفُضُولِيِّ بَابُ', 'keyword')(PAGE));
  assert.ok(!createHarakatMatcher('الْفُضُولِيِّ كِتَابُ', 'keyword')(PAGE));
});

test('phrase mode needs the words together and in order', () => {
  assert.ok(createHarakatMatcher('بَيْعُ الْفُضُولِيِّ', 'phrase')(PAGE));
  assert.ok(!createHarakatMatcher('الْفُضُولِيِّ بَيْعُ', 'phrase')(PAGE));
});

test('different harakat do not match in either mode', () => {
  assert.ok(!createHarakatMatcher('بِيَعُ', 'keyword')(PAGE));
  assert.ok(!createHarakatMatcher('بِيَعُ الْفُضُولِيِّ', 'phrase')(PAGE));
});

test('the typed order of shadda and vowel does not matter', () => {
  assert.ok(createHarakatMatcher('مُحَم\u0651\u064Eد', 'phrase')('مُحَم\u064E\u0651د'));
});

test('an empty query matches nothing', () => {
  assert.ok(!createHarakatMatcher(' ', 'keyword')(PAGE));
});
