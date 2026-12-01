// 每份示例依原顺序对齐实际行和中文注释。空白行由读取器保留。
type ExplainedLine = readonly [expected: string | RegExp, note: string];
const examples: Record<string, ExplainedLine[][]> = {
  "lab node labs/ch01/pi-evidence.mjs summary": [
    [
      ["Pi CLI 1.5.0 · MiniMax-M3.1-Flash · 2026-12-02 01:46:42 UTC+8。以下为保存的那次运行。", "这份记录来自官方 Pi 命令行。时间按 UTC+8 展示，模型名可在请求和返回的 SSE 数据中分别核对。"],
    ],
    [
      ["read · toolCallId=call_01a232b74bde721796ad2c95 · isError=false", "这是 Pi 的工具结果。调用 ID 用于和模型回复配对，isError=false 表示此次读取成功。"],
      ["# Pi", "文件第 13 行是 Markdown 一级标题，井号也是磁盘上实际读到的字符。"],
      ["Pi is a minimal, extensible agent harness that you can make your own.", "这是 Pi 项目 README 第 15 行，原文把 Pi 描述为可按需定制的 agent harness。"],
      ["[192 more lines in file. Use offset=16 to continue.]", "read 增加的续读提示指出还剩 192 行，下一次可以从第 16 行开始。"],
      ["最终助手正文", "以下内容来自同一进程的最后一条助手消息。"],
      ["读取到的内容（README.md 第 13–15 行）：", "模型先说明来源和实际读到的行范围。"],
      ["```", "这是模型正文里的 Markdown 代码围栏，代表引用内容的开始。"],
      ["# Pi", "模型在回复里引用了刚刚读到的标题。"],
      ["Pi is a minimal, extensible agent harness that you can make your own.", "模型在回复里引用了文件原句，可以向上和工具输出逐字对照。"],
      ["```", "这行反引号结束模型正文中的引用。"],
      ["**一句话说明：** Pi 是一个极简且可扩展的智能体（Agent）运行框架，你可以基于它自行定制打造属于自己的版本。", "模型根据文件内容给出这次提问要求的中文解释。"],
    ],
  ],
  "lab node labs/ch01/pi-evidence.mjs wire": [
    [
      ["实际 HTTP 请求体与 SSE 响应的字段摘录。块序号按每轮收到的 JSON 数据从 1 计，[DONE] 单列。", "每轮 SSE 块从 1 重新计数。[DONE] 是流的终止标记，单独记录在 doneMarker 字段。"],
    ],
    [
      ["第 2 次 HTTP 请求实际发出的工具结果", "下面展开同一次运行的第二个实际 HTTP 请求，摘出其中那条工具结果消息。"],
      ["{", "这个左花括号开始一条 Chat Completions 消息。"],
      ["\"role\": \"tool\",", "tool 表示这段内容由本地工具产生，Pi 把它写进请求。"],
      ["\"content\": \"# Pi\\n\\nPi is a minimal, extensible agent harness that you can make your own.\\n\\n[192 more lines in file. Use offset=16 to continue.]\",", "JSON 字符串中的换行转义对应 README 正文及 Pi 附加的续读提示。"],
      ["\"tool_call_id\": \"call_01a232b74bde721796ad2c95\"", "工具结果填写原先在 SSE 里收到的调用编号，可以向上比对第一条包含 id 的分片。"],
      ["}", "这条请求里的工具结果消息到此结束。"],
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
  "fence bash": [
    [
      ["pi --mode json --print --no-session --offline \\", "直接运行 Pi，以一行一条 JSON 输出事件，完成后退出。本次不保存会话文件；行末的反斜杠表示命令还没写完。"],
      ["--no-extensions --no-skills --no-prompt-templates \\", "关闭自动加载扩展、Skill 和提示模板，让此次运行只使用指定的环境。"],
      ["--provider course-minimax --model MiniMax-M3.1-Flash --tools read \\", "选择已配置的服务商和模型，本次只把内置 read 声明为可用工具。"],
      ["'请先用 read 工具读取 README.md 从第 13 行起的 3 行，再根据这几行用一句中文说明 Pi 是什么。'", "单引号内是完整的用户输入。Pi 把它发给模型，由模型提出读取请求，再由 Pi 读取文件。"],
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
      ["# Pi", "井号是 README 的 Markdown 标题语法，Pi 读取到了这个标题本身。"],
      ["Pi is a minimal, extensible agent harness that you can make your own.", "README 正文把 Pi 描述为可扩展的 Agent 框架；这是文件里的原句。"],
      ["[192 more lines in file. Use offset=16 to continue.]", "方括号内是 read 工具附加的续读信息。尚有 192 行，从第 16 行继续就能接上。"],
    ],
  ],
};

const commands: Record<string, string> = {
  "node labs/ch01/pi-evidence.mjs summary": "读取同一次官方 Pi 运行的 HTTP 请求与原生事件，核对每轮停止原因、read 的返回内容和最后一条助手消息。",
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
      return lines.map(line => line.trim() ? candidate[position++][1] : '');
    }
    matchedPrefix = Math.max(matchedPrefix, index);
  }
  const context = visible[matchedPrefix] ?? '（输出提前结束）';
  throw new Error(`缺少逐行解读：${key}，第 ${matchedPrefix + 1} 个非空行：${context}`);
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
