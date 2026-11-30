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

### 看一次真实 API 调用

下面是 **2026-11-05 用 mox（本次录制使用的客户端）调用 MiniMax-M3.1-Flash** 的记录。工具在本地真实执行，API 回复和工具结果保存在 `labs/ch01/recorded/first-run.json`。这次录制使用教学目录 Mox Notes，路径和用户名已脱敏。用这份记录核对 API 的线上字段，Pi 内部的变量名则看本章的源码。

在记录里先找 `system` 和 `prompt`，能读到第一次发给模型的系统指令和用户原话。再看 `messages` 中相邻的助手消息和工具消息，把 `tool_calls[].id` 和 `tool_call_id` 对起来，就知道那段文件内容回答了哪次调用。[查看这次运行的 JSON 记录](https://github.com/Jialei-03/learn-pi-agent/blob/6b6f674f780077ce49e85fb0dc634a007d9757fb/labs/ch01/recorded/first-run.json)

@record node labs/ch01/show-real.ts | md

第一轮的 `messages` 有两条。用户消息就是“这个项目是做什么的？”。下面是录制里的系统提示词，`/work/project` 为脱敏路径。

> 你是一个编程助手，可以用工具查看和修改工作目录里的文件。工作目录是 /work/project。回答要简短。

在这次 Chat Completions 请求中，工具定义通过请求体的 `tools` 字段传入。Pi 有自己的内部消息格式，可以用系统消息里的 `toolsAdded` 记录工具变化，再由适配器组装厂商需要的请求。第 2 章讲格式转换，第 6 章讲 Pi 如何装配系统提示。

点开回放的第 1 次请求，看系统提示和用户问题。再点第一次模型回复，可以看到同一条回复同时包含文字、`ls` 和 `find` 两个工具调用。下一次请求带 5 条消息：原来的 2 条、1 条助手回复，以及 2 条工具结果。回放中的请求字段根据脱敏记录整理，记录保存了消息和结束原因等字段。

@trace node labs/ch01/trace-real.ts

### 工具调用的 id 从哪里来？

**这次 MiniMax 调用中，ID 是 API 返回给客户端的。** 在这次录制里，MiniMax 的第二次回复返回了一个 `read` 调用。下面只摘出用来核对配对的字段，ID 保留原样。

| 方向 | 记录里的字段 | 原始值 |
| --- | --- | --- |
| MiniMax API → mox | 助手回复的 `tool_calls[].id`，工具为 `read`，参数为 `{"path":"README.md"}` | `call_01a1aae593b9740b8e9d5c39` |
| mox → MiniMax API | 下一次请求里 `role: "tool"` 消息的 `tool_call_id` | `call_01a1aae593b9740b8e9d5c39` |

mox 收到调用后执行 `read`，再带着同一个 ID 回传结果。Pi 的内部类型把请求字段叫 `toolCall.id`，把结果字段叫 `toolCallId`。适配器负责把它们转换成服务商要求的字段名。ID 用来配对，执行是否成功要看实际结果，例如 Pi 内部工具结果的 `isError`。

记录能确认 **API 返回了这个 ID**。服务端内部由哪个组件生成它，单凭响应无法判断。第 2 章还展示了 MiniMax 的流式响应，能看到 ID 在哪一段返回。

## 从调用 ID 追到真正的文件读取

第 2 次回复里的 `read` 请求能说明 API 交给客户端哪些数据。回到 Pi，沿着同一类请求，在源码中可以追到三个实际动作：

1. **找到函数。** `prepareToolCall` 按调用中的工具名查找当前已启用的工具，校验参数。工具不存在时，这一步直接给出错误结果。
2. **取得内容。** `read` 用当前工作目录解析路径，检查文件是否可读。对于文本文件，读取字节、按 UTF-8 解码，按行选择并截断。第 5 章会细读这个分支。
3. **把内容与请求配对。** `createToolResultMessage` 从刚才的调用对象取出 `id` 和 `name`，再从执行结果中取出 `content` 和错误标志。同一个 ID 跨过了服务端响应、本地执行和下一次模型请求。

@pi packages/agent/src/agent-loop.ts#L725-L738

@pi packages/coding-agent/src/core/tools/read.ts#L151-L174

@pi packages/agent/src/agent-loop.ts#createToolResultMessage

如果文件路径错了，读文件会失败，模型下一轮看到的是带错误标志的结果。正常读到文件时，模型可以继续请求其他工具，也可以给出文字回答。宿主叫停、模型响应中断和输出截断分别走其他分支，见第 3 章。

## 为什么模型最后说“目前只是个骨架”？

第 2 次请求读到了 README，里面说可以用 `mox add` 记笔记，用 `mox search` 搜索。如果此时就回答“这个项目能存储和检索笔记”，说出的只是文档承诺。再看回放最后三次请求，能找到模型改变说法的依据。

| 哪次请求 | 模型拿到或索取了什么 | 这一步能说明什么 |
| --- | --- | --- |
| 第 3 次 | 收到 README 内容和 `src/` 的文件名，要求读取 `src/cli.ts` | 知道入口可能在哪里，接下来才会看到实现 |
| 第 4 次 | 收到四行 CLI 源码，要求列出根目录并查看 `package.json` | 可以判断两个子命令执行什么，还需要核对 README 中的安装说法 |
| 第 5 次 | 收到根目录清单和 `no package.json`，给出最终答复 | 可以同时说明项目的用途、已实现的功能和这个目录缺少的安装配置 |

下面是第 3 次请求所读的文件。只有四行，已经足以回答“输入的笔记去了哪里”。

@code labs/fixtures/mox-project/src/cli.ts#L1-L4

以参数 `add 买 牛奶` 为例。`process.argv.slice(2)` 跳过 Node 和脚本路径，留下三个字符串。`[command, ...rest]` 把第一个取出来，余下的放进数组；熟悉 Python 的话，对应这次输入下的 `command, *rest = sys.argv[1:]`。下一行只把余下的词用空格拼成“买 牛奶”，然后把“已记录：买 牛奶”打印到终端。这里没有写文件或数据库的调用。根据这四行，可以具体指出当前入口实现了参数解析和回显。

第 4 次调用还有一个容易看错的细节。工具输出最后一行是 `[退出码 0]`，但命令用了 `cat package.json 2>/dev/null || echo "no package.json"`。如果 `cat` 失败，shell 会改为执行右边的 `echo`；它打印成功，整段命令也可以返回 0。这次根目录清单里只有 README 和 src 两项项目内容，随后确实出现了 `no package.json`。最终回答据此判断**这份本地项目**缺少声明命令入口所用的包清单。要判断同名包在 npm 上是否存在，还需要查询注册表；这次调用只查看了本地目录。

## 常见问题

::: interview 为什么用了两个工具，却只多一条助手消息？
两个调用可以并排放在同一条助手回复中。程序把这条回复加入历史，再给每项调用各加一份工具结果，所以是 1 条助手消息加 2 条工具结果。
:::

::: interview 为什么第二轮还要发送用户原来的问题？
在这次 Chat Completions 记录里，请求携带当前对话。孤立的 README 内容没有说明用户想知道什么，而孤立的工具结果也缺少前面的调用。把问题、助手的工具请求和工具结果放在一起，服务端才有回答所需的上下文。
:::

::: interview 一次运行和一轮请求有什么区别？
一次运行从收到用户问题开始，可能跨多轮模型请求。这个记录里有 5 次请求。一轮何时结束取决于本次模型响应；整次运行何时结束还取决于工具结果、宿主决策和待处理消息。
:::
