---
motto: Pi 的循环读一种消息格式，模型适配器负责线上格式。
learn:
  - 分清 Pi 内部消息和发给供应商的 HTTP 请求
  - 跟踪流式事件、工具参数和停止原因
  - 用两份 MiniMax-M3.1-Flash 真实记录理解 index、id 和结束标志
prereq: 第 1 章
time: 50 分钟
---

## 为什么需要一个内部格式

第 1 章的循环读的是助手消息里的 `toolCall` 块，写的是 `toolResult` 消息。这些是 **Pi 自己的格式**，不是任何一家服务商的格式。现在想一想：OpenAI 的回复里是 `tool_calls`、工具结果是 `role: "tool"`；Anthropic 的回复里是 `tool_use` 块、工具结果是 user 消息里的 `tool_result` 块。如果循环直接说某一家的话，想支持另一家就得几乎每一行都改。

Pi 让循环读取统一的内部格式，再按目标 API 选择适配器。不同服务商如果提供兼容接口，可以共用同一种适配器。

@figure assets/course/ch02-adapters.png 适配器把线上格式转为 Pi 的统一消息，兼容同一协议的服务商可以共用适配器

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

下面的图用简短的示意文字展示事件先后。框里的路径用来说明解析过程，真实响应数据在下一节的 MiniMax 记录中。

<figure class="diagram">
<svg viewBox="0 0 720 360" role="img" aria-label="Anthropic 流式事件如何组装成一条消息">
<defs><marker id="a2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--faint)"/></marker></defs>
<text x="16" y="20" font-size="11.5" font-weight="600" fill="var(--faint)">到达的 SSE 事件（按时间）</text>
<text x="404" y="20" font-size="11.5" font-weight="600" fill="var(--faint)">Pi 的适配器手里的 AssistantMessage</text>
<g font-size="11.5" class="mono" fill="var(--ink-2)">
<text x="16" y="48">message_start</text>
<text x="16" y="74">content_block_start #0 text</text>
<text x="16" y="100">  text_delta "我先看看"</text>
<text x="16" y="126">  text_delta "入口文件。"</text>
<text x="16" y="152">content_block_stop  #0</text>
<text x="16" y="178">content_block_start #1 tool_use</text>
<text x="16" y="204">  input_json_delta '{"pa'</text>
<text x="16" y="230">  input_json_delta 'th": "src/'</text>
<text x="16" y="256">  input_json_delta 'cli.ts"}'</text>
<text x="16" y="282" fill="var(--accent-ink)" font-weight="600">content_block_stop  #1</text>
<text x="16" y="308">message_delta stop_reason=tool_use</text>
<text x="16" y="334">message_stop</text>
</g>
<rect x="404" y="34" width="300" height="312" rx="12" fill="var(--bg-soft)"/>
<g font-size="12">
<text x="420" y="60" fill="var(--muted)" class="mono">content[0]  text</text>
<rect x="420" y="70" width="268" height="58" rx="8" fill="var(--bg)" stroke="var(--line-2)"/>
<text x="432" y="92" fill="var(--faint)" class="mono">"我先看看"</text>
<text x="432" y="116" fill="var(--ink)" class="mono">"我先看看入口文件。"</text>
<text x="420" y="158" fill="var(--muted)" class="mono">content[1]  toolCall read_file</text>
<rect x="420" y="168" width="268" height="100" rx="8" fill="var(--bg)" stroke="var(--line-2)"/>
<text x="432" y="190" fill="var(--faint)" class="mono">预览 {}</text>
<text x="432" y="214" fill="var(--faint)" class="mono">预览 {"path":"src/"}</text>
<text x="432" y="238" fill="var(--faint)" class="mono">预览 {"path":"src/cli.ts"}</text>
<text x="600" y="214" fill="var(--faint)" font-size="11">只能显示</text>
<rect x="420" y="276" width="268" height="30" rx="8" fill="var(--accent-soft)" stroke="var(--accent)"/>
<text x="432" y="296" fill="var(--accent-ink)" class="mono" font-weight="600">arguments {"path":"src/cli.ts"}</text>
<text x="420" y="334" fill="var(--muted)" class="mono">stopReason  <tspan fill="var(--faint)">pending →</tspan> <tspan fill="var(--ink)">toolUse</tspan></text>
</g>
<g stroke="var(--faint)" stroke-width="1" fill="none" marker-end="url(#a2)" stroke-dasharray="3 3">
<path d="M250 112H416"/><path d="M262 230H416"/><path d="M200 330H412"/>
</g>
<path d="M200 278H416" stroke="var(--accent)" stroke-width="1.4" fill="none" marker-end="url(#a2)"/>
<text x="250" y="270" font-size="11" fill="var(--accent-ink)">块结束，最终解析参数</text>
</svg>
<figcaption>同一条回复，左边是网络上陆续到达的事件，右边是适配器逐步拼出的消息。灰色的预览只用于界面显示。</figcaption>
</figure>

Pi 的适配器按服务端给的 `index` 登记“正在生成的块”（`openBlocks`），收到增量就拼接，收到 `content_block_stop` 再做最终解析。工具调用块的三个阶段在代码里是这样的：

@pi packages/ai/src/api/anthropic-messages.ts#L756-L772

@pi packages/ai/src/api/anthropic-messages.ts#L793-L803

@pi packages/ai/src/api/anthropic-messages.ts#L809-L835 collapse=true

