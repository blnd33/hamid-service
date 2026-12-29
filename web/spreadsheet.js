import { normalize } from '../locales/normalize.js';

// What a stock list can hold, and the headings people give each column.
const HEADINGS = {
  code: 'code|product code|sku|barcode|رمز المنتج|الرمز|رمز|الكود|كود|باركود',
  brand: 'brand|car brand|make|الماركة|ماركة|ماركة السيارة|الشركة',
  model: 'model|car model|الموديل|موديل|موديل السيارة',
  year: 'year|years|first year|year from|from year|السنة|سنة|السنوات|من سنة|سنة الصنع',
  yearTo: 'last year|year to|to year|إلى سنة|السنة الأخيرة',
  position: 'type of glass|glass type|type|glass|position|window|نوع الزجاج|الزجاج|زجاج|الموقع',
  corner: 'side|corner|الجهة|جهة',
  variant: 'variant|النوع|نوع',
  section: 'section|shelf|location|القسم|قسم|الرف|المكان',
  quantity: 'quantity|qty|count|pieces|stock|الكمية|كمية|العدد|عدد',
  price: 'price|selling price|sale price|سعر البيع|السعر|سعر',
  cost: 'cost|cost price|purchase price|buying price|التكلفة|تكلفة|الكلفة|كلفة|سعر الشراء',
};
export const COLUMNS = Object.keys(HEADINGS);
export const NEEDED = ['brand', 'model', 'year', 'position'];

const simple = (text) => normalize(String(text ?? '')).replace(/\(.*?\)/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const KNOWN = new Map(COLUMNS.flatMap((column) => HEADINGS[column].split('|').map((heading) => [simple(heading), column])));

/** Matches headings to columns: { brand: 0, year: 3 }. The first of two equal headings is used. */
export function guessColumns(headings) {
  const found = {};
  headings.forEach((heading, i) => {
    const column = KNOWN.get(simple(heading));
    if (column && !(column in found)) found[column] = i;
  });
  return found;
}

/** Rows under the headings, with their line in the file so a problem can be found again. */
export function toRows(sheet, columns) {
  return sheet
    .map((cells, i) => ({ line: i + 1, cells }))
    .slice(1)
    .filter(({ cells }) => cells.some((cell) => cell !== null && String(cell).trim() !== ''))
    .map(({ line, cells }) => ({ line, row: Object.fromEntries(Object.entries(columns).map(([column, i]) => [column, cells[i] ?? ''])) }));
}

/** Reads CSV separated by commas, semicolons or tabs, whichever the first line uses most. */
export function parseCsv(text) {
  const clean = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const first = clean.split('\n', 1)[0];
  const separator = [',', ';', '\t'].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const rows = [[]];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    rows.at(-1).push(cell);
    cell = '';
  };
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (clean[i + 1] === '"') cell += clean[i++];
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === separator) endCell();
    else if (c === '\n') {
      endCell();
      rows.push([]);
    } else cell += c;
  }
  endCell();
  // Blank lines stay, so rows keep their line number; only those at the end go.
  while (rows.length && rows.at(-1).length === 1 && !rows.at(-1)[0]) rows.pop();
  return rows;
}

export async function readFile(file) {
  if (/\.csv$/i.test(file.name) || file.type === 'text/csv') return parseCsv(await file.text());
  // Loaded only when someone imports a file.
  const { default: readXlsxFile } = await import('read-excel-file/universal-single-thread');
  const [first] = await readXlsxFile(await file.arrayBuffer());
  return first.data;
}
