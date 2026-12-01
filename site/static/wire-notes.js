import { plainCodeRows, renderLineGuide } from './line-guide.js';

// 第 1 章回放展示从真实会话整理出的 Chat Completions 请求字段。
// 调用编号来自响应，下一次请求的历史里同时包含原调用与本地工具结果。
const roles = {
  system: '系统指令',
  user: '用户提问',
  assistant: '已有的助手回复',
  tool: '本地工具结果',
};

// The replay passes the captured request body, including the tool schema Pi sent.
function toolSchemaNote(path, closing) {
  const [, index, member, field, section, prop, detail] = path;
  if (index === undefined) return closing ? '本次发给模型的工具目录到这里结束。' : 'Pi 在请求中列出这轮允许模型选择的工具。';
  if (member === undefined) return closing ? '这一项工具声明到这里结束。' : '开始读取一个可用工具的接口说明。';
  if (member === 'type') return 'function 表示这是一个可以按名字和参数请求调用的函数工具。';
  if (!field) return closing ? '函数的说明和参数已列完。' : '这里声明函数名、用途以及调用时应提交的参数格式。';
  if (field === 'name') return '这是注册时使用的工具名。模型要读文件时会在响应的 tool_calls 中用到它。';
  if (field === 'description') return '模型会读到这段使用说明，包括支持的文件类型、截断限制和续读方式。';
  if (!section) return closing ? 'read 的参数规范到此结束。' : 'parameters 是 JSON Schema，用来描述 read 接受什么参数。';
  if (section === 'type') return 'object 表示调用 read 时要给一个带字段的参数对象。';
  if (section === 'required') {
    if (prop !== undefined) return 'path 是必填字段，模型得告诉 Pi 要读哪个文件。';
    return closing ? '必填字段列完了。offset 和 limit 可以省略。' : 'required 列出每次调用都要提供的字段。';
  }
  if (!prop) return closing ? '可用参数已列完。' : 'properties 下面分别定义文件路径、起始行和读取行数。';
  const meanings = { path: '要读取的文件路径', offset: '起始行号，从 1 开始', limit: '本次最多读取的行数' };
  if (!detail) return closing ? `${prop} 的定义到此结束。` : `${prop} 表示${meanings[prop]}。`;
  if (detail === 'type') return prop === 'path' ? '路径是字符串，可使用绝对或相对路径。' : '这里要求数值，模型填写参数时不需要给数字加引号。';
  return `这是 Pi 发给模型的参数说明，解释${meanings[prop]}。`;
}

