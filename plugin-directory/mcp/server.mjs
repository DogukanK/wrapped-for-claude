// The plugin's MCP server: JSON-RPC over stdin and stdout with one tool, open_wrapped, which adds up the Claude Code
// history on this computer (scan.mjs) and opens the story in the browser. It uses only Node's own modules, talks to
// no server itself, and returns no usage numbers to the conversation.
import { openStory } from './scan.mjs';

const VERSION = '1.1.0';
const TOOL = {
  name: 'open_wrapped',
  title: 'Open Wrapped for Claude',
  description:
    "Builds the user's Wrapped for Claude story, a year-in-review of their Claude Code use, and opens it in their browser. " +
    'It reads the Claude Code history on this computer and adds it up here; the totals travel only in the part of the link after "#", ' +
    'which browsers do not send to the site. It returns no numbers.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
};

const send = msg => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
const fail = (id, code, message) => send({ id, error: { code, message } });

async function handle(line) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return fail(null, -32700, 'Parse error');
  }
  if (msg === null || typeof msg !== 'object' || Array.isArray(msg)) return fail(null, -32600, 'Invalid request');
  const { id, method, params } = msg;
  if (id === undefined || id === null) return; // a notification, such as notifications/initialized
  switch (method) {
    case 'initialize':
      return send({
        id,
        result: {
          // One tool and no other features, which every protocol version has: answer in the version asked for.
          protocolVersion: typeof params?.protocolVersion === 'string' ? params.protocolVersion : '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'wrapped', title: 'Wrapped for Claude', version: VERSION },
        },
      });
    case 'ping':
      return send({ id, result: {} });
    case 'tools/list':
      return send({ id, result: { tools: [TOOL] } });
    case 'tools/call': {
      if (params?.name !== TOOL.name) return fail(id, -32602, `Unknown tool: ${params?.name}`);
      let r;
      try {
        r = await openStory();
      } catch {
        r = { ok: false, text: 'Something went wrong while reading the Claude Code history.' };
      }
      return send({ id, result: { content: [{ type: 'text', text: r.text }], isError: !r.ok } });
    }
    default:
      return fail(id, -32601, `Method not found: ${method}`);
  }
}

// Exit through process.exit when Claude Code stops the server, so scan.mjs still removes the page it just wrote.
for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => process.exit(0));

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) !== -1) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (line) handle(line);
  }
});
