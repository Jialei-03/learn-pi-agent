---
motto: API 返回工具请求，Pi 在本机找到工具，执行后把结果交给下一轮。
learn:
  - 从用户问题追到一次本地文件读取
  - 读懂工具的说明、工具调用与工具结果
  - 分清本轮新增消息、完整上下文和界面事件
  - 在真实 API 记录里核对工具名称、参数与调用 ID
prereq: 第 0 章
time: 35 分钟
---

## 问“这个项目是做什么的”，谁去打开 README？

在本章讨论的本地 `read` 路径里，Pi 的程序和远端服务分工不同。模型服务收到的是 HTTP 请求，里面有问题、已有的对话、可用工具的说明。运行在项目目录的 Pi 进程拥有文件系统访问能力。如果请求还没包含 README 的内容，模型可以返回一项工具调用，请 Pi 读取这份文件。Pi 打开文件，把读到的内容加入下一次请求，模型才有材料回答问题。

| 时刻 | 谁来做 | 数据是什么 |
| --- | --- | --- |
| 发出请求 | Pi 的模型适配器 | 用户的问题，加上 `read` 的名称、说明与参数格式 |
| 收到回复 | 模型 API → Pi | 助手消息里的一项工具调用，指定 `path` |
| 读取文件 | Pi 的 `read.execute` | 在工作目录下解析路径，取得文件内容 |
| 再次请求 | Pi 的循环 → 模型 API | 问题、刚才的助手消息，以及和调用配对的工具结果 |

这张表说明本地读取的典型路径。下面先沿 Pi 的源码走一遍，随后用一份明确标注来源的 MiniMax 记录看线上实际返回了哪些字段。

## 在 Pi 源码里找工具、模型和循环

Pi 把“工具、调用模型、循环”放进三个不同的层（第 0 章的四层结构）。一次“这个项目是做什么的？”涉及三个位置：

- **工具**在产品层（`packages/coding-agent`）定义，比如 `read`、`ls`；
- **调用模型**在模型层（`packages/ai`）：给它一份上下文，还你一条带内容块的助手消息；
- **循环**在循环层（`packages/agent`）：`runLoop` 把上面两样串起来。

### 工具说明：写给模型看的说明书

先看工具。下面是 Pi 的 `read` 工具的参数格式：一个必填的 `path`，两个可选的 `offset` 和 `limit`，用来分段读大文件。

@pi packages/coding-agent/src/core/tools/read.ts#L13-L17

参数格式是 JSON Schema。除了它，每个工具还有名字和一段 `description`。模型结合请求上下文与这些说明选择工具、填写参数，适配器会把它们翻译成目标 API 的工具声明。Pi 给 `read` 写的说明比想象的长得多，明确告诉模型输出会被截断、遇到大文件该怎么分段读：

@pi packages/coding-agent/src/core/tools/read.ts#L85-L98

### 消息：模型的请求和程序的回答

模型要读文件时，助手消息里会多出一个 `toolCall` 内容块：`id`、`name`、`arguments`（已经解析成对象）。程序执行之后，把结果写成一条 `role: 'toolResult'` 的消息，`toolCallId` 指回那个 `id`：

@pi packages/ai/src/types.ts#ToolCall

@pi packages/ai/src/types.ts#L640-L657

这里的 TypeScript 声明描述数据的形状。`type: "toolCall"` 限定这个内容块的种类，`id: string` 表示这一项调用带一个字符串标识。一次回复可以有多个调用，即使都叫 `read`，也可以读不同的文件。工具名说明要做什么，ID 说明这一份结果对应哪一次请求。

### 进入循环时为什么有两个消息数组

@pi packages/agent/src/agent-loop.ts#runAgentLoop

这段函数的读法接近 Python 的 `async def`。参数后的 `AgentMessage[]` 表示消息列表，`Promise<AgentMessage[]>` 表示调用者 `await` 之后拿到一个消息列表。跟着里面的三个变量读：

