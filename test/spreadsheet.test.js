import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ar from '../locales/ar.js';
import en from '../locales/en.js';
import { COLUMNS, guessColumns, parseCsv, readFile, toRows } from '../web/spreadsheet.js';

test('headings are recognised in either language, in any order', () => {
  assert.deepEqual(guessColumns(['Qty', 'Year', 'Last Year', 'MODEL ', 'Car brand', 'Glass type', 'Notes']), { quantity: 0, year: 1, yearTo: 2, model: 3, brand: 4, position: 5 });
  assert.deepEqual(guessColumns(['الماركة', 'الموديل', 'السنة', 'نوع الزجاج', 'الكمية', 'القسم', 'سعر البيع']), { brand: 0, model: 1, year: 2, position: 3, quantity: 4, section: 5, price: 6 });
});

test('the example file\'s own headings are all recognised', () => {
  for (const words of [en, ar]) {
    const headings = COLUMNS.map((c) => words[`column.${c}`]);
    assert.deepEqual(Object.keys(guessColumns(headings)).sort(), [...COLUMNS].sort());
  }
});

test('CSV files with quotes, semicolons and Windows line endings are read', () => {
  assert.deepEqual(parseCsv('\ufeffa,b\r\n"x, y","say ""hi"""\r\n\r\n1,2'), [['a', 'b'], ['x, y', 'say "hi"'], [''], ['1', '2']]);
  assert.deepEqual(parseCsv('a;b\n1,5;2'), [['a', 'b'], ['1,5', '2']]);
  assert.deepEqual(parseCsv('a,b\n"two\nlines",2'), [['a', 'b'], ['two\nlines', '2']]);
});

test('rows keep their line number in the file and drop empty lines', () => {
  const sheet = [['Brand', 'Year'], ['Kia', 2020], [null, null], ['Toyota', '2018-2024']];
  assert.deepEqual(toRows(sheet, { brand: 0, year: 1 }), [{ line: 2, row: { brand: 'Kia', year: 2020 } }, { line: 4, row: { brand: 'Toyota', year: '2018-2024' } }]);
});

test('a blank line does not shift the row numbers after it', () => {
  const rows = toRows(parseCsv('brand,model\nKia,Rio\n\nFord,Focus\n\n'), { brand: 0 });
  assert.deepEqual(rows.map((r) => r.line), [2, 4]);
});

test('a real Excel file with Arabic headings is read', async () => {
  const sheet = await readFile(new File([readFileSync(new URL('./stock-list.xlsx', import.meta.url))], 'stock-list.xlsx'));
  const rows = toRows(sheet, guessColumns(sheet[0]));
  assert.deepEqual(rows.map((r) => r.line), [2, 4, 5]);
  assert.deepEqual(rows[0].row, { code: 'XL-1', brand: 'تويوتا', model: 'كامري', year: '2018-2024', position: 'أمامي', section: 'A', quantity: 4, price: 85000, cost: 60000.5 });
  assert.equal(rows[1].row.code, 1002);
});
