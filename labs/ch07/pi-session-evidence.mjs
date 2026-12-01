// Verify and display a projection from two Pi processes and a real session file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const [mode = 'summary', input] = process.argv.slice(2);
const record = JSON.parse(readFileSync(input ?? new URL('./recorded/pi-session-rpc.json', import.meta.url), 'utf8'));
const { entries, rpcRequests, rpcResponses } = record;
const [header, ...branch] = entries;
const state = rpcResponses.find(r => r.command === 'get_state').data;
const messages = rpcResponses.find(r => r.command === 'get_messages').data.messages;
const onDisk = branch.filter(e => e.type === 'message').map(e => e.message);
const starts = onDisk.flatMap(m => Array.isArray(m.content) ? m.content.filter(p => p.type === 'toolCall') : []);
const outputs = onDisk.filter(m => m.role === 'toolResult');
assert.equal(record.kind, 'pi-cli-session-rpc');
assert.equal(header.type, 'session');
assert.equal(header.id, state.sessionId);
assert.equal(state.isStreaming, false);
assert.equal(state.pendingMessageCount, 0);
assert.equal(state.messageCount, onDisk.length);
assert.equal(onDisk.at(-1).stopReason, 'stop');
assert.deepEqual(messages, onDisk);
for (const [i, e] of branch.entries()) assert.equal(e.parentId, i ? branch[i - 1].id : null);
for (const r of rpcRequests) assert.ok(rpcResponses.some(e => e.id === r.id && e.command === r.type && e.success));
for (const m of outputs) assert.ok(!m.isError && starts.some(c => c.id === m.toolCallId && c.name === m.toolName));

const fmt = iso => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Singapore', dateStyle: 'short', timeStyle: 'medium' }).format(new Date(iso));
if (mode === 'check') {
  console.log(`已核对 JSONL 的 ${entries.length} 行和 parentId、${onDisk.length} 条复原消息、磁盘与 RPC 两处的会话 ID 和工具调用 ID。`);
} else if (mode === 'rpc') {
  console.log('第二个独立 Pi 进程发起查询的时间（UTC+8）：' + fmt(record.rpcAt));
  for (const r of rpcRequests) console.log('客户端写入 ' + JSON.stringify(r));
  console.log('Pi 的 get_state 回执（公开字段）\n' + JSON.stringify(rpcResponses.find(r => r.command === 'get_state'), null, 2));
  const result = rpcResponses.find(r => r.command === 'get_messages');
  console.log('Pi 的 get_messages 回执：' + result.data.messages.map(m => m.role).join(' → '));
  for (const m of result.data.messages.filter(m => m.role === 'toolResult')) console.log('恢复出来的 toolResult\n' + JSON.stringify(m, null, 2));
} else if (mode === 'summary') {
  console.log(`Pi CLI ${record.piVersion} · ${record.model}。第一次运行 ${fmt(record.recordedAt)} UTC+8；另一进程打开原文件 ${fmt(record.rpcAt)} UTC+8。`);
  console.log('\n| JSONL 行 | type | id | parentId | 消息角色 |');
  console.log('| --- | --- | --- | --- | --- |');
  for (const [i, e] of entries.entries()) {
    const parent = Object.hasOwn(e, 'parentId') ? (e.parentId ?? 'null') : '无此字段';
    console.log(`| ${i+1} | ${e.type} | ${e.id} | ${parent} | ${e.message?.role ?? '—'} |`);
  }
  for (const m of outputs) console.log(`\nread 的 toolCallId：${m.toolCallId}。磁盘消息和 RPC 恢复消息使用同一值。`);
  console.log(`RPC get_state：messageCount=${state.messageCount}，isStreaming=${state.isStreaming}，pendingMessageCount=${state.pendingMessageCount}。`);
} else throw Error('Use summary, rpc or check.');
