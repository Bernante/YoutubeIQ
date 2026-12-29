import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv } from '../server/csv.ts';

test('no cell starts a formula in a spreadsheet, and quotes, commas and lines stay in their cell', () => {
  for (const start of ['=', '+', '-', '@', '\t', '\r', '\n', '＝', '＋', '－', '＠']) assert.equal(toCsv([[start + '1+1']]), `\uFEFF"'${start}1+1"\r\n`);
  assert.equal(toCsv([['a "b", c', 'line\nnext', '1-2']]), '\uFEFF"a ""b"", c","line\nnext","1-2"\r\n');
});