在 `content_block_start` 建一个正在组装的工具块，随后用 `index` 把 `input_json_delta` 路由到对应的工具。收到 `content_block_stop` 可以完成该块的参数解析。Pi 的循环还会等到**整条助手回复**结束，并检查停止原因，之后才进入工具执行。

### OpenAI 兼容格式怎样区分两个同时生成的调用

@pi packages/ai/src/api/openai-completions.ts#L485-L530 collapse=true

`toolCallBlocksByIndex.get(streamIndex)` 相当于 Python 用字典按编号取对象。Pi 优先按这条回复内的 `index` 找正在拼接的块，必要时按已经知道的 `id` 查找。首次遇到一个调用就建立记录，后续把参数文本累加进去。`index` 用于这一次流内组装，`id` 还要带入后续请求以关联工具结果。

### 一份真实的流式响应

课程保存了 2026-11-05 用 mox 客户端从 MiniMax-M3.1-Flash 收到的响应体字节。统计发生在本地，页面展示的是这份已有文件里的字段。

想看服务端发来的文字长什么样，可以直接打开响应体，找以 `data:` 开头的行。再打开两次请求的 JSON，就能看到客户端怎样把工具结果放进下一轮请求。两份材料分别采集，调用 ID 只在各自的记录里配对。[流式响应原文](https://github.com/Jialei-03/learn-pi-agent/blob/6b6f674f780077ce49e85fb0dc634a007d9757fb/labs/ch02/recorded/minimax-m31-flash-stream.sse) · [两次请求的脱敏记录](https://github.com/Jialei-03/learn-pi-agent/blob/6b6f674f780077ce49e85fb0dc634a007d9757fb/labs/ch02/recorded/minimax-m31-flash-2026-11-05.json)

@record node labs/ch02/inspect-recorded.ts | md

这份响应的两个工具调用各占一块，参数一次就给全了，还有 23 个块承载 `reasoning_content`。协议允许参数分片，具体到这次回复可以直接从文件核对它怎样到达。没有用量块时也不能只凭字节数推算服务商计费。

## 为什么预览能显示，工具还不能执行

假设某个工具参数应是 `{"path":"src/cli.ts"}`，目前只收到 `{"path":"src/cl`。界面显示“正在读取 src/cl…”很合理，文件系统此时却还不知道目标是哪个文件。即使容错解析可以生成一份临时对象，循环也要等完整回复，并排除截断、取消和响应失败。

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

## 第二份真实记录：从 API 请求到工具结果回传

这份脱敏记录来自 2026-11-05 的两次实际 API 请求。客户端是独立 Python 脚本，目标是 MiniMax 的 OpenAI 兼容端点。它在临时目录创建一份公开 README，收到第一轮模型回复里的 `read_file` 调用后打开文件，再把工具结果连同原来的消息一起发出，形成第二次请求。下面的代码框读取保存在仓库的字段，不涉及新的联网调用。

@record node labs/ch02/show-minimax-record.mjs --markdown | md

顺着一个调用读：第一轮的增量给出调用 ID 和函数名，再给出参数；程序确认路径后读取 README；第二轮发送原来的助手消息和一条工具消息，里面的 `tool_call_id` 与第一次返回的 ID 相同。第二轮回答里出现的内容可以和文件原文核对。

这一份记录只保留选定字段，第一轮没有返回非空的 `reasoning_content`。前一份响应体却带这个字段。它们是两个独立的请求场景，既能说明同一端点的返回形状会变化，也能说明为什么代码要处理可选字段。

## 457 个输入 token，为什么 Pi 的 input 只算 1 个？

打开上一节脱敏记录的 `first_response.usage`。MiniMax 报告 `prompt_tokens: 457`，其中 `prompt_tokens_details.cached_tokens: 456`。前一个数是输入总量，后一个数是其中命中缓存的部分。如果界面直接把两者相加，这 456 个 token 就会被算两遍。

Pi 的 OpenAI 兼容适配器用 `parseChunkUsage` 把厂商计数转换成内部的 `usage`。先看它从哪里找缓存命中数。

@pi packages/ai/src/api/openai-completions.ts#L1521-L1524

读 `a?.b ?? c` 时可以分两步。对象 `a` 存在时才去取 `b`；取到的值是 `undefined` 或 `null` 才继续找 `c`。如果厂商明确返回了数字 0，Pi 就采用 0。理解了这一点，整条长表达式就读得通了：几家兼容端点把同一个计数放在不同字段，先取有值的那个，全部缺失就按 0 处理。

@pi packages/ai/src/api/openai-completions.ts#L1537-L1547

下面把 Python 客户端保存的两次真实响应按这段 Pi 源码逐项换算。表中前两列是 API 原值，其余是依源码推得的 Pi 字段；计量单位都是 token。

| 请求 | API 输入总量 | API 输出总量 | Pi 普通输入 input | 缓存读取 cacheRead | 缓存写入 cacheWrite | 推理 reasoning | Pi 输出 output | Pi 合计 totalTokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 第一次 | 457 | 37 | 1 | 456 | 0 | 0 | 37 | 494 |
| 第二次 | 516 | 83 | 54 | 462 | 0 | 5 | 83 | 599 |

第一行的 `input` 来自 `457 − 456 − 0 = 1`。两次响应都没有提供缓存写入字段，适配器在这一栏记 0。第二行还有一处值得留意：API 的 83 个输出 token 里已经包含 5 个推理 token。Pi 单独保留 5 供查看，总量按 `54 + 462 + 0 + 83 = 599` 计算。以后看一条消息的用量，先对齐“总量”和“其中多少”这两个口径，再比较不同界面上的数字。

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
