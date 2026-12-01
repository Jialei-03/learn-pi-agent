// Default mode verifies the saved session excerpt without a key or network access.
// --record [output.json] uses the official RPC client and CLI; the model may charge for these requests.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RpcClient } from '@earendil-works/pi-coding-agent';
import { captureWorkspace, loadLines, model, piCommit, piVersion, prompt, provider, sandboxArgs } from '../shared/pi-capture.mjs';

const saved = fileURLToPath(new URL('./recorded/pi-manual-compact.json', import.meta.url));
const second = '请把上一轮看到的英文定位原句摘出，不再调用工具。';
const followup = '根据目前的会话上下文，Pi 的 README 把它描述成什么？用中文回答一句，不再调用工具。';
const instructions = '用简洁中文保留已经读到的 README 信息，给下次回答使用。';
const keepRecentTokens = 80;

function textOf(message) {
  if (Array.isArray(message?.content)) return message.content.filter(b => b.type === 'text').map(b => b.text).join('');
  return typeof message?.content === 'string' ? message.content : '';
}

function verify(record) {
  const c = record.entry;
  assert.equal(c.type, 'compaction');
  assert.equal(c.fromHook, false);
  assert.equal(record.rpcResult.firstKeptEntryId, c.firstKeptEntryId);
  assert.equal(record.rpcResult.tokensBefore, c.tokensBefore);
  const entries = record.sessionEntries;
  assert.equal(entries.at(-1).id, c.parentId);
  const cut = entries.findIndex(e => e.id === c.firstKeptEntryId);
  assert.ok(cut >= 0, 'The cut must link to an actual session entry');
  const keptRoles = entries.slice(cut).filter(e => e.type === 'message' && e.role !== 'system').map(e => e.role);
  assert.deepEqual(record.contextAfter, ['system', 'compactionSummary', ...keptRoles]);
  const wireRoles = keptRoles.map(role => role === 'toolResult' ? 'tool' : role);
  assert.deepEqual(record.followupHttpMessages.map(m => m.role), ['system', 'user', ...wireRoles, 'user']);
  assert.equal(record.rpcResult.summary, c.summary);
  assert.deepEqual(record.compactionEvents.map(e => [e.type, e.reason]), [['compaction_start', 'manual'], ['compaction_end', 'manual']]);
  assert.ok(record.contextAfter.includes('compactionSummary'));
  assert.ok(record.followupHttpMessages.some(m => m.role === 'user' && textOf(m).includes(c.summary)));
  assert.equal(textOf(record.followupHttpMessages.at(-1)), followup);
  assert.equal(record.turns.at(-1).stopReason, 'stop');
}

async function recordRun(output) {
  const work = captureWorkspace();
  const wire = join(work.root, 'wire.jsonl');
  const recordedAt = new Date().toISOString();
  const compaction = { enabled: false, keepRecentTokens };
  const cli = new RpcClient({ cliPath: work.cli, cwd: work.cwd, provider, model,
    env: { ...work.env, PI_CAPTURE_HTTP: wire, PI_CAPTURE_ORIGIN: work.apiOrigin },
    args: [...sandboxArgs, '-e', fileURLToPath(new URL('../ch01/pi-http-observer.mjs', import.meta.url)), '--session-dir', join(work.root, 'sessions')],
  });
  try {
    writeFileSync(join(work.env.PI_CODING_AGENT_DIR, 'settings.json'), JSON.stringify({ compaction }));
    await cli.start();
    const compactionEvents = [];
    cli.onEvent(e => {
      if (e.type === 'compaction_start' || e.type === 'compaction_end') compactionEvents.push({ type: e.type, reason: e.reason, aborted: e.aborted });
    });
    const turns = [];
    async function ask(text) {
      const events = await cli.promptAndWait(text, undefined, 120000);
      const reply = events.filter(e => e.type === 'message_end' && e.message.role === 'assistant').at(-1)?.message;
      assert.equal(reply?.stopReason, 'stop', 'Official CLI turn did not end normally');
      const tools = events.filter(e => e.type === 'tool_execution_end').map(e => ({ name: e.toolName, toolCallId: e.toolCallId, isError: e.isError }));
      turns.push({ prompt: text, tools, answer: reply.content.filter(b => b.type === 'text').map(b => b.text).join(''), stopReason: reply.stopReason });
    }
    await ask(prompt);
    assert.ok(turns[0].tools.some(t => t.name === 'read' && t.isError === false));
    await ask(second);
    const state = await cli.getState();
    const session = () => loadLines(readFileSync(state.sessionFile, 'utf8'));
    const sessionEntries = session().filter(e => e.type !== 'session').map(({ id, parentId, type, message }) => ({ id, parentId, type, role: message?.role }));
    const contextBefore = (await cli.getMessages()).map(m => m.role);
    const result = await cli.compact(instructions);
    const entry = session().find(e => e.type === 'compaction');
    assert.ok(entry, 'The official CLI must write a compaction entry to the session');
    const contextAfter = (await cli.getMessages()).map(m => m.role);
    await ask(followup);
    const outgoing = loadLines(readFileSync(wire, 'utf8')).filter(r => r.phase === 'request');
    const followupRequest = outgoing.find(r => textOf(r.body.messages.at(-1)) === followup);
    assert.ok(followupRequest, 'A post-compaction HTTP request containing the follow-up must be present');
    // Keep the complete wrapped summary + follow-up; other rows only expose their role.
    const followupHttpMessages = followupRequest.body.messages.map(m => m.role === 'user' && (textOf(m).includes(entry.summary) || textOf(m) === followup) ? { role: m.role, content: m.content } : { role: m.role });
    const { summary, firstKeptEntryId, tokensBefore, estimatedTokensAfter } = result;
    const data = { recordedAt, piVersion, piCommit, provider, model, endpointType: work.endpointType,
      settings: { compaction }, fixture: work.fixture, customInstructions: instructions, turns, sessionEntries, contextBefore,
      compactionEvents, rpcResult: { summary, firstKeptEntryId, tokensBefore, estimatedTokensAfter },
      entry: { type: entry.type, id: entry.id, parentId: entry.parentId, firstKeptEntryId: entry.firstKeptEntryId, tokensBefore: entry.tokensBefore, summary: entry.summary, fromHook: entry.fromHook, details: entry.details },
      contextAfter, followupHttpMessages };
    verify(data);
    work.save(output, data);
  } finally {
    try { await cli.stop(); } finally { work.close(); }
  }
}

if (process.argv[2] === '--record') await recordRun(resolve(process.argv[3] ?? saved));
else if (process.argv.length !== 2) throw new Error('Usage: node labs/ch08/pi-manual-compact.mjs [--record [output.json]]');
else verify(JSON.parse(readFileSync(saved, 'utf8')));
console.log('已核对手动压缩事件、RPC 结果、会话条目、保留切点与续接请求中的摘要。');