function noteFor(path, value, wire, callsById, closing) {
  if (!path.length) return closing ? '这一轮的请求体到这里结束。' : '这是 Pi 实际发出的 HTTP JSON 请求体，记录已替换本地路径。';
  const [field, index, key, itemIndex, itemKey, fnKey] = path;
  if (field === 'model') return 'Pi 在这次请求里填写的模型 ID。可以和响应中的 model 字段对照。';
  if (field === 'stream') return 'true 要求接口逐步返回 SSE 事件，Pi 可以边接收边解析。';
  if (field === 'stream_options') {
    if (index === 'include_usage') return 'true 要求在流里提供 token 用量，本次接口确实返回了 usage。';
    return closing ? '流式返回的附加选项到这里结束。' : '这一项配置流式回复还要返回哪些数据。';
  }
  if (field === 'max_completion_tokens') return '这是请求允许的最大生成 token 数。实际消耗见响应的 usage.completion_tokens。';
  if (field === 'tools') return toolSchemaNote(path, closing);
  if (field !== 'messages') return `接口请求中的 ${path.join('.')} 字段。`;
  if (index === undefined) return closing ? '以上消息按列出的顺序一同发送。' : `本次请求带有 ${value.length} 条消息，按发送顺序排列。`;
  const message = wire.messages[index];
  if (!key) return `第 ${index + 1} 条消息（${roles[message.role] ?? message.role}）${closing ? '到这里结束' : '从这里开始'}。`;
  if (key === 'role') return ({
    system: 'system 表示 Pi 装配的系统提示，约定助手职责、当前环境和可用操作。',
    user: 'user 表示用户交给 Pi 的提问。',
    assistant: 'assistant 表示上一轮模型给出的回复，这次作为历史一起送回。',
    tool: 'tool 表示接下来是 Pi 在本地执行工具取得的结果。',
  })[value];
  const origin = callsById.get(message.tool_call_id);
  if (key === 'tool_call_id' && origin) return `Pi 带回第 ${origin.messageIndex + 1} 条助手消息中 ${origin.call.function.name} 的调用 ID，模型接口便能配对请求和结果。`;
  if (key === 'content') {
    if (message.role === 'system') return '这里可以直接读到 Pi 发给模型的整段系统提示。JSON 字符串中的反斜杠 n 代表换行。';
    if (message.role === 'user') {
      if (itemIndex === undefined) return closing ? '这条用户消息的内容块已经列完。' : 'Pi 将这条用户输入编码为一个内容块数组。';
      if (!itemKey) return closing ? '这段用户文字到此结束。' : '数组里这一项保存用户交给 Pi 的文本。';
      return itemKey === 'type' ? 'text 说明这是一个文本内容块。' : '这里是用户的原话。第二次请求仍会包含这条要求。';
    }
    if (message.role === 'assistant') return '模型在提出工具调用时一同返回的可见文字。具体请求执行什么操作见 tool_calls。';
    if (origin) return `Pi 的 ${origin.call.function.name} 执行后，文件内容与续读提示随 tool 消息进入下一轮。`;
  }
  if (key === 'tool_calls') {
    if (itemIndex === undefined) return closing ? '这条回复的工具调用到此列完。' : '这里保留上一轮模型提出的调用，后面才能和实际结果配对。';
    const call = message.tool_calls[itemIndex];
    if (!itemKey) return closing ? '这一项调用的编号、名称与参数到此结束。' : `第 ${itemIndex + 1} 项调用要求执行 ${call.function.name}。`;
    if (itemKey === 'id') return '这个编号已经出现在模型接口送来的 SSE 事件中，Pi 后续用同一编号关联本地工具结果。';
    if (itemKey === 'type') return 'function 表示模型选择了函数工具。';
    if (!fnKey) return closing ? '函数名和参数到此结束。' : 'function 对象装着模型选择的函数名和实参。';
    if (fnKey === 'name') return `Pi 按名字找到已经注册的 ${value} 工具。`;
    if (fnKey === 'arguments') return '这个外层字段是 JSON 字符串。解码后，path、offset、limit 指定本次具体读取的文件和行范围。';
  }
  return `这条消息的 ${path.slice(2).join('.')} 字段。`;
}

const messageFields = {
  api: 'Pi 选用的适配协议。这个值决定怎样把供应商的数据翻译成 Pi 消息。',
  provider: '本地配置的 provider 名，用于选择端点和模型。它不是对服务商身份的独立证明。',
  model: 'Pi 在这里保留本轮选用的模型 ID，可与 HTTP 请求和响应核对。',
  responseId: '这是接口对整次回复给出的 ID。具体的工具调用另有自己的 id。',
  rawStopReason: '模型接口原样给出的停止原因，便于和上一层的归一化值比对。',
  stopReason: 'Pi 内部归一化后的停止原因。toolUse 把完整工具调用交给循环，stop 表示模型正常结束这轮生成。',
  thinkingLevel: 'Pi 为本轮请求记录的思考级别。实际返回的 token 用量见 usage。',
  durationMs: 'Pi 记录的这次操作耗时，单位为毫秒。',
  timestamp: 'Pi 消息的时间戳，单位是从 Unix 纪元起算的毫秒。',
  toolCallId: 'Pi 把前一条助手消息中 toolCall 的 id 复制到这里，用来匹配执行结果。',
  toolName: '这里记录实际完成的本地工具名。',
  isError: 'false 表示工具执行成功。单凭调用 ID 无法判断执行结果。',
  aborted: 'false 表示本次运行收尾时没有被取消。',
};
const usageFields = {
  input: 'Pi 归入普通输入的 token 数，已命中缓存的部分单独记在 cacheRead。',
  output: '本轮输出 token 数，使用接口返回的 completion_tokens。',
  cacheRead: '输入中由接口报告为缓存命中的 token 数。',
  cacheWrite: '本轮计入写入提示缓存的 token 数。',
  reasoning: '供应商单列的推理 token 数。它已经包含在本轮输出用量中。',
  totalTokens: '供应商或适配器记录的本轮 token 总数，可以与线上 usage 对照。',
};