1. `declareToolChanges(context, prompts)` 检查本轮工具清单是否变化，得到要加入历史的起始消息。里面可以包含工具声明更新和用户问题。
2. `newMessages = [...initialMessages]` 像 Python 的 `list(initial_messages)`，建立一个新列表，专门收集**本次运行新增**的消息。`currentContext.messages` 则把已有历史和起始消息接起来，供模型理解整段对话。两处都只复制列表，消息对象仍可共享。
3. `await emit({ type: "turn_start" })` 通知订阅者“这一轮开始了”。`emit` 在参数里传进来。发事件给界面是一件事，把内容送给远端模型是另一件事。
4. 最后 `await runLoop(...)` 等完整运行结束，再 `return newMessages`。调用者拿到的新增列表可同时包含助手回复和工具结果。

### 一条回复怎样变成第二次请求

@pi packages/agent/src/agent-loop.ts#L250-L287 hl=251,252,268,279,283-286

`await streamAssistantResponse(...)` 等到本条助手消息收齐。这个函数会把流式消息更新进 `currentContext.messages`。`newMessages.push(message)` 再把最终回复登记为本次新增。两行各管一份列表。

`message.content.filter((c) => c.type === "toolCall")` 是从内容块里挑出所有工具调用。按 Python 写法理解就是 `[c for c in content if c["type"] == "toolCall"]`。如果有普通、完整的调用，`executeToolCalls` 会找工具并执行。随后 `for (const result of toolResults)` 遍历结果，把每份结果同时放进当前上下文和本次新增列表。下一次请求因此看得到读到的内容。

<figure class="diagram">
<svg viewBox="0 0 720 300" role="img" aria-label="Agent 循环：请求、执行、放回历史">
<defs><marker id="a1" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--ink-2)"/></marker><marker id="a1o" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--accent)"/></marker></defs>
<rect x="150" y="96" width="440" height="190" rx="14" fill="var(--bg-soft)"/>
<text x="164" y="278" font-size="11.5" fill="var(--faint)">Pi 的程序（Agent Loop）</text>
<g font-size="13" text-anchor="middle">
<rect x="16" y="120" width="104" height="44" rx="9" fill="var(--bg)" stroke="var(--line-2)"/><text x="68" y="147" fill="var(--ink)">用户提问</text>
<rect x="170" y="120" width="150" height="44" rx="9" fill="var(--bg)" stroke="var(--line-2)"/><text x="245" y="140" fill="var(--ink)">① 发送完整历史</text><text x="245" y="156" font-size="11" fill="var(--faint)">system + user + …</text>
<rect x="380" y="18" width="120" height="44" rx="9" fill="var(--ink)"/><text x="440" y="45" fill="var(--bg)" font-weight="600">模型 API</text>
<polygon points="440,118 510,142 440,166 370,142" fill="var(--bg)" stroke="var(--line-2)"/><text x="440" y="139" font-size="12" fill="var(--ink)">② 回复里有</text><text x="440" y="154" font-size="12" fill="var(--ink)">工具请求？</text>
<rect x="612" y="120" width="96" height="44" rx="9" fill="var(--bg)" stroke="var(--line-2)"/><text x="660" y="147" fill="var(--ink)">回答用户</text>
<rect x="374" y="210" width="190" height="44" rx="9" fill="var(--bg)" stroke="var(--accent)"/><text x="469" y="230" fill="var(--ink)">③ 程序执行工具</text><text x="469" y="246" font-size="11" fill="var(--faint)">read("README.md")</text>
<rect x="170" y="210" width="170" height="44" rx="9" fill="var(--bg)" stroke="var(--accent)"/><text x="255" y="230" fill="var(--ink)">④ 结果追加到历史</text><text x="255" y="246" font-size="11" fill="var(--faint)">toolResult + toolCallId</text>
</g>
<g stroke="var(--ink-2)" stroke-width="1.3" fill="none" marker-end="url(#a1)">
<path d="M120 142H168"/><path d="M320 132C350 100 360 62 378 48"/><path d="M440 62V116"/><path d="M510 142H610"/>
</g>
<g stroke="var(--accent)" stroke-width="1.5" fill="none" marker-end="url(#a1o)">
<path d="M440 166V208"/><path d="M374 232H342"/><path d="M245 210V166"/>
</g>
<g font-size="11.5" fill="var(--muted)"><text x="560" y="135">否</text><text x="448" y="192" fill="var(--accent-ink)">是</text><text x="512" y="40">返回文字或工具请求</text></g>
</svg>
<figcaption>Agent 循环：橙色部分就是“循环”。每转一圈，历史多出一条模型回复和若干条工具结果。</figcaption>
</figure>

