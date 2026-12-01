// Read a saved Pi CLI recording offline. No model client is imported here.
// node labs/ch01/pi-evidence.mjs [summary|wire|trace|check] [path-to-recording]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mode = process.argv[2] ?? 'summary';
const input = process.argv[3] ?? new URL('./recorded/pi-minimax-read.json', import.meta.url);
const record = JSON.parse(readFileSync(input, 'utf8'));
const { requests, events } = record;
const messages = events.filter(e => e.type === 'message_end').map(e => e.message);
const replies = messages.filter(m => m.role === 'assistant');
const toolResults = messages.filter(m => m.role === 'toolResult');
const starts = events.filter(e => e.type === 'tool_execution_start');
const ends = events.filter(e => e.type === 'tool_execution_end');
const textOf = m => typeof m.content === 'string' ? m.content : m.content.filter(b => b.type === 'text').map(b => b.text).join('\n');
const cells = text => String(text).replaceAll('|', '\\|').replaceAll('\n', ' ');
const choices = r => r.response.chunks.flatMap(chunk => chunk.choices);
const wireCalls = r => choices(r).flatMap(c => c.delta?.tool_calls ?? []);
const finish = r => choices(r).findLast(c => c.finish_reason)?.finish_reason;
const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Singapore', dateStyle: 'short', timeStyle: 'medium' }).format(new Date(record.recordedAt));

// A tool ID is useful only if the same value can be located independently in the
// underlying HTTP stream, Pi, the execution result, and the next actual HTTP body.
assert.equal(record.kind, 'pi-cli-http-and-events');
assert.ok(requests.length >= 2);
assert.equal(replies.length, requests.length);
assert.ok(starts.length > 0);
for (let i = 0; i < requests.length; i++) {
  const r = requests[i];
  assert.equal(r.response.status, 200);
  assert.equal(r.body.model, record.model);
  assert.ok(r.response.chunks.some(c => c.model === record.model));
  const byIndex = new Map();
  for (const part of wireCalls(r)) {
    const slot = byIndex.get(part.index) ?? { id: '', name: '', arguments: '' };
    if (part.id) slot.id = part.id;
    if (part.function?.name) slot.name += part.function.name;
    slot.arguments += part.function?.arguments ?? '';
    byIndex.set(part.index, slot);
  }
  const native = replies[i].content.filter(b => b.type === 'toolCall');
  assert.equal(byIndex.size, native.length);
  for (const { id, name, arguments: raw } of byIndex.values()) {
    const args = JSON.parse(raw);
    assert.deepEqual(native.find(c => c.id === id)?.arguments, args);
    const start = starts.find(e => e.toolCallId === id);
    assert.equal(start?.toolName, name);
    assert.deepEqual(start.args, args);
    const end = ends.find(e => e.toolCallId === id);
    assert.equal(end?.isError, false);
    const result = toolResults.find(m => m.toolCallId === id);
    assert.deepEqual(result?.content, end.result.content);
    const sent = requests[i + 1]?.body.messages.find(m => m.role === 'tool' && m.tool_call_id === id);
    const sentText = typeof sent?.content === 'string' ? sent.content : sent?.content?.map(b => b.text).join('\n');
    assert.equal(sentText, textOf(result));
  }
}
assert.equal(finish(requests.at(-1)), 'stop');
assert.equal(replies.at(-1).stopReason, 'stop');
assert.equal(events.at(-1).type, 'agent_settled');
assert.equal(events.at(-1).aborted, false);

function summary() {
  console.log(`Pi CLI ${record.piVersion} · ${record.model} · ${date} UTC+8。以下为保存的那次运行。`);
  console.log('\n| 请求 | 发出的 HTTP 消息角色 | API 结束原因 | Pi 内部结束原因 | 随后执行 |');
  console.log('| --- | --- | --- | --- | --- |');
  for (const [i, r] of requests.entries()) {
    const calls = replies[i].content.filter(b => b.type === 'toolCall');
    console.log(`| ${r.n} | ${r.body.messages.map(m => m.role).join(' → ')} | ${finish(r)} | ${replies[i].stopReason} | ${calls.map(c => c.name + ' ' + JSON.stringify(c.arguments)).join('、') || '无'} |`);
  }
  console.log('\n' + toolResults.map(m => m.toolName + ' · toolCallId=' + m.toolCallId + ' · isError=' + m.isError + '\n' + textOf(m)).join('\n'));
  console.log('\n最终助手正文\n' + textOf(replies.at(-1)));
}

