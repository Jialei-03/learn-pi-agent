---
motto: Pi 的循环读一种消息格式，模型适配器负责线上格式。
learn:
  - 分清 Pi 内部消息和发给供应商的 HTTP 请求
  - 跟踪流式事件、工具参数和停止原因
  - 用 Pi CLI 调用 MiniMax-M3.1-Flash 的实录理解 index、id 和结束标志
prereq: 第 1 章
time: 50 分钟
---

## 为什么需要一个内部格式

第 1 章的循环读的是助手消息里的 `toolCall` 块，写的是 `toolResult` 消息。这些是 **Pi 自己的格式**，不是任何一家服务商的格式。现在想一想：OpenAI 的回复里是 `tool_calls`、工具结果是 `role: "tool"`；Anthropic 的回复里是 `tool_use` 块、工具结果是 user 消息里的 `tool_result` 块。如果循环直接说某一家的话，想支持另一家就得几乎每一行都改。

Pi 让循环读取统一的内部格式，再按目标 API 选择适配器。不同服务商如果提供兼容接口，可以共用同一种适配器。

```mermaid
flowchart TD
  P["Pi 的一次工具调用：ToolCall"] --> O["openai-completions"]
  P --> A["anthropic-messages"]
  O --> OC["assistant.tool_calls：function.arguments 保存 JSON 文本"]
  A --> AC["assistant.content：tool_use.input 保存参数对象"]
  OR["role 为 tool，tool_call_id 对应请求"] --> O
  AR["user 的 tool_result 块，tool_use_id 对应请求"] --> A
```

Pi 的内部格式有三处刻意的设计：

- 内容是**块的数组**：文字、思考、工具调用并列放在 `content` 里，一条回复可以同时有几种。
- 工具参数 `arguments` 是**对象**，不是 JSON 字符串。解析的麻烦留在适配器里，循环按对象读取参数；解析失败时 `argumentsError` 会使校验失败。
- 停止原因是**归一化**过的几个词，原始值另存在 `rawStopReason` 里，方便调试。

先看文字、思考（可带签名）、工具调用这三种内容块。向下读到 `Usage` 时，留意它的位置：`AssistantMessage` 把用量放在与 `content` 同级的 `usage` 字段。

@pi packages/ai/src/types.ts#L416-L488 collapse=true

再看停止原因和消息的种类：

@pi packages/ai/src/types.ts#L489-L489

@pi packages/ai/src/types.ts#L659-L659

模型的描述对象记录供应商、协议与模型 ID。调用模型的流式函数接收模型描述和上下文，返回一条**事件流**（最后那条助手消息可以用 `.result()` 取出）。这个函数有一份契约，写在类型旁边的注释里：

@pi packages/ai/src/types.ts#L388-L403

注意最后两条：**一旦返回了流，请求、模型、运行时的失败都要编码在流里**，错误结束必须产出一条 `stopReason` 为 `error` 或 `aborted` 的助手消息。本章后面会专门讲为什么。

## 同一次读文件在两种协议里怎样表达

下面按 Pi 的序列化源码整理。以“读取 README，得到一段文本”为例，不同 API 需要把同一件事放在不同的字段里。

| 数据 | Anthropic Messages | OpenAI Chat Completions 格式 |
| --- | --- | --- |
| 初始系统提示 | 请求顶层的 `system` | Pi 按目标配置选择 `system` 或 `developer` 角色 |
| 工具参数说明 | `tools[].input_schema` | `tools[].function.parameters` |
| 助手想调用工具 | `content` 数组中的 `tool_use`，`input` 是对象 | `tool_calls` 数组中的函数调用，`arguments` 是 JSON 字符串 |
| 返回工具结果 | user 内容中的 `tool_result`，用 `tool_use_id` 配对 | 一项调用对应一条 `role: "tool"` 消息，用 `tool_call_id` 配对 |
| 工具失败 | 结果块可带 `is_error` | 工具消息没有对应的标准布尔字段，错误信息随结果内容传递 |

以默认函数工具为例，向 OpenAI 兼容接口发送历史时，要把 Pi 内部参数对象编码为 JSON 字符串。这一步可以对照 Python 的 `json.dumps(args)`。Pi 在 OpenAI 适配器里生成函数调用，稍后再把结果里的同一个 ID 放回工具消息。

@pi packages/ai/src/api/openai-completions.ts#L1350-L1379

@pi packages/ai/src/api/openai-completions.ts#L1400-L1423

Anthropic 适配器还要聚合同一批里相邻的工具结果，作为紧接着助手调用的一条 user 消息发送。

