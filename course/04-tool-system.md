---
motto: 模型提供调用意图，Pi 决定参数是否可用、工具是否执行以及如何交回结果。
learn:
  - 看懂一个工具分别对模型、程序和界面公开哪些字段
  - 跟踪 read 请求从参数校验到生成结果消息
  - 读懂并行执行与按调用顺序返回的区别
prereq: 第 3 章
time: 45 分钟
---

第 3 章里，`executeToolCalls` 接住了模型的请求。以“读 README 的前 20 行”为例，运行时还要回答三个问题：当前启用的工具里有没有 `read`？`path` 和 `limit` 是否符合该工具的参数说明？如果这次执行失败，如何让下一轮模型知道是哪一个文件没读成？

## 工具是一份契约

一个工具对两个读者说话。

**对模型**，它是一份说明书：名字、用途描述、参数格式。适配器把可用工具声明交给模型，模型据此决定要不要调用、怎么填参数。**对程序**，它是一个函数，外加几项运行时的约定：能不能和别的工具同时执行、参数格式不对时能不能先修一修。

Pi 的工具类型把这两部分放在一起：

@pi packages/agent/src/types.ts#L478-L511

沿运行时路径读这几个字段：`label` 给界面显示，`prepareArguments` 修正参数，`executionMode` 控制并发，`execute` 真正干活。

工具的返回值同样分成两部分：

@pi packages/agent/src/types.ts#L423-L446

`content` 发给模型，`details` 留给界面和日志。比如一个编辑文件的工具，可以把完整的 diff 放进 `details` 供界面渲染，只在 `content` 里告诉模型“修改成功，替换了 3 行”。**发给模型的内容越精炼越好**，它会进入后续请求，影响上下文占用和输入用量（第 1 章）。

注释里还有一条约定值得注意：报告失败要么抛异常，要么返回 `isError: true`，**不要只在 `content` 里用文字描述失败**。因为界面、钩子、统计都依赖这个标记判断成功还是失败。

## 一个工具调用要过几道关

一次调用从准备走到结果，关键路径如下。图中执行后的钩子也可以修改结果或错误标志。

<figure class="diagram">
<svg viewBox="0 0 720 250" role="img" aria-label="工具调用的六道关">
<defs><marker id="a4" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--ink-2)"/></marker><marker id="a4r" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--red)"/></marker></defs>
<rect x="88" y="14" width="392" height="22" rx="6" fill="var(--bg-soft)"/><text x="284" y="29" text-anchor="middle" font-size="11.5" fill="var(--muted)">准备阶段：按调用顺序逐个进行</text>
<rect x="488" y="14" width="152" height="22" rx="6" fill="var(--accent-soft)"/><text x="564" y="29" text-anchor="middle" font-size="11.5" fill="var(--accent-ink)">执行阶段：可以并行</text>
<g font-size="12.5" text-anchor="middle" fill="var(--ink)">
<rect x="4" y="60" width="74" height="52" rx="8" fill="var(--ink)"/><text x="41" y="83" fill="var(--bg)">模型的</text><text x="41" y="100" fill="var(--bg)">toolCall</text>
<rect x="88" y="60" width="90" height="52" rx="8" fill="var(--bg)" stroke="var(--line-2)"/><text x="133" y="83">① 找到工具</text><text x="133" y="101" font-size="11" fill="var(--faint)">按名字查找</text>
<rect x="188" y="60" width="90" height="52" rx="8" fill="var(--bg)" stroke="var(--line-2)"/><text x="233" y="83">② 修正参数</text><text x="233" y="101" font-size="11" fill="var(--faint)">prepareArguments</text>
<rect x="288" y="60" width="90" height="52" rx="8" fill="var(--bg)" stroke="var(--line-2)"/><text x="333" y="83">③ 宽进严出</text><text x="333" y="101" font-size="11" fill="var(--faint)">修正 + 校验</text>
<rect x="388" y="60" width="90" height="52" rx="8" fill="var(--bg)" stroke="var(--line-2)"/><text x="433" y="83">④ 执行前钩子</text><text x="433" y="101" font-size="11" fill="var(--faint)">可以拦截</text>
<rect x="488" y="60" width="70" height="52" rx="8" fill="var(--bg)" stroke="var(--accent)"/><text x="523" y="83">⑤ 执行</text><text x="523" y="101" font-size="11" fill="var(--faint)">signal</text>
<rect x="568" y="60" width="72" height="52" rx="8" fill="var(--bg)" stroke="var(--accent)"/><text x="604" y="83">⑥ 执行后</text><text x="604" y="101" font-size="11" fill="var(--faint)">可改写</text>
<rect x="650" y="60" width="66" height="52" rx="8" fill="var(--ink)"/><text x="683" y="83" fill="var(--bg)">tool</text><text x="683" y="100" fill="var(--bg)">Result</text>
<rect x="88" y="176" width="552" height="40" rx="8" fill="var(--bg-soft)"/>
<text x="364" y="193" font-size="12.5" fill="var(--ink)">直接得到一条 isError 的结果，工具函数不会被调用</text>
<text x="364" y="209" font-size="11" fill="var(--faint)">工具不存在 · 参数修不好 · 被钩子拦下 · 已取消</text>
</g>
<g stroke="var(--ink-2)" stroke-width="1.2" fill="none" marker-end="url(#a4)">
<path d="M78 86H86"/><path d="M178 86H186"/><path d="M278 86H286"/><path d="M378 86H386"/><path d="M478 86H486"/><path d="M558 86H566"/><path d="M640 86H648"/><path d="M640 196H683V114"/>
</g>
<g stroke="var(--red)" stroke-width="1.1" fill="none" stroke-dasharray="3 3" marker-end="url(#a4r)">
<path d="M133 112V174"/><path d="M233 112V174"/><path d="M333 112V174"/><path d="M433 112V174"/>
</g>
<text x="604" y="140" font-size="11" fill="var(--faint)" text-anchor="middle">异常也变成</text><text x="604" y="154" font-size="11" fill="var(--faint)" text-anchor="middle">isError 结果</text>
</svg>
<figcaption>准备阶段可以提前生成错误结果，执行阶段也会把工具异常转成结果。</figcaption>
</figure>

