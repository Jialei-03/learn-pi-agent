// 第 1 章回放展示从真实会话整理出的 Chat Completions 请求字段。
// 调用编号来自响应，下一次请求的历史里同时包含原调用与本地工具结果。
const roles = {
  system: '系统指令',
  user: '用户提问',
  assistant: '已有的助手回复',
  tool: '本地工具结果',
};

function describeArguments(call) {
  const name = call.function.name;
  const args = JSON.parse(call.function.arguments);
  switch (name) {
    case 'ls':
      return args.path === '.'
        ? 'path 为点号，要求列出当前工作目录的条目'
        : `path 指定要列出条目的目录 ${args.path}`;
    case 'find': return args.pattern === '*.md'
      ? 'pattern 为 *.md，要求查找名称以 .md 结尾的文件'
      : `pattern 是本次查找采用的文件名匹配规则 ${args.pattern}`;
    case 'read': return `path 指定要读取其内容的文件 ${args.path}`;
    case 'bash': return 'command 指定交给 shell 的命令，本次会列出目录并检查 package.json';
    default: return `解析后得到传给 ${name} 的参数对象`;
  }
}

function noteFor(path, value, wire, callsById, closing) {
  if (!path.length) return closing ? '这一次请求所展示的字段到这里结束。' : '从脱敏记录整理出模型名及当时发送的消息历史。';
  if (path[0] === 'model') return 'mox 在请求中指定这个模型，让 MiniMax API 将请求交给它处理。';
  if (path.length === 1 && path[0] === 'messages') {
    return closing ? '以上消息按这个顺序一起送入本次请求。' : `这次请求共带 ${value.length} 条消息，以下按发送顺序排列。`;
  }
  const [, messageIndex, field, callIndex, callField, functionField] = path;
  const message = wire.messages[messageIndex];
  if (!message) return `请求中的 ${path.join('.')} 字段。`;
  if (path.length === 2) {
    const tag = `第 ${messageIndex + 1} 条消息（${roles[message.role] ?? message.role}）`;
    return closing ? `${tag}到这里结束。` : `${tag}从这里开始。`;
  }
  if (field === 'role') {
    return ({
      system: 'system 表示客户端预先放入的任务指令，用来说明助手可以怎样工作。',
      user: 'user 表示用户输入，这一条是整次运行要回答的问题。',
      assistant: 'assistant 标明内容来自前一轮模型响应，客户端把那条回复带入这次请求。',
      tool: 'tool 标明下面是客户端执行工具后送回的结果，模型将据此继续回答。',
    })[value];
  }
  const origin = callsById.get(message.tool_call_id);
  if (field === 'tool_call_id' && origin) {
    return `mox 原样填回第 ${origin.messageIndex + 1} 条消息（助手回复）中 ${origin.call.function.name} 调用的 id，使结果与该次调用配对。`;
  }
  if (field === 'content') {
    if (message.role === 'system') return '这一段写明助手职责、工作目录及答复要求；/work/project 是脱敏后的目录。';
    if (message.role === 'user') return '这是用户提交的原话。mox 在后续请求中仍然保留这条问题。';
    if (message.role === 'assistant') return value === null
      ? 'null 表示这条助手消息没有文字正文，模型要做的事写在后面的 tool_calls 中。'
      : '这是模型在请求工具时一并返回的文字，工具执行后的输出另占一条消息。';
    if (origin) {
      const tool = origin.call.function;
      const args = JSON.parse(tool.arguments);
      switch (tool.name) {
        case 'ls': return `mox 列出 ${args.path} 的目录条目，返回这些名称；其中的文件内容要另行读取。`;
        case 'find': return `本地查找返回匹配 ${args.pattern} 的路径，供模型决定接下来打开哪份文件。`;
        case 'read': return `这是 mox 从 ${args.path} 读出的文本。JSON 字符串中的反斜杠 n 表示原文中的换行。`;
        case 'bash': return '本地 shell 返回目录清单及 no package.json。末尾退出码 0 指整条命令的退出状态。';
      }
    }
  }
  if (field === 'tool_calls') {
    if (path.length === 3) return closing ? '这条助手消息提出的工具调用到此列完。' : `这条助手回复提出 ${value.length} 项工具调用，每一项有独立的 id。`;
    const call = message.tool_calls[callIndex];
    if (path.length === 4) return closing
      ? `第 ${callIndex + 1} 项调用 ${call.function.name} 的说明到此结束。`
      : `这是该回复中的第 ${callIndex + 1} 项调用，模型请求 mox 执行 ${call.function.name}。`;
    if (callField === 'id') return '这个调用 ID 出现在 MiniMax API 的响应里；执行工具后 mox 会把它写进结果的 tool_call_id。';
    if (callField === 'type') return 'function 表示使用函数工具协议；具体函数名和实参放在下一个对象里。';
    if (callField === 'function' && !functionField) return closing
      ? '该函数的名字和输入参数已经列全。'
      : '这个对象记录模型要调用的函数名称及它为这次调用填写的参数。';
    if (functionField === 'name') return `mox 按这个名字查找本地注册的 ${value} 工具，再把解析后的参数交给它。`;
    if (functionField === 'arguments') return `外层字段的值是 JSON 字符串，mox 解析后得到对象。${describeArguments(call)}。`;
  }
  return `这条消息中的 ${path.slice(2).join('.')} 字段。`;
}

export function wireBoxHtml(wire, escapeHtml) {
  const callsById = new Map();
  for (const [messageIndex, message] of wire.messages.entries()) {
    for (const call of message.tool_calls ?? []) callsById.set(call.id, { call, messageIndex });
  }
  // 原文完全由 JSON.stringify 生成；按相同的对象键 / 数组下标顺序为每行配解释。
  const source = JSON.stringify(wire, null, 2).split('\n');
  const rows = [];
  function visit(value, path) {
    const add = closing => {
      const raw = source[rows.length];
      const note = noteFor(path, value, wire, callsById, closing);
      rows.push(`<span class="line"><span class="line-code">${escapeHtml(raw)}</span><span class="line-note">${escapeHtml(note)}</span></span>`);
    };
    add(false);
    if (!value || typeof value !== 'object') return;
    const entries = Array.isArray(value) ? [...value.entries()] : Object.entries(value);
    if (!entries.length) return; // JSON.stringify 把空数组 / 空对象写在同一行。
    for (const [key, child] of entries) visit(child, [...path, key]);
    add(true);
  }
  visit(wire, []);
  return `<figure class="src annotated-box"><figcaption><span class="src-lang">JSON</span><button class="note-toggle" type="button" aria-pressed="true">逐行注释</button><button class="copy" type="button" aria-label="复制原始 JSON">复制</button></figcaption><pre class="shiki annotated-lines"><code>${rows.join('\n')}</code></pre></figure>`;
}
