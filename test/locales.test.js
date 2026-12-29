import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import ar from '../locales/ar.js';
import { BRANDS, findBrand } from '../locales/brands.js';
import en from '../locales/en.js';
import { translate } from '../locales/index.js';
import { CORNERS, FEATURES, POSITIONS, TINTS } from '../server/details.js';

const placeholders = (m) => [...new Set(JSON.stringify(m).match(/\{\w+\}/g))].sort();
const plain = (s) => s.replace(/[\u2068\u2069]/g, '');

test('Arabic and English have the same messages and placeholders', () => {
  assert.deepEqual(Object.keys(ar).sort(), Object.keys(en).sort());
  for (const key of Object.keys(en)) assert.deepEqual(placeholders(ar[key]), placeholders(en[key]), key);
});

test('every message the code asks for exists', () => {
  const read = (dir) => readdirSync(new URL(dir, import.meta.url)).filter((f) => /\.jsx?$/.test(f)).map((f) => readFileSync(new URL(dir + f, import.meta.url), 'utf8')).join('\n');
  const used = [
    ...[...read('../web/').matchAll(/\bt\('([^']+)'/g)].map((m) => m[1]),
    ...[...read('../server/').matchAll(/new Problem\(\d+, '([^']+)'/g)].map((m) => `error.${m[1]}`),
  ];
  assert.ok(used.length > 60);
  for (const key of used) assert.ok(key in en, key);
});

test('every glass type, side, tint and detail has a name', () => {
  const keys = [
    ...Object.keys(POSITIONS).flatMap((p) => [`position.${p}`, `position.${p}Window`, `position.${p}Short`]),
    ...Object.keys(CORNERS).map((c) => `corner.${c}`),
    ...Object.keys(TINTS).map((x) => `tint.${x}`),
    ...Object.keys(FEATURES).map((f) => `feature.${f}`),
  ];
  for (const key of keys) assert.ok(key in en, key);
});

test('plurals follow each language', () => {
  assert.equal(translate('en', 'pieces', { count: 1 }), '1 piece');
  assert.equal(translate('en', 'pieces', { count: 1200 }), '1,200 pieces');
  assert.deepEqual([1, 2, 5, 11].map((count) => translate('ar', 'pieces', { count })), ['قطعة واحدة', 'قطعتان', '5 قطع', '11 قطعة']);
});

test('names inside Arabic sentences are kept from scrambling the order', () => {
  const text = translate('ar', 'move.transfer', { n: 2, from: 'Section A', to: 'B-2' });
  assert.equal(plain(text), 'نقل 2 من Section A إلى B-2');
  assert.match(text, /\u2068Section A\u2069/);
});

test('brands are recognised in either language', () => {
  for (const name of ['Toyota', 'toyota ', 'تويوتا']) assert.equal(findBrand(name)?.en, 'Toyota', name);
  assert.equal(findBrand('Land Rover').en, 'Land Rover');
  assert.equal(findBrand('شيفروليت').en, 'Chevrolet');
  assert.equal(findBrand('constructor'), undefined);
  assert.equal(findBrand(''), undefined);
});

test('every brand marked as having a logo has one, and none is unused', () => {
  const files = readdirSync(new URL('../web/public/brands/', import.meta.url)).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5));
  assert.deepEqual(BRANDS.filter((b) => b.logo).map((b) => b.key).sort(), files.sort());
});