function nativeNote(path, value, message, closing) {
  const [field, index, key, arg] = path;
  if (!field) return closing ? '这条 Pi 原生记录到这里结束。' : '这是官方 Pi 进程输出的本地 JSON 记录，消息字段使用 Pi 的命名。';
  if (field === 'role') return value === 'toolResult' ? 'toolResult 表示这条记录来自本地工具执行。' : 'assistant 表示 Pi 把本轮模型输出组装成了一条助手消息。';
  if (field === 'type') return 'agent_settled 表示这次运行已收尾，宿主可以继续接收请求。';
  if (field === 'content') {
    if (index === undefined) return closing ? '这条消息的内容块已经列完。' : 'Pi 把这条消息保存成有序的内容块数组。';
    const block = message.content[index];
    if (!key) return `第 ${index + 1} 个内容块的类型是 ${block.type}，${closing ? '到这里结束' : '从这里开始'}。`;
    if (key === 'type') return `类型标签 ${value} 决定循环怎样读取这个内容块。`;
    if (key === 'text') return message.role === 'toolResult' ? '这是 Pi 的 read 返回的文本，末尾含下一次续读的位置。' : '这是 Pi 保留的助手可见正文，换行以 JSON 字符串形式显示。';
    if (key === 'thinking') return '记录保留了思考块的存在，公开文件已隐去其正文。';
    if (key === 'id') return '工具调用编号已从接口响应传到 Pi 的工具调用对象。';
    if (key === 'name') return '循环按这个名字选择已注册的本地工具。';
    if (arg === 'path') return '内置 read 将打开这个路径，这次使用相对工作目录的 README.md。';
    if (arg === 'offset') return '从文件的这一行开始读取，行号从 1 起算。';
    if (arg === 'limit') return '本次最多读取这么多行。文件的剩余内容留待下一次请求。';
    if (key === 'arguments') return closing ? 'read 的实参到此列完。' : '此时 arguments 已是 Pi 解码后的对象，工具可以直接读取字段。';
  }
  if (field === 'usage') {
    if (!index) return closing ? '这一轮用量数据到此结束。' : 'Pi 把本轮用量分为输入、输出与缓存，并另列成本字段。';
    if (index === 'cost') {
      if (!key) return closing ? '成本字段到这里结束。' : '这是 Pi 的成本记录。本次自定义模型没有配置单价，不能从这里推断实际账单。';
      if (key === 'totalFromProvider') return 'false 表示总成本没有直接取自模型服务的账单。';
      return `Pi 成本记录里的 ${key} 项，以本地模型定价配置为依据。`;
    }
    if (usageFields[index]) return usageFields[index];
  }
  return messageFields[field] ?? `Pi 记录的 ${path.join('.')} 字段。`;
}

export function wireBoxHtml(wire, escapeHtml) {
  const callsById = new Map();
  for (const [messageIndex, message] of (wire.messages ?? []).entries()) {
    for (const call of message.tool_calls ?? []) callsById.set(call.id, { call, messageIndex });
  }
  // 原文完全由 JSON.stringify 生成；按相同的对象键 / 数组下标顺序为每行配解释。
  const source = JSON.stringify(wire, null, 2).split('\n');
  const notes = [];
  function visit(value, path) {
    const add = closing => notes.push(wire.messages ? noteFor(path, value, wire, callsById, closing) : nativeNote(path, value, wire, closing));
    add(false);
    if (!value || typeof value !== 'object') return;
    const entries = Array.isArray(value) ? [...value.entries()] : Object.entries(value);
    if (!entries.length) return; // JSON.stringify 把空数组 / 空对象写在同一行。
    for (const [key, child] of entries) visit(child, [...path, key]);
    add(true);
  }
  visit(wire, []);
  const body = plainCodeRows(source, notes, 1, escapeHtml);
  const guide = renderLineGuide(notes, 1, escapeHtml);
  return `<figure class="src annotated-box"><figcaption><span class="src-lang">JSON</span><button class="note-toggle" type="button" aria-pressed="true">逐行注释</button><button class="copy" type="button" aria-label="复制原始 JSON">复制</button></figcaption><pre class="shiki annotated-lines"><code>${body}</code></pre>${guide}</figure>`;
}
