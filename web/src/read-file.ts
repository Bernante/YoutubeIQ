import { MAX_FILE_BYTES, MAX_FILE_TEXT } from '../../server/coach-rules.ts';

/** What our server gets of a file: its text, or a small copy of a picture. The file itself never leaves the browser. */
export type ReadFile = { name: string; size: number; kind: 'text' | 'picture'; data: string; /** Only its beginning was read. */ cut: boolean };

const MAX_XML = 60_000_000; // bytes of one part of a Word or Excel file after unpacking, so a broken one can't fill the memory
const LONG_EDGE = 1568; // pixels: Claude makes bigger pictures this small anyway
const OLD_OFFICE = 'd0cf11e0';
export const ACCEPT = '.txt,.md,.csv,.tsv,.json,.srt,.vtt,.pdf,.docx,.xlsx,image/jpeg,image/png,image/webp,image/gif';

export class FileError extends Error {}

/** The parts of a zip file (Word and Excel files are one), unpacked when asked for. */
function unzip(bytes: Uint8Array<ArrayBuffer>): (name: string) => Promise<string | null> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), broken = new FileError('This file is damaged, or locked with a password.');
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw broken;
  const parts = new Map<string, { method: number; packed: number; at: number }>();
  for (let i = 0, at = view.getUint32(end + 16, true); i < view.getUint16(end + 10, true); i++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw broken;
    const name = view.getUint16(at + 28, true);
    parts.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)), { method: view.getUint16(at + 10, true), packed: view.getUint32(at + 20, true), at: view.getUint32(at + 42, true) });
    at += 46 + name + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return async (name) => {
    const part = parts.get(name);
    if (!part) return null;
    if (part.at + 30 > bytes.length) throw broken;
    const from = part.at + 30 + view.getUint16(part.at + 26, true) + view.getUint16(part.at + 28, true), packed = bytes.subarray(from, from + part.packed);
    if (part.method === 0) return new TextDecoder().decode(packed);
    if (part.method !== 8) throw broken;
    const text = new TextDecoder();
    let out = '', size = 0;
    try {
      for await (const chunk of new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')) as unknown as AsyncIterable<Uint8Array>) {
        size += chunk.length;
        if (size > MAX_XML) throw new FileError('There is too much in this file to read it here. Save the part you need as its own file.');
        out += text.decode(chunk, { stream: true });
      }
    } catch (err) { throw err instanceof FileError ? err : broken; }
    return out + text.decode();
  };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (xml: string) => xml.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
  const code = hex ? parseInt(hex, 16) : Number(dec);
  return name ? ENTITIES[name] ?? all : code <= 0x10ffff ? String.fromCodePoint(code) : all;
});
/** All text in the <t> elements of `xml`, without how to say it in Japanese (<rPh>). */
const texts = (xml: string) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => plain(m[1])).join('');
const attribute = (tag: string, name: string) => plain(tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? '');

async function readWord(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const xml = await unzip(bytes)('word/document.xml');
  if (xml === null) throw new FileError('This is not a Word document.');
  // Text that was struck out (w:del) has its own element, so it is not read. Cells of a table stand next to each other.
  return plain(xml.replace(/<w:p\b[^>]*\/>/g, '\n').replace(/<\/w:p>\s*<\/w:tc>/g, '\t').replace(/<\/w:tr>|<w:br\b[^>]*>|<w:cr\b[^>]*>|<\/w:p>/g, '\n').replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<(w:delText|w:instrText|wp:posOffset|wp14:pct\w+)\b[^>]*>[^<]*<\/\1>/g, '').replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '').replace(/<[^>]+>/g, ''));
}

/** Whether a cell format shows a day or a time, or a share as a percentage. */
const formatOf = (id: number, code: string) => (id === 9 || id === 10 || code.includes('%') ? 'percent' : (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || /[ymdhs]/i.test(code.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '')) ? 'date' : null);
/** Excel counts days, from the end of 1899 or, in files of old Macs, from 1904. */
function dayOf(serial: number, from1904: boolean): string {
  const at = new Date(Math.round((serial + (from1904 ? 1462 : 0) - 25_569) * 86_400) * 1_000);
  if (Number.isNaN(at.getTime())) return String(serial);
  const text = at.toISOString();
  return serial < 1 ? text.slice(11, 16) : text.endsWith('T00:00:00.000Z') ? text.slice(0, 10) : text.slice(0, 16).replace('T', ' ');
}