@pi packages/ai/src/api/anthropic-messages.ts#L1497-L1521

## SSE 把一条回复分成可陆续接收的事件

SSE 是 Server-Sent Events。这里是客户端发起一次 HTTP 请求，服务端在同一个响应里陆续发送文本事件。`data:` 后面装事件数据，空行标记一个事件的结束。一次网络读取到的字节、一条 SSE 事件、一条完整的助手回复，是三个不同的单位。

### 字节流怎样变成事件

解码 SSE 有一个容易忽略的坑：**网络包的边界和行的边界毫无关系。** 一次 `read` 可能只拿到半行，也可能一次拿到好几个事件，甚至把一个中文字符（UTF-8 编码 3 个字节）切成两半。Pi 的解码器是一个异步生成器：

@pi packages/ai/src/api/anthropic-messages.ts#iterateSseMessages collapse=true

读法：`reader.read()` 拿到一块字节，`decoder.decode(value, { stream: true })` 解码（`stream: true` 让它把被切开的字符前半截留到下一块），拼进 `buffer`；`consumeLine` 只在遇到换行时才切出完整的一行，剩下的留给下一轮；一行一行喂给 `decodeSseLine`，空行把攒好的 `event` 和 `data` 合成一个事件 `yield` 出去。每次循环开头还检查 `signal`，取消时立刻抛出。

### Anthropic 怎样拼出一个工具调用

对照 `anthropic-messages.ts` 的事件分支，可以沿单个工具块读下图。右列的每一步都是这版 Pi 在内存里所做的动作。这条路径说明 Anthropic 协议的实现；本章稍后那份 MiniMax 运行实际走的是 OpenAI 兼容适配器。

```mermaid
sequenceDiagram
  participant S as Anthropic SSE 事件
  participant P as Pi 的 anthropic-messages
  S->>P: content_block_start（tool_use）
  Note right of P: 记住块编号，建立工具调用对象
  S->>P: content_block_delta（input_json_delta）
  Note right of P: 累加 partial_json，更新预览
  S->>P: content_block_stop
  Note right of P: 最终解析参数，关闭这个块
  S->>P: message_delta（stop_reason）
  S->>P: message_stop
  Note right of P: 复核结束标志，交还完整助手消息
```

Pi 的适配器按服务端给的 `index` 登记“正在生成的块”（`openBlocks`），收到增量就拼接，收到 `content_block_stop` 再做最终解析。工具调用块的三个阶段在代码里是这样的：

@pi packages/ai/src/api/anthropic-messages.ts#L756-L772

@pi packages/ai/src/api/anthropic-messages.ts#L793-L803

@pi packages/ai/src/api/anthropic-messages.ts#L809-L835 collapse=true

在 `content_block_start` 建一个正在组装的工具块，随后用 `index` 把 `input_json_delta` 路由到对应的工具。收到 `content_block_stop` 可以完成该块的参数解析。Pi 的循环还会等到**整条助手回复**结束，并检查停止原因，之后才进入工具执行。

### OpenAI 兼容格式怎样区分两个同时生成的调用

@pi packages/ai/src/api/openai-completions.ts#L485-L530 collapse=true

`toolCallBlocksByIndex.get(streamIndex)` 相当于 Python 用字典按编号取对象。Pi 优先按这条回复内的 `index` 找正在拼接的块，必要时按已经知道的 `id` 查找。首次遇到一个调用就建立记录，后续把参数文本累加进去。`index` 用于这一次流内组装，`id` 还要带入后续请求以关联工具结果。

### 实录：一个 read 调用为什么占了七个数据块？

