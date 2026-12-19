// Downloads Satoshi Variable (the font of vidIQ's sign-in page) from Fontshare for this build.
// Its licence (ITF Free Font License 2.0) lets us self-host it on our own site but not hand the file out, so it is
// fetched at build time and never committed to the public repo (web/public/fonts/satoshi-variable.woff2 is gitignored).
import { existsSync, writeFileSync } from 'node:fs';

const out = new URL('../web/public/fonts/satoshi-variable.woff2', import.meta.url);
if (existsSync(out)) process.exit(0);
try {
  const css = await (await fetch('https://api.fontshare.com/v2/css?f[]=satoshi@1&display=swap')).text();
  const normal = css.split('@font-face').find((block) => /font-style:\s*normal/.test(block));
  const url = normal?.match(/url\('([^']+\.woff2)'\)/)?.[1];
  if (!url) throw new Error('no woff2 in Fontshare\'s answer');
  const res = await fetch(url.startsWith('//') ? 'https:' + url : url);
  if (!res.ok) throw new Error(`download ${res.status}`);
  writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  console.log('Satoshi Variable downloaded from Fontshare.');
} catch (err) {
  // The sign-in page then falls back to Helvetica / Arial; the build goes on.
  console.warn(`Satoshi Variable not downloaded (${err.message}); sign-in page uses Helvetica.`);
}
