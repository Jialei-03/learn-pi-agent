// 第 1 章：把 mox 的一次真实运行（MiniMax，recorded/first-run.json）录成可交互的回放（网站构建时调用，输出 JSON）。
//   node labs/ch01/trace-real.ts
import { readFileSync } from 'node:fs';
import type { Msg } from '../../mox/src/model.ts';
const record = JSON.parse(readFileSync(new URL('./recorded/first-run.json', import.meta.url), 'utf8'));
const PROMPT: string = record.prompt;
const history: Msg[] = record.messages;
const system: string = record.system;
const sentCounts: number[] = record.requests.map((r: any) => r.messages);
const title = 'MiniMax API 录制回放';
const subtitle = `${record.model} · ${record.captured_at} 录制 · mox 的 runLoop 与 codingTools`;

const names = new Map<string, string>();
const display = (m: Msg) => {
  if (m.role === 'assistant') {
    for (const c of m.tool_calls ?? []) names.set(c.id, c.function.name);
    return { role: 'assistant', text: m.content ?? '', calls: (m.tool_calls ?? []).map(c => ({ id: c.id, name: c.function.name, args: JSON.parse(c.function.arguments) })) };
  }
  if (m.role === 'tool') return { role: 'tool', name: names.get(m.tool_call_id), callId: m.tool_call_id, text: m.content };
  return { role: m.role, text: m.content };
};
const shown = [{ role: 'system', text: system }, ...history.map(display)];
const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);

const steps: any[] = [];
sentCounts.forEach((count, i) => {
  const sentLength = count;                                    // 计入最前面的 system
  const before = i === 0 ? 0 : sentCounts[i - 1];
  const sent: Msg[] = [{ role: 'system', content: system }, ...history.slice(0, count - 1)];
  steps.push({
    kind: 'request', label: `第 ${i + 1} 次请求`, messages: shown.slice(0, sentLength), fresh: range(before, sentLength),
    explain: i === 0
      ? '用户提问后，<code>runLoop</code> 把 <b>system + user</b> 两条消息和工具说明一起发给模型。模型此时还没看到任何文件。'
      : `这次请求附上了<b>截至本轮的完整历史</b>（${count} 条，含最前面的 system），工具结果夹在原来的对话里一并发送。`,
    wire: { model: record.model, messages: sent }, wireTitle: '查看根据脱敏录制整理的请求字段',
  });
  const reply = shown[sentLength];
  const calls = (reply as any).calls ?? [];
  steps.push({
    kind: 'response', label: calls.length ? `模型请求 ${calls.map((c: any) => c.name).join('、')}` : '模型给出回答', messages: shown.slice(0, sentLength + 1), fresh: [sentLength],
    explain: calls.length
      ? `模型没有“读文件”的能力，它只是返回了结构化的请求：${calls.map((c: any) => `<b>${c.name}(${JSON.stringify(c.args)})</b>`).join('、')}。要不要执行、怎么执行，由 mox 的程序决定。`
      : '这次回复里没有工具调用——循环据此判断任务结束，把文字交给用户。',
  });
  const next = i + 1 < sentCounts.length ? sentCounts[i + 1] : shown.length;
  for (const j of range(sentLength + 1, next)) {
    steps.push({
      kind: 'tool', label: `执行 ${shown[j].name}`, messages: shown.slice(0, j + 1), fresh: [j],
      explain: `程序调用了本地的 <b>${shown[j].name}</b> 工具，把返回的文本包装成一条 <b>tool</b> 消息追加到历史末尾，用 <code>tool_call_id</code> 对应到刚才的请求。${calls.length > 1 ? '同一条回复里的多个调用<b>按顺序</b>一个个执行。' : ''}`,
    });
  }
});
steps.push({ kind: 'end', label: '运行结束', messages: shown, fresh: [], explain: `一共 <b>${sentCounts.length} 次</b>模型请求、<b>${shown.filter(m => m.role === 'tool').length} 次</b>工具执行。用户只问了一句话（“${PROMPT}”），背后是一个“请求 → 执行 → 再请求”的循环。` });

console.log(JSON.stringify({ title, subtitle, steps }));
