// Run the official Pi CLI with a single read-only tool and a passive HTTP observer.
// MINIMAX_API_KEY=... node labs/ch01/pi-record.mjs [output.json]
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { captureWorkspace, loadLines, piVersion, piCommit, provider, model, prompt, sandboxArgs } from '../shared/pi-capture.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const output = resolve(process.argv[2] ?? join(here, 'recorded/pi-minimax-read.json'));
const work = captureWorkspace();
const wireFile = join(work.root, 'capture.jsonl');
const recordedAt = new Date().toISOString();
try {
  const args = ['--mode', 'json', '--print', '--no-session', ...sandboxArgs, '-e', join(here, 'pi-http-observer.mjs'),
    '--provider', provider, '--model', model, prompt];
  const run = work.print(args, { PI_CAPTURE_HTTP: wireFile, PI_CAPTURE_ORIGIN: work.apiOrigin });
  const lines = loadLines(run.stdout ?? '');
  const rawWire = existsSync(wireFile) ? loadLines(readFileSync(wireFile, 'utf8')) : [];
  const statuses = rawWire.filter(x => x.phase === 'response').map(x => x.status);
  const last = lines.filter(e => e.type === 'message_end' && e.message?.role === 'assistant').at(-1)?.message;
  if (run.status !== 0 || last?.stopReason !== 'stop') {
    throw Error('Pi run did not finish. HTTP statuses: ' + JSON.stringify(statuses) + ', native stopReason: ' + (last?.stopReason ?? 'absent') + ', exit: ' + run.status);
  }
  const requests = rawWire.filter(x => x.phase === 'request').map(({ n, body }) => {
    const r = rawWire.find(x => x.phase === 'response' && x.n === n);
    assert.ok(r?.status === 200 && r.chunks.length > 0, 'Missing successful HTTP stream ' + n);
    assert.ok(r.chunks.some(x => x.model === model), 'Response does not report the requested model');
    return { n, body, response: { status: r.status, contentType: r.mime, chunks: r.chunks, doneMarker: r.doneMarker } };
  });
  assert.ok(requests.length >= 2, 'Need two observed model requests; captured ' + requests.length + ', Pi assistant messages ' + lines.filter(e => e.type === 'message_end' && e.message?.role === 'assistant').length);
  const included = ['agent_start', 'turn_start', 'message_end', 'tool_execution_start', 'tool_execution_end', 'turn_end', 'agent_end', 'agent_settled'];
  // Full user/assistant/tool messages live at message_end. Avoid copying those same
  // messages a second time from turn_end and agent_end.
  const events = lines.filter(e => included.includes(e.type)).map(e =>
    ['turn_end', 'agent_end'].includes(e.type) ? { type: e.type } : e);
  const nativeCalls = events.filter(e => e.type === 'tool_execution_start');
  const tool = nativeCalls.find(e => e.toolName === 'read');
  assert.ok(tool && tool.args.path === work.fixture.file && tool.args.offset === 13 && tool.args.limit === 3, 'Missing the requested read call');
  assert.ok(events.some(e => e.type === 'tool_execution_end' && e.toolCallId === tool.toolCallId && e.isError === false));
  assert.ok(requests.some(r => r.response.chunks.some(x => x.choices.some(c => c.delta?.tool_calls?.some(t => t.id === tool.toolCallId)))));
  assert.ok(requests.some(r => r.body.messages.some(m => m.role === 'tool' && m.tool_call_id === tool.toolCallId)));
  work.save(output, {
    kind: 'pi-cli-http-and-events', recordedAt, piVersion, piCommit, provider, model,
    api: 'openai-completions', endpointType: work.endpointType, prompt, fixture: work.fixture,
    capture: { request: 'Actual HTTP JSON body. Local paths replaced. No request headers.',
      response: 'Allowlisted fields decoded from SSE data records. Reasoning content withheld. Not raw bytes.',
      pi: 'Selected Pi CLI JSON events. Repeated payloads at turn_end and agent_end omitted.' },
    requests, events,
  });
  console.log('Captured ' + requests.length + ' HTTP requests and ' + nativeCalls.length + ' native tool executions; read ID ' + tool.toolCallId + '.');
} finally {
  work.close();
}