第 1 章里，Pi 通过配置的 HTTPS 网关请求 `MiniMax-M3.1-Flash`。这次两轮 HTTP 响应的 `Content-Type` 都是 `text/event-stream`。公开记录保留了从 SSE `data:` 解出的选定字段，并把末尾的 `[DONE]` 单独记录。下表从同一份记录读出；块号从每次请求的第一个 JSON 数据块算起。[查看请求体、响应字段和 Pi 事件](https://github.com/Jialei-03/learn-pi-agent/blob/main/labs/ch01/recorded/pi-minimax-read.json)

@record node labs/ch01/pi-evidence.mjs wire

第一轮收到 15 个 JSON 块。第 7 个首次出现工具调用：`index: 0`、ID、名称 `read` 都有了，`arguments` 还是空字符串。第 8 个只送来一个左花括号，第 9 个才拼到 `README.md`，直到第 13 个右花括号到达，才得到完整的 `{"path":"README.md","offset":13,"limit":3}`。这七片都指向 `index: 0`，因此应当追加到同一个调用。后面几片省略了 ID 和名称，适配器沿用已登记的值。

第 14 个块的 `finish_reason` 为 `tool_calls`，第 15 个块报告用量，再往后有 `[DONE]`。第二次请求收到 33 个 JSON 块，第 32 个给出 `stop`，第 33 个报告用量。这里可以回答三个不同的问题：`index` 把这一条流里的参数片段对上，`id` 把跨请求的工具结果对上，`finish_reason` 让 Pi 判断整条回复如何结束。

## 为什么预览能显示，工具还不能执行

看上面的第 9 个块。此时 Pi 累积的文本是 `{"path":"README.md`，连路径字符串的闭引号都还没到，后面两个数字字段也没有传来。界面可以显示已经收到的路径字符，文件工具要等完整回复结束、通过停止原因检查和参数校验，才会真正读文件。只看屏幕上已经显示了 README，无法据此断言文件已经打开。

Pi 的最终解析函数对三种情况有不同处理。空白参数文本返回空对象，缺失必填字段仍由工具 schema 检查；非空文本会尝试完整解析，包括修正常见的字符串转义错误；若语法仍有错，或者顶层是数组、字符串或 null，结果会带 `argumentsError`，工具校验时会拒绝执行。Python 里即使 `json.loads` 成功，解出的对象也完全可能是列表，这正是额外检查顶层类型的原因。

@pi packages/ai/src/utils/json-parse.ts#parseToolCallArguments

## 停止原因：把各家的说法翻译成几个词

下表是这两种协议常见的完成状态。类型里还有流尚未结束时的 `pending` 和延迟处理请求的 `deferred`。

| 归一化 | Anthropic | OpenAI | 循环应该怎么做（第 3 章） |
| --- | --- | --- | --- |
| `stop` | `end_turn`、`stop_sequence`、`pause_turn` | `stop` | 本次回复正常结束；运行是否结束还要看宿主与队列 |
| `toolUse` | `tool_use` | `tool_calls` | 执行工具，带着结果再请求一次 |
| `length` | `max_tokens` | `length` | 输出被截断：文字可以保留，**工具调用一个都不能执行** |
| `error` | `refusal`、未知值 | `content_filter`、未知值 | 结束运行，把原因告诉用户 |
| `aborted` | （本地取消） | （本地取消） | 用户取消，结束运行 |

把未知值当成 `stop` 是最省事的写法，也是最危险的：如果新原因的含义其实是“被截断了”，你的 Agent 就会在不知不觉中执行半截参数。Pi 的两个适配器给出了两种不同的“不猜”。Anthropic 适配器遇到未知值直接抛出异常：

@pi packages/ai/src/api/anthropic-messages.ts#mapStopReason

OpenAI 兼容适配器面对的服务商五花八门，它选择把未知值映射为错误，同时把原始值写进错误信息：

@pi packages/ai/src/api/openai-completions.ts#mapStopReason

## 响应体读完，怎样判断这条回复完整

连接提前正常关闭时，读字节的循环也会结束。Pi 在 Anthropic 适配器里记录看到的消息边界，并检查停止原因。在 OpenAI 兼容适配器里，检查还取决于提供商是否承诺返回 `finish_reason`。

@pi packages/ai/src/api/anthropic-messages.ts#L890-L922

@pi packages/ai/src/api/openai-completions.ts#L671-L702

对声明支持结束原因的服务商，读到末尾仍然缺这个字段会进入失败路径。对明确声明不支持它的兼容端点，适配器会根据是否存在工具块推断 `toolUse` 或 `stop`。如果失败发生在流已经创建之后，`catch` 把它写成 `stopReason: "error"` 或 `"aborted"`，发出错误事件。已收到的部分内容可以保留下来供界面或日志展示。

## `cache_control` 中的 ephemeral 是什么意思？

在 Anthropic 适配器里，`{ type: "ephemeral" }` 是发给服务端的临时提示缓存标记。服务端可以复用这一段之前的提示前缀，下一次继续对话时客户端仍然要提供上下文。`getCacheControl` 在禁用缓存时直接返回；请求长保留且目标支持时，才额外带上 `ttl: "1h"`。这里控制的是服务商的缓存行为，Pi 本地会话存多久由第 7 章的会话管理器决定。

@pi packages/ai/src/api/anthropic-messages.ts#L85-L99

## 从网络字段回到 Pi 进程里的消息

同一份记录有两个入口。`requests[0].response.chunks` 属于 HTTP 协议，`events` 属于 Pi 进程。按一次 `read` 对齐它们，能看到适配器做了哪些转换。

| 观察位置 | 这次实际出现的字段 | 谁负责下一步 |
| --- | --- | --- |
| 首次响应第 7 至 13 块 | `delta.tool_calls` 的 ID、名称和参数字符串片段 | OpenAI 兼容适配器合并同一个 `index`，解析参数 |
| 首条助手的 `message_end` 事件 | `toolCall` 的 ID、`name: "read"` 和参数对象，`stopReason: "toolUse"` | 循环找已启用的 `read` 并执行 |
| `tool_execution_end` 及工具结果的 `message_end` | 同一个 `toolCallId` 与文件文字，`isError: false` | 循环把工具结果放入上下文 |
| 第二次出站 HTTP 请求 | 历史中助手的 `tool_calls[].function.arguments` 又是字符串，随后 `role: "tool"` 带 `tool_call_id` 和正文 | 接口把整段历史作为下一轮输入 |

有两个 ID 容易认错。第一个响应块顶层的 `id` 是 `075e3b027830c84a62454ae1546a85af`，标识这次流式回复；从第 7 个块起，`delta.tool_calls[0].id` 是 `call_01a232b74bde721796ad2c95`，标识回复里提出的那次工具调用。去第二次 HTTP 请求找 `tool_call_id`，会匹配到后一个值。这是区分“哪条回复”和“回复中的哪项动作”的直接办法。

## 第二次请求带了 1109 个输入 token，Pi 为什么显示 input 为 100？

第二轮回复最后一个 JSON 块报告 `prompt_tokens: 1109` 和 `prompt_tokens_details.cached_tokens: 1009`。缓存命中数已经包含在输入总数里。Pi 将普通输入、缓存读取和缓存写入分栏展示，第二条助手 `message_end` 的 `usage` 因此记录 `input: 100`、`cacheRead: 1009`、`cacheWrite: 0`。可以把 HTTP 用量和同一轮的 CLI 事件放在一起核对。

@pi packages/ai/src/api/openai-completions.ts#L1521-L1524

`a?.b ?? c` 可以按两步读。先取出对象 `a` 的字段 `b`，对象缺失时得到 `undefined`。只有当左边是 `undefined` 或 `null` 时才采用右边的 `c`，数值 0 也会被保留。Pi 用这个写法依次寻找几个兼容端点用来报告缓存命中的字段。

@pi packages/ai/src/api/openai-completions.ts#L1537-L1547

| 请求 | API 输入总量 | API 输出总量 | Pi 普通输入 | Pi 缓存读取 | Pi 缓存写入 | Pi 推理 | Pi 输出 | Pi 合计 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 第一次 | 1009 | 54 | 881 | 128 | 0 | 0 | 54 | 1063 |
| 第二次 | 1109 | 111 | 100 | 1009 | 0 | 46 | 111 | 1220 |

以第二行为例，普通输入是 `1109 − 1009 = 100`。API 的 111 个输出 token 里已经包含 46 个推理 token。Pi 将 46 单列供查看，总数是 `100 + 1009 + 0 + 111 = 1220`。把 46 再加一次就重复计数了。这份记录可以核对服务端上报的 token 及 Pi 如何换算；要计算实际费用，还需要当次账户适用的价格和账单。

## 常见问题

::: interview 模型循环读到的是字符串还是对象？
对于函数调用，OpenAI 兼容的线上参数通常是 JSON 字符串。Pi 适配器在完成调用块时解析参数，循环读到内部 toolCall 的 arguments 对象。工具参数无法完整解析时还会留下解析错误，后面的校验可以据此拒绝执行。
:::

::: interview 一次 SSE 事件就是一次模型调用吗？
一次模型请求的 HTTP 响应里可以有许多 SSE 事件。事件描述生成过程中的小变化，一条完整助手回复可以含文字、思考和多个工具请求。工具结果会进入另一次请求。
:::

::: interview 未知的停止原因会发生什么？
这版 Anthropic 适配器对未知停止原因抛出错误，OpenAI 兼容适配器映射成 error 并保留说明。流已经创建后，两条适配路径都可以用错误事件结束，循环据此停止。
:::

::: interview 为什么流式返回了工具 ID 还要等？
ID 只能标识调用，后续数据才给出完整参数和结束原因。收到有效的 ID 既不能证明文件已经读过，也不能证明本轮最终允许执行工具。
:::
