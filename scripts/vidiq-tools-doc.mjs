// Writes docs/vidiq-mcp-tools.md and server/vidiq-credits.json from a saved vidIQ `tools/list` reply: node scripts/vidiq-tools-doc.mjs data/vidiq-tools.json
import { readFileSync, writeFileSync } from 'node:fs';

const [file] = process.argv.slice(2);
const tools = JSON.parse(readFileSync(file, 'utf8'));
const cell = (text) => String(text ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
const cost = (t) => {
  const line = t.description.match(/Cost:[^\n]*/)?.[0] ?? '';
  const plain = line.match(/^Cost: (\d+) credit\(s\) per call\.$/);
  return plain ? plain[1] : line ? 'see below' : 'not stated';
};
const params = (schema) => Object.entries(schema?.properties ?? {}).map(([name, p]) =>
  `| \`${name}\` | ${cell(p.type ?? (p.enum ? 'enum' : p.anyOf ? 'any of' : ''))}${p.enum ? ': ' + p.enum.map((e) => `\`${e}\``).join(', ') : ''} | ${(schema.required ?? []).includes(name) ? 'yes' : ''} | ${cell(p.description)} |`);

const out = [
  '# vidIQ MCP tools (real list)',
  '',
  `Read from \`tools/list\` on \`https://mcp.vidiq.com/mcp\` with the owner's vidIQ account (Free plan) on 2026-12-19, vidiq-data ticket 01. ${tools.length} tools. This list wins over the one in \`docs/vidiq-access.md\`. Credits come from each tool's own "Cost:" line; regenerate with \`node scripts/vidiq-tools-doc.mjs <saved tools/list JSON>\`.`,
  '',
  '| Tool | Title | Credits | Read-only |',
  '|---|---|---|---|',
  ...tools.map((t) => `| [\`${t.name}\`](#${t.name}) | ${cell(t.title)} | ${cost(t)} | ${t.annotations?.readOnlyHint ? 'yes' : 'no'} |`),
  '',
];
for (const t of tools) {
  out.push(`## ${t.name}`, '', `**${cell(t.title)}**`, '', t.description.trim(), '');
  const rows = params(t.inputSchema);
  out.push(...(rows.length ? ['| Input | Type | Required | Description |', '|---|---|---|---|', ...rows] : ['No input.']), '');
}
writeFileSync('docs/vidiq-mcp-tools.md', out.join('\n'));

// Credits a call may spend, for the daily limit: the plain price; a price that depends on size takes the highest number
// its Cost line names; no Cost line costs 0; a Cost line without a number is null (youtubeIQ refuses to call it).
// shortcut: the highest number over-books size-priced tools against the daily limit; book vidIQ's quote when a page uses one.
// readOnly: the tools vidIQ marks read-only, the only ones whose replies are cached.
const credits = Object.fromEntries(tools.map((t) => {
  const line = t.description.match(/Cost[^\n]*/)?.[0];
  const numbers = (line?.match(/\d[\d,]*/g) ?? []).map((n) => Number(n.replace(/,/g, '')));
  return [t.name, !line ? 0 : numbers.length ? Math.max(...numbers) : null];
}));
const readOnly = tools.filter((t) => t.annotations?.readOnlyHint).map((t) => t.name);
writeFileSync('server/vidiq-credits.json', JSON.stringify({ credits, readOnly }, null, 2) + '\n');
console.log(`docs/vidiq-mcp-tools.md: ${tools.length} tools`);
