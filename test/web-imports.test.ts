import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('the web app imports nothing from the server that needs Node.js: the page would stay blank', () => {
  const seen = new Set<string>(), needsNode: string[] = [];
  const follow = (file: URL, from: string) => {
    if (seen.has(file.href)) return;
    seen.add(file.href);
    for (const [, path] of readFileSync(file, 'utf8').matchAll(/^(?:import|export) (?!type\b)(?:[^;]*? from )?'([^']+)';/gm)) {
      if (path.startsWith('node:')) needsNode.push(`${from} > ${path}`);
      else if (/^\.{1,2}\/.*\.tsx?$/.test(path)) follow(new URL(path, file), `${from} > ${path}`);
    }
  };
  const web = new URL('../web/src/', import.meta.url);
  for (const name of readdirSync(web).filter((f) => /\.tsx?$/.test(f))) follow(new URL(name, web), name);
  assert.ok([...seen].some((f) => f.includes('/server/')));
  assert.deepEqual(needsNode, []);
});