### 看一次实际运行：Pi 为什么发了两次请求？

这次在一个临时目录里运行官方 Pi CLI 1.5.0，目录里放的是 Pi v1.5.0 仓库的 `README.md` 原件。命令只启用 `read`，模型选用经配置的 HTTPS 网关提供的 `MiniMax-M3.1-Flash`，协议是 `openai-completions`。用户的完整问题是：

> 请先用 read 工具读取 README.md 从第 13 行起的 3 行，再根据这几行用一句中文说明 Pi 是什么。

第一次 HTTP 请求里的 `messages` 只有两条。`system` 以 “You are a coding assistant running inside pi, a coding agent harness.” 开头，接下来列出可用的 `read` 和操作规则。`user` 才是上面的问题。请求体顶层另有 `tools` 数组，里面的 `function.parameters` 告诉服务端 `path`、`offset`、`limit` 各能填什么。此时模型收到的是问题、说明和规则，文件第 13 行的文字还在本地磁盘上。

@record node labs/ch01/pi-evidence.mjs summary

点开下面的第 1 次请求与回复，先找服务端送回的 `read`。再看中间的工具执行，工具返回的 `content` 是实际读取的文本。最后打开第 2 次请求，此时 `messages` 增到四条：原有的 `system`、`user`，加上刚才的 `assistant` 工具请求和 Pi 回填的 `tool`。模型读到这四条以后，才写出它对 Pi 的一句话说明。

@trace node labs/ch01/pi-evidence.mjs trace

