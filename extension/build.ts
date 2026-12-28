// Builds the Chrome extension: a folder Chrome can load, and the zip of it that the site offers.
//   node extension/build.ts                       dist-extension/ and dist/youtubeiq-extension.zip, for the live site
//   YIQ_SITE=http://localhost:4545 node extension/build.ts <folder>    a copy for tests that talks to another address, no zip
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import react from '@vitejs/plugin-react';
import { build, type InlineConfig } from 'vite';
import { PAGES, PUBLIC_KEY, SITE, VERSION, ZIP } from './src/about.ts';

/** What Chrome is told. Every permission stands here with its reason; extension/test/build.test.ts holds the list. */
export const manifest = (site: string) => ({
  manifest_version: 3,
  name: 'youtubeIQ',
  version: VERSION,
  description: "Your own youtubeIQ on YouTube's pages.",
  key: PUBLIC_KEY,
  minimum_chrome_version: '120',
  icons: { 16: 'icons/16.png', 32: 'icons/32.png', 48: 'icons/48.png', 128: 'icons/128.png' },
  action: { default_title: 'youtubeIQ', default_popup: 'popup.html', default_icon: { 16: 'icons/16.png', 32: 'icons/32.png' } },
  options_ui: { page: 'settings.html', open_in_tab: true },
  background: { service_worker: 'background.js' },
  content_scripts: [{ matches: PAGES.map((page) => page + '/*'), js: ['content.js'], run_at: 'document_idle' }],
  permissions: ['storage'], // the key, and the settings
  host_permissions: [site + '/*'], // the background worker asks our server
  externally_connectable: { matches: [site + '/'] }, // the Connect button on our own page, and no other page or extension
});

/** A zip of a folder's files. Node has no writer for it, and this is all of the format we need. */
export function zip(folder: string): Buffer {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name).slice(folder.length + 1).replaceAll('\\', '/')).sort();
  const parts: Buffer[] = [], list: Buffer[] = [];
  let at = 0;
  for (const name of files) {
    const bytes = readFileSync(join(folder, name)), packed = deflateRawSync(bytes), path = Buffer.from(name);
    // Version 2.0, UTF-8 names, deflate, 1980-01-01 (the same files give the same zip), then checksum and sizes.
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0); head.writeUInt16LE(0x0800, 2); head.writeUInt16LE(8, 4); head.writeUInt16LE(0x21, 8);
    head.writeUInt32LE(crc32(bytes), 10); head.writeUInt32LE(packed.length, 14); head.writeUInt32LE(bytes.length, 18); head.writeUInt16LE(path.length, 22);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), head, path, packed);
    const rest = Buffer.alloc(14);
    rest.writeUInt32LE(at, 10);
    list.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), head, rest, path);
    at += 30 + path.length + packed.length;
  }
  const names = Buffer.concat(list), end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4); end.writeUInt16LE(files.length, 6); end.writeUInt32LE(names.length, 8); end.writeUInt32LE(at, 12);
  return Buffer.concat([...parts, names, Buffer.from('PK\x05\x06', 'latin1'), end]);
}

/** Chrome runs the worker and the page script as plain scripts, so each is one file; the popup and the settings share theirs. */
export async function buildExtension(folder: string, site = SITE) {
  const root = import.meta.dirname, out = resolve(folder);
  const shared: InlineConfig = { root, configFile: false, logLevel: 'warn', publicDir: false, define: { __SITE__: JSON.stringify(site), 'process.env.NODE_ENV': '"production"' } };
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(join(root, 'public'), out, { recursive: true });
  cpSync(join(root, '../web/public/fonts'), join(out, 'fonts'), { recursive: true });
  await build({ ...shared, base: './', plugins: [react()], build: { outDir: out, emptyOutDir: false, modulePreload: false, rollupOptions: { input: [join(root, 'popup.html'), join(root, 'settings.html')], external: [/^\/fonts\//], output: { entryFileNames: 'assets/[name].js', chunkFileNames: 'assets/[name].js', assetFileNames: 'assets/[name][extname]' } } } });
  for (const name of ['background', 'content']) {
    await build({ ...shared, build: { outDir: out, emptyOutDir: false, lib: { entry: join(root, `src/${name}.ts`), formats: ['iife'], name: 'youtubeIQ', fileName: () => `${name}.js` } } });
  }
  const told = manifest(site);
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(told, null, 2) + '\n');
  const missing = [...Object.values(told.icons), told.action.default_popup, told.options_ui.page, told.background.service_worker, ...told.content_scripts[0].js].filter((file) => !existsSync(join(out, file)));
  if (missing.length) throw new Error(`The extension is incomplete: ${missing.join(', ')}`);
  return out;
}

if (import.meta.main) {
  const [folder] = process.argv.slice(2);
  if (folder) {
    await buildExtension(folder, process.env.YIQ_SITE);
  } else {
    const out = await buildExtension(join(import.meta.dirname, '../dist-extension'));
    mkdirSync(join(import.meta.dirname, '../dist'), { recursive: true });
    writeFileSync(join(import.meta.dirname, '../dist', ZIP), zip(out));
  }
}