@pi packages/agent/src/agent-loop.ts#prepareToolCall collapse=true

`tools.find((t) => t.name === toolCall.name)` 按名字找定义，类似 Python 的 `next((t for t in tools if t.name == name), None)`。没找到时立刻返回 `kind: "immediate"`，包含可以交回的错误结果；准备成功才返回 `kind: "prepared"` 和校验后的参数。调用方检查 `kind` 就知道是否需要执行。

## 校验失败的信息为什么要写进消息

`validateToolArguments` 先看适配器是否已经记录 JSON 解析错误，再复制原始参数并按工具的 JSON Schema 校验。校验器支持有限的类型修正，例如数值字段收到字符串 `"20"`。它仍需要执行必填字段检查，缺少 `path` 的请求不会凭空得到文件路径。

@pi packages/ai/src/utils/validation.ts#validateToolArguments

`structuredClone` 让校验器可以修改副本。对话历史里留下模型原先传的值，工具函数拿到的是校验通过后的值。如果校验失败，错误文本同时写出字段位置、原因和收到的参数，下一轮模型可以对症更正。

### 模型写出的参数和工具收到的参数在哪一步分开？

回看上面的 `validateToolArguments`。Pi 先调用 `structuredClone(toolCall.arguments)`，给校验器一份独立拷贝。校验成功时，`return result.value` 交回的是校验器接受的值。原始调用对象留在历史中，实际工具收到的输入则要从 `prepared.args` 看。