async function readExcel(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const part = unzip(bytes), book = await part('xl/workbook.xml');
  if (book === null) throw new FileError('This is not an Excel file.');
  const strings = [...(await part('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => texts(m[1] ?? ''));
  const styles = await part('xl/styles.xml') ?? '', codes = new Map([...styles.matchAll(/<numFmt\b[^>]*>/g)].map(([tag]) => [Number(attribute(tag, 'numFmtId')), attribute(tag, 'formatCode')]));
  const formats = [...(styles.match(/<cellXfs\b[\s\S]*?<\/cellXfs>/)?.[0] ?? '').matchAll(/<xf\b[^>]*>/g)].map(([tag]) => { const id = Number(attribute(tag, 'numFmtId')); return formatOf(id, codes.get(id) ?? ''); });
  const targets = new Map([...(await part('xl/_rels/workbook.xml.rels') ?? '').matchAll(/<Relationship\b[^>]*>/g)].map(([tag]) => [attribute(tag, 'Id'), attribute(tag, 'Target')]));
  const from1904 = /<workbookPr\b[^>]*\bdate1904="(1|true)"/.test(book), out: string[] = [];
  const shown = (n: number, raw: string, format: string | null | undefined) => (format === 'date' ? dayOf(n, from1904) : format === 'percent' ? Number((n * 100).toPrecision(12)) + '%' : raw);
  let length = 0;
  for (const [sheet] of book.matchAll(/<sheet\b[^>]*>/g)) {
    const target = targets.get(attribute(sheet, 'r:id')) ?? '', xml = await part(target.startsWith('/') ? target.slice(1) : 'xl/' + target);
    if (!xml) continue; // a chart on its own sheet
    out.push(`Sheet: ${attribute(sheet, 'name')}`);
    for (const [, row] of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells: string[] = [];
      for (const [, tag, inside = ''] of row.matchAll(/<c\b((?:[^>/]|\/(?!>))*)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const type = attribute(tag, 't'), raw = plain(inside.match(/<v>([^<]*)<\/v>/)?.[1] ?? '');
        const column = [...attribute(tag, 'r').replace(/\d/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
        const value = type === 's' ? strings[Number(raw)] ?? '' : type === 'inlineStr' ? texts(inside) : type === 'b' ? (raw === '1' ? 'TRUE' : 'FALSE')
          : raw && (!type || type === 'n') ? shown(Number(raw), raw, formats[Number(attribute(tag, 's') || 0)]) : raw;
        if (column >= 0 && column < 16_384) cells[column] = value.replace(/\s+/g, ' ');
      }
      const text = Array.from(cells, (c) => c ?? '').join('\t').trimEnd();
      if (text) length += out.push(text) && text.length;
      if (length > MAX_FILE_TEXT) return out.join('\n');
    }
  }
  return length ? out.join('\n') : '';
}

async function readPdf(data: Uint8Array): Promise<string> {
  // Only loaded when somebody attaches a PDF.
  const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  GlobalWorkerOptions.workerSrc = worker.default;
  const task = getDocument({ data });
  try {
    const pdf = await task.promise;
    let out = '';
    for (let n = 1; n <= pdf.numPages && out.length <= MAX_FILE_TEXT; n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
      out += items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join('') + '\n\n';
    }
    if (!out.trim()) throw new FileError('This PDF has no text in it, only pictures (a scan?). Attach a picture of the page you mean.');
    return out;
  } catch (err) {
    if (err instanceof FileError) throw err;
    throw new FileError((err as Error).name === 'PasswordException' ? 'This PDF is locked with a password.' : 'This PDF could not be read.');
  } finally { void task.destroy(); }
}

async function readPicture(file: File): Promise<string> {
  const picture = await createImageBitmap(file).catch(() => { throw new FileError('This picture could not be read. Save it as JPG or PNG.'); });
  const scale = Math.min(1, LONG_EDGE / Math.max(picture.width, picture.height)), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#fff'; // behind a see-through picture
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}

function readText(bytes: Uint8Array): string {
  const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : null;
  if (!wide && bytes.includes(0)) throw new FileError('This kind of file can\'t be read. Attach text, PDF, Word (.docx), Excel (.xlsx) or a picture.');
  if (wide) return new TextDecoder(wide).decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

/** Reads a file here in the browser: Vercel takes 4.5 MB at most in one request, so the file itself could not be sent. */
export async function readFile(file: File): Promise<ReadFile> {
  if (file.size > MAX_FILE_BYTES) throw new FileError('This file is bigger than 20 MB.');
  if (!file.size) throw new FileError('This file is empty.');
  const about = { name: file.name.slice(-200) || 'File', size: file.size };
  if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') return { ...about, kind: 'picture', data: await readPicture(file), cut: false };
  const bytes = new Uint8Array(await file.arrayBuffer()), start = [...bytes.subarray(0, 4)].map((b) => b.toString(16).padStart(2, '0')).join(''), ending = file.name.split('.').at(-1)!.toLowerCase();
  if (start === OLD_OFFICE) throw new FileError('This is an old Word or Excel file, or one with a password. Open it and save it as .docx or .xlsx without a password.');
  const text = (start === '25504446' ? await readPdf(bytes) : start === '504b0304' ? await (ending === 'xlsx' || ending === 'xlsm' ? readExcel : readWord)(bytes) : readText(bytes))
    .replace(/\r\n?/g, '\n').replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (!text) throw new FileError('There is no text in this file.');
  return { ...about, kind: 'text', data: text.slice(0, MAX_FILE_TEXT), cut: text.length > MAX_FILE_TEXT };
}
