import { plainCodeRows, renderLineGuide } from './line-guide.js';

function requestField(path, value, request) {
  const [field, index, key, item, member, subkey] = path;
  if (field === 'model') return 'Pi 将这个模型标识交给已配置的接口。同一标识也保存在这一轮的助手消息里。';
  if (field === 'stream') return '请求使用 SSE。Pi 会陆续收到文本和工具参数的分片，等这一轮结束后才知道完整工具调用。';
  if (field === 'stream_options' && index === 'include_usage') return 'Pi 要求流式响应也包含 token 用量。收到的统计会记入助手消息的 usage。';
  if (field === 'max_completion_tokens') return '这是本次请求设置的生成上限。实际消耗的输出 token 数由响应报告。';

  if (field === 'tools') {
    if (index === undefined) return '下面是 Pi 这次发给模型的工具说明。模型可以据此生成调用请求，执行代码仍留在本地。';
    const definition = request.tools[index]?.function;
    if (definition?.name !== 'read' || key !== 'function') return '';
    if (item === 'description') return '这段说明告诉模型 read 能处理哪些文件、输出如何截断，以及读不完时怎样继续。';
    if (item === 'parameters' && member === 'required' && path.length === 5) return '模型调用 read 必须指定 path；offset 和 limit 可省略。';
    if (item === 'parameters' && member === 'properties' && path.length === 5) return 'path 可以是相对或绝对路径。offset 从第 1 行开始计数，limit 约束本次最多返回的行数。';
    return '';
  }

  if (field !== 'messages') return '';
  if (index === undefined) {
    const roles = value.map(message => message.role).join(' → ');
    return `这一轮按 ${roles} 的顺序发送 ${value.length} 条消息。`;
  }
  const message = request.messages[index];
  if (key === 'content') {
    if (message.role === 'system') return '这段系统提示由 Pi 在发请求前组装，其中能查到工具说明、工作约定和工作目录。';
    if (message.role === 'user' && member === 'text') return '这次确切的文件和行范围来自用户。下一轮把提问连同工具结果一并发回。';
    if (message.role === 'assistant' && item === undefined) return '上一轮助手在请求工具前说的话保留在历史里，选择的工具和实参另存在 tool_calls。';
    if (message.role === 'tool') return 'read 返回的 README 正文和续读提示都在这段文本里，模型下一轮可以直接据此回答。';
  }
  if (key === 'tool_call_id') {
    const call = request.messages.flatMap(m => m.tool_calls ?? []).find(c => c.id === value);
    if (call) return `这里回传上一条助手消息中 ${call.function.name} 的调用 ID，接口因此能把工具结果与对应的请求配对。`;
  }
  if (key === 'tool_calls' && member === 'id') return '同一个 ID 可在上一轮 SSE 的工具增量中找到。Pi 保留它，再与随后那条工具结果配对。';
  if (key === 'tool_calls' && member === 'function' && subkey === 'arguments') {
    return '在 HTTP 协议里，arguments 的值是一段 JSON 字符串。解析后才得到交给 read 的路径、起始行和读取行数。';
  }
  return '';
}

function nativeField(path, value, message) {
  const [field, index, key] = path;
  if (field === 'type' && value === 'agent_settled') return '会话已经完成收尾：客户端可以停止显示忙碌状态。aborted 记录这次运行是否被中止。';
  if (field === 'toolCallId') return '这条本地工具结果沿用助手 toolCall 的 id。适配器向模型发回结果时，相同的值会写进 tool_call_id。';
  if (field === 'isError') return value ? '工具将本次执行标记为失败，模型会收到失败结果。' : '本地 read 成功完成。判断执行结果看这个布尔值；调用 ID 负责配对。';
  if (field === 'content') {
    if (key === 'text') {
      if (message.role === 'toolResult') return '前几行是文件原文，末尾的 offset 提示由 read 加入，告诉模型从哪里续读。';
      if (message.stopReason === 'toolUse') return '助手先给出可见文字，再用同一条消息的 toolCall 请求实际读取。';
      return '这是助手在拿到工具结果之后给用户的可见回答。JSON 中的换行会在界面渲染成多行。';
    }
    if (key === 'thinking' && value === '[redacted]') return '公开录制保留了思考块的类型，将该块的正文替换为 [redacted]。';
    if (key === 'id' && message.content[index]?.type === 'toolCall') return '接口响应里分片到达的工具调用，现在已经成为带完整 ID 的 Pi 内容块。';
    if (key === 'arguments' && path.length === 3) return '在 Pi 的 toolCall 中，arguments 已从协议字符串解码为对象；read 能直接取出 path、offset 和 limit。';
  }
  if (field === 'api') return 'openai-completions 是 Pi 使用的协议适配器。provider 是本地配置的提供商名称，model 是选用的模型标识。';
  if (field === 'responseId') return '接口为整条模型回复分配的标识。一次回复里可以有工具调用，每个调用另有自己的 id。';
  if (field === 'rawStopReason') {
    if (value === 'tool_calls') return '接口以 tool_calls 结束生成，Pi 将它归一化为 toolUse，交回循环处理这条消息里的工具请求。';
    if (value === 'stop') return '接口报告正常完成生成，Pi 在这次助手消息中同样保存 stop。';
  }
  if (field === 'usage') {
    if (index === 'input') return 'Pi 在 input 中只计普通输入，命中缓存的输入另列为 cacheRead，因此核对接口的 prompt_tokens 时需把两者相加。';
    if (index === 'reasoning' && value > 0) return '接口单列了这部分推理 token，它们已经计入 output；计算总数时无需再加一次。';
    if (index === 'cost' && key === undefined) return '本次配置没有提供模型单价，以下成本项为零；totalFromProvider 为 false，表示总额没有取自服务商账单。';
  }
  return '';
}

export function wireBoxHtml(wire, escapeHtml) {
  const rows = JSON.stringify(wire, null, 2).split('\n');
  const describe = Array.isArray(wire.messages) ? requestField : nativeField;
  const notes = [];
  function visit(value, path) {
    notes.push(describe(path, value, wire) || '');
    if (!value || typeof value !== 'object') return;
    const children = Array.isArray(value) ? [...value.entries()] : Object.entries(value);
    if (!children.length) return; // Empty containers occupy a single JSON line.
    for (const [key, child] of children) visit(child, [...path, key]);
    notes.push('');
  }
  visit(wire, []);
  const body = plainCodeRows(rows, notes, 1, escapeHtml);
  const guide = renderLineGuide(notes, 1, escapeHtml);
  return `<figure class="src annotated-box"><figcaption><span class="src-lang">JSON</span><button class="note-toggle" type="button" aria-pressed="true">字段说明</button><button class="copy" type="button" aria-label="复制原始 JSON">复制</button></figcaption><pre class="shiki annotated-lines"><code>${body}</code></pre>${guide}</figure>`;
}
