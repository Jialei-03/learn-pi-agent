// Run the stock Pi CLI, then reopen its JSONL with a second stock Pi RPC process.
// That second process only reads the saved state and messages.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import assert from 'node:assert/strict';
import { captureWorkspace, loadLines, piVersion, piCommit, provider, model, prompt, sandboxArgs } from '../shared/pi-capture.mjs';

const requests = [{ id: 'state-1', type: 'get_state' }, { id: 'messages-1', type: 'get_messages' }];
const here = dirname(fileURLToPath(import.meta.url));
const output = resolve(process.argv[2] ?? join(here, 'recorded/pi-session-rpc.json'));

async function readWithRpc(work, sessionPath) {
  const child = spawn(process.execPath, [work.cli, '--mode', 'rpc', '--session', sessionPath, ...sandboxArgs], {
    cwd: work.cwd, env: work.env, stdio: ['pipe', 'pipe', 'ignore'],
  });
  const closed = once(child, 'close');
  const lines = createInterface({ input: child.stdout });
  const timer = setTimeout(() => child.kill('SIGKILL'), 25_000);
  const replies = [];
  try {
    for (const req of requests) child.stdin.write(JSON.stringify(req) + '\n');
    for await (const line of lines) {
      const value = JSON.parse(line);
      if (!requests.some(r => r.id === value.id) || value.type !== 'response') continue;
      assert.equal(value.success, true);
      replies.push(value);
      if (replies.length === requests.length) child.stdin.end();
    }
    const [code] = await closed;
    assert.equal(code, 0, 'RPC process did not exit cleanly');
    assert.equal(replies.length, requests.length);
    return replies;
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null && child.signalCode === null) child.kill();
    lines.close();
  }
}

function selectMessage(m) {
  const out = { role: m.role };
  for (const k of ['model', 'timestamp', 'api', 'stopReason', 'rawStopReason', 'toolCallId', 'toolName', 'isError']) {
    if (Object.hasOwn(m, k)) out[k] = m[k];
  }
  if (m.role === 'system') return out;
  out.content = typeof m.content === 'string' ? m.content : m.content.map(b => {
    if (b.type === 'text') return { type: b.type, text: b.text };
    if (b.type === 'toolCall') return { type: b.type, id: b.id, name: b.name, arguments: b.arguments };
    return { type: b.type };
  });
  return out;
}

const work = captureWorkspace();
const sessionPath = join(work.root, 'session.jsonl');
const recordedAt = new Date().toISOString();
try {
  const run = work.print(['--mode', 'json', '--print', '--session', sessionPath, ...sandboxArgs, '--provider', provider, '--model', model, prompt]);
  const events = loadLines(run.stdout ?? '');
  const end = events.filter(e => e.type === 'message_end' && e.message?.role === 'assistant').at(-1);
  assert.ok(run.status === 0 && end?.message.stopReason === 'stop', 'Pi CLI did not complete this run');
  const session = loadLines(readFileSync(sessionPath, 'utf8'));
  const rpcAt = new Date().toISOString();
  const rpc = await readWithRpc(work, sessionPath);
  const originalState = rpc.find(r => r.command === 'get_state').data;
  const restored = rpc.find(r => r.command === 'get_messages').data.messages;
  const entries = session.map(e => {
    const fields = ['type', 'id', 'parentId', 'timestamp'];
    if (e.type === 'session') fields.push('version', 'cwd');
    if (e.type === 'model_change') fields.push('provider', 'modelId');
    if (e.type === 'thinking_level_change') fields.push('thinkingLevel');
    const selected = Object.fromEntries(fields.filter(k => Object.hasOwn(e, k)).map(k => [k, e[k]]));
    if (e.message) selected.message = selectMessage(e.message);
    return selected;
  });
  const messages = restored.map(selectMessage);
  const onDisk = entries.filter(e => e.message).map(e => e.message);
  assert.deepEqual(messages, onDisk, 'RPC messages differ from on-disk entries');
  assert.equal(originalState.messageCount, messages.length);
  assert.equal(originalState.sessionId, entries[0].id);
  assert.equal(originalState.isStreaming, false);
  assert.ok(messages.some(m => m.role === 'toolResult' && m.toolName === 'read' && !m.isError));
  const state = Object.fromEntries(['sessionId', 'sessionFile', 'isStreaming', 'isCompacting', 'messageCount', 'pendingMessageCount'].map(k => [k, originalState[k]]));
  work.save(output, {
    kind: 'pi-cli-session-rpc', recordedAt, rpcAt, piVersion, piCommit, model, provider, endpointType: work.endpointType, prompt,
    fixture: work.fixture, capture: 'Independent stock Pi run; raw JSONL entry order and parent links preserved; message text and IDs selected. No course extension or HTTP observer. RPC process only issued get_state and get_messages.',
    entries, rpcRequests: requests, rpcResponses: rpc.map(r => ({ id: r.id, type: r.type, command: r.command, success: r.success, data: r.command === 'get_state' ? state : { messages } })),
  });
  console.log('Captured ' + entries.length + ' JSONL records; reopened ' + messages.length + ' messages over RPC. Tool ID ' + messages.find(m => m.role === 'toolResult').toolCallId);
} finally {
  work.close();
}
