// 与实际输出逐行对齐；只有需要说明的内容才附文字。
type ExplainedLine = readonly [expected: string | RegExp, note?: string];
const examples: Record<string, ExplainedLine[][]> = {
  "lab node labs/ch01/pi-evidence.mjs wire": [
    [
      ["实际 HTTP 请求体与 SSE 响应的字段摘录。块序号按每轮收到的 JSON 数据从 1 计，[DONE] 单列。", "同一轮、同一个工具调用下标的参数碎片要按到达顺序拼接。[DONE] 标记流结束；Pi 从响应的停止原因识别工具请求。"],
    ],
    [
      ["第 2 次 HTTP 请求实际发出的工具结果"],
      ["{"],
      ["\"role\": \"tool\",", "tool 表示这段内容由本地工具产生，Pi 把它写进请求。"],
      ["\"content\": \"# Pi\\n\\nPi is a minimal, extensible agent harness that you can make your own.\\n\\n[192 more lines in file. Use offset=16 to continue.]\",", "JSON 字符串中的换行转义对应 README 正文及 Pi 附加的续读提示。"],
      ["\"tool_call_id\": \"call_01a232b74bde721796ad2c95\"", "工具结果填写原先在 SSE 里收到的调用编号，可以向上比对第一条包含 id 的分片。"],
      ["}"],
    ],
  ],
  "lab node labs/ch07/pi-session-evidence.mjs": [
    [
      [/^Pi CLI 1\.5\.0 · MiniMax-M3\.1-Flash。第一次运行 /, "两处时间分别对应写入会话文件的 Pi 和通过 RPC 打开该文件的另一个 Pi 进程。"],
    ],
    [
      [/^read 的 toolCallId：call_[a-z0-9]+。磁盘消息和 RPC 恢复消息使用同一值。$/, "工具关联号在这次会话中被持久保存，打开同一文件后仍与原先的 read 调用一致。"],
      ["RPC get_state：messageCount=5，isStreaming=false，pendingMessageCount=0。", "第二个 Pi 进程已加载五条消息。查询时没有正在生成的回复，也没有等待处理的新消息。"],
    ],
  ],
  "fence jsonl": [
    [
      ["{\"type\":\"get_state\",\"id\":\"state-1\"}", "这是写入 Pi 进程标准输入的一行 JSON。get_state 查询状态，state-1 是客户端自行选的请求编号。"],
      ["{\"id\":\"state-1\",\"type\":\"response\",\"command\":\"get_state\",\"success\":true,\"data\":{\"isStreaming\":false,\"messageCount\":0}}", "Pi 在回执中带回同一编号。查询成功，此刻没有流式运行，当前会话的消息数是零。"],
    ],
    [
      ["{\"id\":\"r1\",\"type\":\"response\",\"command\":\"get_message\",\"success\":false,\"error\":\"Unknown command: get_message\"}", "回执带回 r1，success 为 false，错误明确指向未识别的单数命令名 get_message。"],
      ["{\"id\":\"r2\",\"type\":\"response\",\"command\":\"get_messages\",\"success\":true,\"data\":{\"messages\":[]}}", "回执带回 r2，复数 get_messages 执行成功；messages 为空，因为新会话还没有聊天消息。"],
    ],
  ],
  "fence text": [
    [
      ["# Pi"],
      ["Pi is a minimal, extensible agent harness that you can make your own.", "这句话是 README 对项目的定义：Pi 提供一个精简、可扩展、可自行定制的 Agent 运行框架。"],
      ["[192 more lines in file. Use offset=16 to continue.]", "方括号内是 read 工具附加的续读信息。尚有 192 行，从第 16 行继续就能接上。"],
    ],
  ],
};

const commands: Record<string, string> = {
  "node labs/ch01/pi-evidence.mjs wire": "从两次 HTTP 往返的公开数据中取出 SSE 工具增量和第二次请求的工具结果。第一次响应的分片、ID 和实参都可以在录制中查到。",
  "node labs/ch07/pi-session-evidence.mjs": "对照会话 JSONL 和另一个官方 Pi 进程的 RPC 回执，验证树中条目的父子关系、恢复出的消息以及工具调用 ID。",
};

function describeLines(key: string, code: string): string[] {
  const alternatives = examples[key] ?? [];
  const lines = code.split('\n');
  const visible = lines.map(line => line.trim()).filter(Boolean);
  let matchedPrefix = 0;
  for (const candidate of alternatives) {
    let index = 0;
    while (index < candidate.length && index < visible.length) {
      const [expected] = candidate[index];
      const matches = typeof expected === 'string' ? visible[index] === expected : expected.test(visible[index]);
      if (!matches) break;
      index++;
    }
    if (index === candidate.length && index === visible.length) {
      let position = 0;
      return lines.map(line => line.trim() ? (candidate[position++][1] ?? '') : '');
    }
    matchedPrefix = Math.max(matchedPrefix, index);
  }
  const context = visible[matchedPrefix] ?? '（输出提前结束）';
  throw new Error(`输出与字段说明使用的录制不一致：${key}，第 ${matchedPrefix + 1} 个非空行：${context}`);
}

export function fenceNotes(code: string, lang: string): string[] {
  return describeLines('fence ' + lang, code);
}

export function labCommandNote(command: string): string {
  const note = commands[command.trim()];
  if (!note) throw new Error(`缺少命令解读：${command}`);
  return note;
}

export function labOutputNotes(command: string, code: string): string[] {
  return describeLines('lab ' + command.trim(), code);
}
