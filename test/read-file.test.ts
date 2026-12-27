import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { MAX_FILE_TEXT } from '../server/coach-rules.ts';
import { readFile } from '../web/src/read-file.ts';

/** A zip file as Word and Excel write it. */
function zip(parts: Record<string, string>): Uint8Array<ArrayBuffer> {
  const heads: Buffer[] = [], list: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(parts)) {
    const packed = deflateRawSync(text), head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50); head.writeUInt16LE(8, 8); head.writeUInt16LE(name.length, 26);
    entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(packed.length, 20); entry.writeUInt16LE(name.length, 28); entry.writeUInt32LE(at, 42);
    heads.push(head, Buffer.from(name), packed); list.push(entry, Buffer.from(name));
    at += 30 + name.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(list.length / 2, 10); end.writeUInt32LE(at, 16);
  return Uint8Array.from(Buffer.concat([...heads, ...list, end]));
}
const read = (name: string, data: string | Uint8Array<ArrayBuffer>, type = '') => readFile(new File([data], name, { type }));
const word = (body: string) => zip({ 'word/document.xml': `<w:document><w:body>${body}</w:body></w:document>` });

test('text files are read whatever their letters are stored as, and long ones are cut', async () => {
  assert.deepEqual(await read('a.txt', 'One\r\nTwo é\n\n\n\nThree  '), { name: 'a.txt', size: 22, kind: 'text', data: 'One\nTwo é\n\nThree', cut: false });
  assert.equal((await read('a.csv', Uint8Array.from([0x63, 0x61, 0x66, 0xe9]))).data, 'café', 'old Windows files');
  assert.equal((await read('a.txt', Uint8Array.from([0xff, 0xfe, 0x48, 0, 0x69, 0]))).data, 'Hi');
  const long = await read('a.txt', 'x'.repeat(MAX_FILE_TEXT + 5));
  assert.deepEqual([long.data.length, long.cut], [MAX_FILE_TEXT, true]);
  for (const [data, why] of [['', /empty/], ['  \n ', /no text/], [Uint8Array.from([1, 0, 2]), /can't be read/], [Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 1]), /old Word or Excel/]] as const) await assert.rejects(read('a.bin', data), why);
  await assert.rejects(readFile({ name: 'big.txt', size: 20 * 1024 * 1024 + 1 } as File), /20 MB/);
});

test('Word: paragraphs, tables and breaks, without what was struck out', async () => {
  const p = (t: string) => `<w:p w:rsidR="1"><w:pPr><w:b/></w:pPr><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
  const { data } = await read('a.docx', word(`${p('Bees &amp; ants &#x2019;')}<w:p/><w:p><w:del><w:r><w:delText>Old</w:delText></w:r></w:del><w:r><w:t>A</w:t><w:tab/><w:t>B</w:t><w:br/><w:t>C</w:t></w:r></w:p>
    <w:tbl><w:tr><w:tc>${p('1')}</w:tc><w:tc>${p('2')}</w:tc></w:tr></w:tbl>`.replace(/\n\s+/, '')));
  assert.equal(data, 'Bees & ants ’\n\nA\tB\nC\n1\t2');
  await assert.rejects(read('a.docx', zip({ 'x.xml': 'x' })), /not a Word/);
  await assert.rejects(read('a.docx', word('x').slice(0, 60)), /damaged/);
});

test('Excel: every sheet with its name, numbers as they are and days as days', async () => {
  const { data } = await read('a.xlsx', zip({
    'xl/workbook.xml': '<workbook><workbookPr/><sheets><sheet name="Plan &amp; co" sheetId="1" r:id="rId2"/><sheet name="Two" sheetId="2" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="rId2" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>Views</t></si><si><r><t>Da</t></r><r><t>y</t></r></si></sst>',
    'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd hh:mm"/><numFmt numFmtId="165" formatCode="0.0 &quot;days&quot;"/></numFmts><cellXfs count="4"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="10"/></cellXfs></styleSheet>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"><c r="A2"><v>1234.5</v></c><c r="B2" s="3"/><c r="C2" s="1"><v>46010</v></c><c r="D2" s="2"><v>46010.75</v></c><c r="E2" s="3"><v>7</v></c><c r="F2" s="4"><v>5.2999999999999999E-2</v></c></row></sheetData></worksheet>',
    'xl/worksheets/sheet2.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>In</t></is></c><c r="B1" t="b"><v>1</v></c><c r="C1" t="str"><f>A1/B1</f><v>x</v></c></row></sheetData></worksheet>',
  }));
  assert.equal(data, 'Sheet: Plan & co\nViews\t\tDay\n1234.5\t\t2025-12-19\t2025-12-19 18:00\t7\t5.3%\nSheet: Two\nIn\tTRUE\tx');
});
