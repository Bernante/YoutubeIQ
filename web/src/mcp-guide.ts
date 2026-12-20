/** vidIQ's Setup Guide (app.vidiq.com/account/settings/mcp, read live 2026-12-20): its steps and commands, word for word. */
const SERVER = 'https://mcp.vidiq.com/mcp';
const KEY_WARNING = 'Do not share your key or commit it to version control.';
const keyCommand = 'Generate your API key on this page and replace YOUR_API_KEY in the command shown on the right';
const inShell = `${KEY_WARNING} This command saves your key in plaintext and may leave it in shell history.`;

export type Assistant = { name: string } & (
  | { quick: string; text: string }
  | { steps: string[]; link?: string; config: string; warning?: string; env?: string }
);

export const ASSISTANTS: Assistant[] = [
  { name: 'Claude', quick: 'https://claude.ai/directory/vidiq', text: 'Install our official Claude connector in one click. Sign in once, and vidIQ works in every Claude conversation.' },
  { name: 'ChatGPT', quick: 'https://chatgpt.com/apps/vidiq/asdk_app_69dd11f3e50c8191b1ca48d03cf7e2ad', text: 'Install our official ChatGPT app in one click. Sign in once, and vidIQ works in every ChatGPT conversation.' },
  { name: 'Muse', quick: 'https://agent.meta.ai/connectors/connect/vidiq_mcp', text: 'Add our official Muse connector in one click. Sign in once, and vidIQ works in every Muse chat. Availability can depend on your account and region.' },
  { name: 'Grok', link: 'https://grok.com/connectors', config: SERVER, steps: [
    'Open Grok Connectors, click "New Connector", then choose "Custom"', 'Set Name to vidIQ and Server URL to the URL shown on the right', 'Click Add Connector, then complete the vidIQ sign-in'] },
  { name: 'Perplexity', config: SERVER, steps: [
    'Generate your API key on this page', 'In Perplexity, open Plugins, click "Add custom", then "Add MCP connector" and choose "Remote"',
    'Set Name to vidIQ and MCP server URL to the URL shown on the right',
    'Under Advanced, set Transport to "Streamable HTTP" and Authentication to "API Key", then paste your vidIQ API key',
    'Accept the connector security acknowledgment, click Add, then enable the vidIQ connector'] },
  { name: 'Claude Code', config: `claude mcp add --scope user --transport http vidiq ${SERVER}`, steps: [
    'Run the command shown on the right in your terminal', 'Start Claude Code, run /mcp, select vidiq, then complete the vidIQ sign-in'] },
  { name: 'Codex', config: `codex mcp add vidiq --url ${SERVER}`, steps: [
    'Run the command shown on the right in your terminal, then complete the vidIQ sign-in in your browser', 'Start Codex and run /mcp to confirm vidIQ is connected'] },
  { name: 'Gemini CLI', config: `gemini mcp add --scope user --transport http --header 'Authorization: Bearer YOUR_API_KEY' vidIQ ${SERVER}`, warning: inShell,
    env: 'Set VIDIQ_API_KEY in the environment that runs Gemini CLI and replace the placeholder with $VIDIQ_API_KEY. Restart the client after setting it. Keep the single quotes in the command.',
    steps: [keyCommand, 'Run the command shown on the right in your terminal', 'Run gemini mcp list to confirm vidIQ shows as Connected'] },
  { name: 'Cursor', config: JSON.stringify({ mcpServers: { vidIQ: { url: SERVER, headers: { Authorization: 'Bearer YOUR_API_KEY' } } } }, null, 2),
    warning: `${KEY_WARNING} This config saves your key in plaintext.`,
    env: 'Set VIDIQ_API_KEY in the environment that runs Cursor and replace the placeholder with ${env:VIDIQ_API_KEY}. Restart the client after setting it.',
    steps: ['Generate your API key on this page and replace YOUR_API_KEY in the config shown on the right', 'Open your global ~/.cursor/mcp.json file', 'Add the vidIQ server config shown on the right, then restart Cursor'] },
  { name: 'VS Code', config: JSON.stringify({
    inputs: [{ type: 'promptString', id: 'vidiq-api-key', description: 'vidIQ API key', password: true }],
    servers: { vidIQ: { type: 'http', url: SERVER, headers: { Authorization: 'Bearer ${input:vidiq-api-key}' } } },
  }, null, 2), steps: ['Generate your API key on this page', 'Run MCP: Open User Configuration from the Command Palette', 'Add the vidIQ server config shown on the right, then enter your key when VS Code prompts'] },
  { name: 'OpenClaw', config: `openclaw mcp set vidIQ '${JSON.stringify({ url: SERVER, transport: 'streamable-http', headers: { Authorization: 'Bearer YOUR_API_KEY' } })}'`, warning: inShell,
    env: 'Set VIDIQ_API_KEY in the environment that runs OpenClaw (including its Gateway) and replace the placeholder with ${VIDIQ_API_KEY}. Restart the client after setting it. Keep the single quotes in the command.',
    steps: [keyCommand, 'Run the command shown on the right in your terminal', 'Run openclaw mcp doctor vidIQ --probe to verify the connection'] },
];