function wire() {
  console.log('实际 HTTP 请求体与 SSE 响应的字段摘录。块序号按每轮收到的 JSON 数据从 1 计，[DONE] 单列。');
  console.log('\n| 请求 | 消息条数 | HTTP | SSE JSON 块 | finish_reason | [DONE] |');
  console.log('| --- | --- | --- | --- | --- | --- |');
  for (const r of requests) console.log(`| ${r.n} | ${r.body.messages.length} | ${r.response.status} | ${r.response.chunks.length} | ${finish(r)} | ${r.response.doneMarker ? '有' : '无'} |`);
  console.log('\n| 请求 / 块 | 调用下标 | 本片 id | 本片 name | 本片 arguments（JSON 字符串表示） |');
  console.log('| --- | --- | --- | --- | --- |');
  for (const r of requests) {
    for (const [i, chunk] of r.response.chunks.entries()) {
      for (const c of chunk.choices) {
        for (const t of c.delta?.tool_calls ?? []) {
          const arg = t.function?.arguments;
          console.log(`| ${r.n} / ${i + 1} | ${t.index} | ${t.id ?? '缺省'} | ${t.function?.name ?? '缺省'} | ${arg === undefined ? '缺省' : '`' + cells(JSON.stringify(arg)) + '`'} |`);
        }
      }
    }
  }
  for (const r of requests) {
    for (const m of r.body.messages.filter(m => m.role === 'tool')) {
      console.log(`\n第 ${r.n} 次 HTTP 请求实际发出的工具结果\n${JSON.stringify(m, null, 2)}`);
    }
  }
}

function wireMessage(m) {
  const obj = { role: m.role, text: typeof m.content === 'string' ? m.content : m.content?.map(b => b.text ?? '').join('') ?? '' };
  if (m.tool_call_id) obj.callId = m.tool_call_id;
  if (m.tool_calls) obj.calls = m.tool_calls.map(c => ({ id: c.id, name: c.function.name, args: JSON.parse(c.function.arguments) }));
  return obj;
}

function trace() {
  const steps = [];
  let cards = [];
  let prior = 0;
  for (const [i, r] of requests.entries()) {
    cards = r.body.messages.map(wireMessage);
    steps.push({ kind: 'request', label: '第 ' + r.n + ' 次 HTTP 请求', messages: [...cards],
      fresh: cards.map((_, j) => j).slice(prior), explain: i === 0 ? 'Pi 将系统提示、用户问题和可用工具的定义发到模型接口。' : 'Pi 把前一轮工具调用与工具结果一同发回模型接口。展开可以核对出站消息和关联 ID。',
      wire: r.body, wireTitle: '查看实际 HTTP 请求体（已脱敏）' });
    prior = cards.length;
    const reply = replies[i];
    const calls = reply.content.filter(b => b.type === 'toolCall');
    cards.push({ role: 'assistant', text: textOf(reply), calls: calls.map(c => ({ id: c.id, name: c.name, args: c.arguments })) });
    steps.push({ kind: 'response', label: calls.length ? 'Pi 收到工具请求' : 'Pi 收到最终回答', messages: [...cards], fresh: [cards.length - 1],
      explain: calls.length ? '响应流中的参数片段已经被 Pi 拼成一个对象。此处是本地工具开始执行之前的助手消息。' : '本轮模型流已结束，Pi 的助手消息保留了回复正文和停止原因。',
      wire: reply, wireTitle: '查看 Pi 的 message_end.message（已脱敏）' });
    for (const c of calls) {
      const m = toolResults.find(m => m.toolCallId === c.id);
      cards.push({ role: m.role, name: m.toolName, text: textOf(m), callId: m.toolCallId, error: m.isError });
      steps.push({ kind: 'tool', label: '本地执行 ' + m.toolName, messages: [...cards], fresh: [cards.length - 1],
        explain: 'Pi 的工具返回文件原文。消息使用 toolCallId 标明对应的模型调用，isError 表示这次执行是否出错。',
        wire: m, wireTitle: '查看 Pi 的 toolResult 消息' });
    }
  }
  steps.push({ kind: 'end', label: '会话空闲', messages: cards, fresh: [], explain: `Pi 在 ${requests.length} 次模型请求、${starts.length} 次本地工具执行后发出 agent_settled。`,
    wire: events.at(-1), wireTitle: '查看最后一个 Pi 事件' });
  console.log(JSON.stringify({ title: 'Pi 的一次真实 read 调用', subtitle: `Pi CLI ${record.piVersion} · ${record.model} · ${date} UTC+8`, steps }));
}

if (mode === 'summary') summary();
else if (mode === 'wire') wire();
else if (mode === 'trace') trace();
else if (mode === 'check') console.log(`已核对 ${requests.length} 次 HTTP 请求、${starts.length} 次工具执行、调用 ID、参数、工具结果及最终会话事件。`);
else throw Error('Use summary, wire, trace or check.');