这份记录把两层数据放在同一个文件里。`requests` 保存本机观察到的 HTTP 请求体和从 SSE 解出的响应字段，`events` 保存 Pi CLI 输出的选定事件。路径已脱敏，请求头和推理正文没有公开。打开记录中的 `fixture.sha256` 可以核对这次给 Pi 读的是哪份 README。[查看本次运行数据](https://github.com/Jialei-03/learn-pi-agent/blob/main/labs/ch01/recorded/pi-minimax-read.json)

### 直接用 Pi 重跑这次读取

先按录制说明准备 Pi 1.5.0、固定版本的 README 和自己的模型凭证。`course-minimax` 是这个隔离配置中为兼容接口起的名字。进入放有 README 的目录后，下面的命令直接启动官方 Pi。你能在标准输出里看到它发出的 JSON 事件，包括工具开始、工具结束和最终助手消息。[查看 models.json 配置和目录准备命令](https://github.com/Jialei-03/learn-pi-agent/blob/main/labs/ch01/recorded/README.md)

```bash
pi --mode json --print --no-session --offline \
  --no-extensions --no-skills --no-prompt-templates \
  --provider course-minimax --model MiniMax-M3.1-Flash --tools read \
  '请先用 read 工具读取 README.md 从第 13 行起的 3 行，再根据这几行用一句中文说明 Pi 是什么。'
```

这里的 `--offline` 关闭启动时的联网检查。这条提问仍会发往所选模型，并消耗模型额度。普通 Pi 命令会显示本地事件；本页额外展示的 HTTP 请求体和 SSE 分片，来自录制时显式加载的旁路观察扩展。已保存的数据可以直接展开阅读。


### 工具调用的 ID 是谁给的？

**这一次，Pi 从服务端的响应里拿到调用 ID。** 第一次响应的第 7 个 JSON 块已经有 `call_01a232b74bde721796ad2c95` 和工具名 `read`，那时参数还是空字符串，工具尚未执行。沿同一个 ID 在三个位置查找：

| 时刻 | 去哪一层找 | 用哪一个字段核对 |
| --- | --- | --- |
| 服务端发来工具请求 | 第一轮 HTTP 响应的工具增量 | `choices[0].delta.tool_calls[0].id` |
| Pi 执行本地工具 | CLI 的 `tool_execution_start`、`tool_execution_end`、随后 `role: "toolResult"` 的消息 | `toolCallId` |
| Pi 送回结果 | 第二轮 HTTP 请求中最后一条 `role: "tool"` 消息 | `tool_call_id` |

三个位置记录的是同一个值。工具根据 `path` 去读磁盘，通过 `isError` 报告执行状态。这次 `isError` 是 `false`。服务端内部究竟由哪段代码生成 ID，客户端记录看不到。第 2 章会把含 ID 的那一片和后续六片参数逐一对上。

## 从调用 ID 追到真正的文件读取

回到第一次响应末尾。Pi 从服务端的参数片段拼出 `{"path":"README.md","offset":13,"limit":3}`。这三个字段接下来经过三个位置：

1. **按名称找工具。** `prepareToolCall` 在本轮已启用的工具里查找 `read`，校验参数。找不到名称或校验失败时会生成错误结果，执行函数不会收到调用。
2. **按参数读文件。** `read` 用工作目录解析 `README.md`，把文件字节按 UTF-8 解码，再按换行符切分。`offset: 13` 是人读的行号，在代码的数组里对应下标 12。`limit: 3` 让这一次只选择第 13、14、15 行。
3. **保留来源。** `createToolResultMessage` 从原调用取出 `id`、`name`，给结果加上 `content`、`isError`。同一轮即使两次调用都叫 `read`，也能用不同的 ID 找回各自的结果。

@pi packages/agent/src/agent-loop.ts#L725-L738

@pi packages/coding-agent/src/core/tools/read.ts#L151-L174

@pi packages/agent/src/agent-loop.ts#createToolResultMessage

## 回答里的哪些字能追到文件原文？

固定版本 README 的第 13 行是标题 `# Pi`，第 14 行是空行，第 15 行写着 “Pi is a minimal, extensible agent harness that you can make your own.”。第二次请求里的工具结果逐行保留了这三行。模型最终回答中的“极简”“可扩展”“可以自行定制”，可以分别回到 `minimal`、`extensible`、`make your own`。这一次请求索取的是项目定位；工具结果里没有架构、支持的厂商或性能指标。[对照 Pi v1.5.0 README 第 13–15 行](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/README.md#L13-L15)

工具结果的末尾还有 `[192 more lines in file. Use offset=16 to continue.]`。把它和上游 README 对照，就会发现这行是 Pi 的 `read` 在返回时追加的续读提示。`13 + 3 = 16` 给出下一次应传的起始行。模型这次已有足够的材料，在第二轮以 `stop` 结束。第 5 章沿 `read.ts` 解释续读提示怎样计算。

## 常见问题

::: interview 第一次只执行一个工具，第二次请求为什么多了两条消息？
助手提出调用是一条 assistant 消息，Pi 执行后回填内容是另一条 tool 消息。第二次请求把这两条都带上，模型就能从调用 ID 知道 README 的三行文字对应哪个问题。
:::

::: interview 为什么第二轮还要发送用户原来的问题？
在这次 Chat Completions 记录里，请求携带当前对话。孤立的 README 内容没有说明用户想知道什么，而孤立的工具结果也缺少前面的调用。把问题、助手的工具请求和工具结果放在一起，服务端才有回答所需的上下文。
:::

::: interview 一次运行和一轮请求有什么区别？
一次运行从收到用户问题开始，可能跨多轮模型请求。这个记录里有两次请求，第一轮请求读文件，第二轮利用结果回答。一轮何时结束取决于本次模型响应；整次运行何时结束还取决于工具结果、宿主决策和待处理消息。
:::