第 1 章那次 HTTP 请求最终拼出的 `limit` 已经是数字 `3`。如果别的响应把数字带上了引号，Pi 会怎样处理？上游给校验器配置了 `coerce: true`，允许把符合规则的值转换为声明的类型。直接将下列输入交给 1.5.0 的 `validateToolArguments` 和官方 `read` 的参数定义，能分别观察到三个结果。[上游校验器配置](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/ai/src/utils/validation.ts#L8-L17)

| 直接投入校验器的参数 | 在本地调用官方校验器得到的结果 |
| --- | --- |
| `{"path":"README.md","limit":"20"}` | 输入中的 `limit` 仍是字符串 `"20"`；返回值中的 `limit` 是数字 `20`。 |
| `{"path":"README.md","limit":"二十"}` | 拒绝，错误指出 `limit: expected number, got string`。 |
| `{"limit":20}` | 拒绝，错误指出 `path: missing`。 |

这三个输入用来单独观察参数校验。回到真实调用路径，校验通过后 `args` 才能继续交给执行流程；出错则在打开文件前就返回错误结果。

@pi packages/agent/src/agent-loop.ts#L734-L747 hl=736-737,743

### edit 怎样处理特定的参数格式

格式修正之外，还有一类更具体的问题：某些模型对某个工具有固定的“坏习惯”。Pi 的 `edit` 工具接受一个 `edits` 数组，但实际运行中发现，有的模型会把整个数组序列化成 JSON 字符串发过来，有的只发一个对象而不是数组，还有的用老版本的参数格式：

@pi packages/coding-agent/src/core/tools/edit.ts#prepareEditArguments

注释里直接写出了是哪些模型。这就是 `prepareArguments` 的用途：**在通用校验之前，针对单个工具做定向修正。** 它是在真实使用中积累下来的经验。

## 钩子：执行前拦截，执行后改写

流水线上有两个留给宿主的插口。`beforeToolCall` 在参数校验之后、执行之前调用，可以拦下这次调用；`afterToolCall` 在执行之后调用，可以逐字段改写结果。Pi 的类型说明写得很清楚：

@pi packages/agent/src/types.ts#L319-L341

对于启用相关钩子的宿主，`beforeToolCall` 收到已校验的参数，可以用 `block` 和理由拒绝。执行成功或工具报错后，`afterToolCall` 可以替换结果的字段。要从输出里隐去敏感信息，还需区分最终消息和可能已发往界面的进度事件，两者属于不同的出口。

@pi packages/agent/src/agent-loop.ts#finalizeExecutedToolCall collapse=true

嵌套调用也有公共入口 `runToolCall`，可复用这些准备、执行和结果处理步骤。

@pi packages/agent/src/agent-loop.ts#runToolCall

## 并发时，结果为什么还能按原顺序交回？

假设助手在一条回复里请求读三个不同的文件 A、B、C。较小的 B 先读完是合理的，阅读历史时仍希望三条结果紧跟在原来的调用次序后。Pi 分两个阶段做这件事：

1. `for (const toolCall of toolCalls)` 按顺序准备各个调用。需要询问用户的前置钩子在这里等待。准备好的调用暂存为一个稍后才执行的函数。
2. `Promise.all(...)` 启动这些函数并等待结果。它返回的数组按**输入顺序**排列。单个工具可以先发出完成事件，最终写进模型上下文的结果则按 A、B、C 排列。

@pi packages/agent/src/agent-loop.ts#L642-L671

如果设置了全局串行执行，或者批次中有工具声明 `executionMode: "sequential"`，Pi 会将整批交给另一条串行路径。

@pi packages/agent/src/agent-loop.ts#executeToolCalls

此外 `edit` 和 `write` 对同一文件共享修改队列。即便不同文件可同时处理，两次修改一个文件仍需依次完成。

@pi packages/coding-agent/src/core/tools/file-mutation-queue.ts#withFileMutationQueue collapse=true

## 一次读取怎样向界面、模型分别报告

`executePreparedToolCall` 把 ID、校验后的参数、取消信号和进度回调交给具体工具。工具可重复调用 `onUpdate` 报告部分输出；最终交给模型的是完成后的工具结果。工具抛出的异常变成 `isError: true`，这样文件不存在也能和原来的 read 请求对上。

@pi packages/agent/src/agent-loop.ts#executePreparedToolCall

`shouldTerminateToolBatch` 还有一条少见的规则：一批非空结果若全都设置 `terminate: true`，本批结果本身不会再驱动循环继续。宿主决策或队列仍可能触发后续请求。`every(...)` 对空数组返回真，所以源码还检查了数组长度。

@pi packages/agent/src/agent-loop.ts#shouldTerminateToolBatch

## 常见问题

::: interview 为什么模型填对了工具名，还可能在执行前被拒绝？
工具需要在当前列表里，参数还需通过 JSON 解析和 schema 校验。配置好的执行前钩子也可以拒绝，或者运行已经取消。这些情况可以得到错误结果而无需读磁盘。
:::

::: interview 工具的 details 和 content 有什么区别？
content 中的文字或图片用于告诉模型发生了什么。details 携带宿主需要的结构化信息，例如用于把变更渲染成可读界面。一个 read 结果里可以同时有文本正文和截断详情。
:::

::: interview 工具进度和最终结果都会新增一条历史消息吗？
进度是 tool_execution_update 事件，订阅它的界面可以更新显示。循环生成带 toolCallId 的最终工具结果后，才会把本次结果追加到历史。
:::
