---
motto: 扩展在启动时登记能力，Pi 在需要时才调用相应的函数。
learn:
  - 跟踪官方 hello 工具从模块加载到产生结果的过程
  - 看懂 registerTool、registerCommand 和 on 的调用时机
  - 从 tool_call 与 tool_result 的返回值判断扩展能改变什么
prereq: 第 4、6 章
time: 25 分钟
---

Pi 仓库里有一个很短的真实扩展，提供名叫 `hello` 的工具。看懂它，就能区分三个容易混淆的动作：Pi 加载文件、扩展注册工具、模型请求后 Pi 执行工具。

## 加载时谁调用谁

@pi packages/coding-agent/examples/extensions/hello.ts#L5-L26

从最后三行读起。`export default function (pi: ExtensionAPI)` 是模块的默认导出，函数留了一个参数位置 `pi`。`ExtensionAPI` 写给 TypeScript 看，它描述可用方法。实际的 `pi` 对象由加载器构造，然后传给这个函数。Python 里可以想成先拿到一个叫 `factory` 的函数，再执行 `factory(api)`。

@pi packages/coding-agent/src/core/extensions/loader.ts#L622-L635

`await factory(load.api)` 就是这个调用。成功后加载器执行 `commit()`；工厂抛异常时执行 `discard()`，清理加载过程中暂存的注册变动。这个收尾机制管理的是 Pi 的注册状态，扩展主动写入磁盘等外部操作有自己的生命周期。

## 工具什么时候才运行

回到 `helloTool`。这个对象里的字段服务于不同的读者。

| 源码 | 谁用它 | 在这次调用中的含义 |
| --- | --- | --- |
| `name: "hello"`、`description` | Pi 和模型 | 模型据此选择工具，Pi 据名称查找实现 |
| `parameters: Type.Object(...)` | 模型及参数校验器 | 调用时要提供名为 `name` 的字符串 |
| `async execute(..., params, ...)` | Pi 运行时 | 从校验后的参数读出 `params.name`，产生回复 |
| `content`、`details` | Agent 和界面 | 文本块是可交给模型的结果，额外的结构化细节可用于渲染或程序处理 |

当工厂执行 `pi.registerTool(helloTool)`，它把工具定义交给加载器，并请求刷新可用工具。此时 `execute` 仍然只是一个函数。假设模型随后请求 `hello`，参数是 `{"name":"Ada"}`，这段上游代码的返回值里才会出现文本 `Hello, Ada!` 和细节 `{ greeted: "Ada" }`。这是从函数推导出的例子。

@pi packages/coding-agent/src/core/extensions/loader.ts#L292-L305

`_toolCallId` 等带下划线的名字也是真正的参数。作者用下划线提示读者，“调用方会传这个值，这个短函数用不到它”。参数位置仍然重要：第二个位置接到的才是 `params`。

### 两个工具都叫 read，这次运行的是哪一个？

上游的 `tool-override.ts` 用 `name: "read"` 注册工具，用 `label: "read (audited)"` 给界面起名。加载这个扩展后，Pi 会把发往 `read` 的调用交给扩展实现。工具名在模型请求里照旧，行为的变化要去注册的 `execute` 里找。

@pi packages/coding-agent/examples/extensions/tool-override.ts#L68-L79

在本地用 Pi 的扩展加载器载入这份文件，取出注册的 `read`，让它读上文的 `hello.ts`，输入 `offset: 9, limit: 2`。工具返回的第一行是 `name: "hello",`，第二行是 `label: "Hello",`。临时目录的 `read-access.log` 同时多了一条标有 `ALLOWED` 的路径记录。两行文本来自真实文件，日志来自扩展的 `logAccess`。这里直接调用注册后的工具，整个过程都在本机完成。

@pi packages/coding-agent/examples/extensions/tool-override.ts#L94-L106

逐行看参数怎样起作用。`offset` 从 1 开始数，因此 `startLine` 是 `9 - 1 = 8`；`limit` 是要读的行数，所以 `endLine` 是 `8 + 2 = 10`。`lines.slice(8, 10)` 和 Python 的 `lines[8:10]` 都取下标 8 和 9。日志先写，随后才访问文件，因此日志中的 `ALLOWED` 表示这一访问通过了扩展的路径检查；文件是否真能读出来，还要看后面的工具结果。

## 同一个扩展还能登记什么

| 入口 | 谁触发 | 上游中的例子 |
| --- | --- | --- |
| `pi.registerTool(...)` | 模型经由 Agent 循环请求调用 | `hello` |
| `pi.registerCommand("timed", ...)` | 用户在 Pi 界面输入斜杠命令 | `/timed` 在界面中显示一个限时确认框 |
| `pi.on("tool_call", handler)` | Pi 准备执行工具时 | 扩展可以读取本次调用的工具名和参数 |

@pi packages/coding-agent/examples/extensions/timed-confirm.ts#L12-L29

`handler: async (_args, ctx) => { ... }` 把函数保存到一个名为 `handler` 的字段里。写到这里时，弹窗还没有出现。用户输入命令后，Pi 把参数和本次会话的 `ctx` 交给这个函数。`await ctx.ui.confirm(...)` 才等待用户选择或计时结束。

事件订阅采用类似的两步设计。加载时，`on` 将处理函数加入当前扩展的列表，用事件名作键。它还返回另一个函数，调用那个函数就能取消这次订阅。

@pi packages/coding-agent/src/core/extensions/loader.ts#L274-L290

## 工具执行前后，扩展能改什么

```mermaid
flowchart LR
  A["Agent 已校验参数"] --> B["Pi 发布 tool_call"]
  B -->|放行| C["执行工具"]
  B -->|返回 block| E["生成错误结果"]
  C --> D["Pi 发布 tool_result"]
  D --> F["整理结果交回模型"]
```

Pi 把 Agent 循环的 `beforeToolCall` 接到 `AgentSession._beforeToolCall`，后者把工具名、调用 ID、已经校验的参数装进 `tool_call` 事件。多个扩展监听同一事件时，分发器按快照中的顺序逐个等待。一旦收到 `{ block: true, reason: ... }` 就提前返回。循环将拒绝原因装进错误结果，原工具的 `execute` 不会被调用。

@pi packages/coding-agent/src/core/agent-session.ts#L669-L696

@pi packages/coding-agent/src/core/extensions/runner.ts#L1249-L1267

@pi packages/agent/src/agent-loop.ts#L751-L767

执行后的 `tool_result` 采用另一种规则。它复制事件的外层对象，每个处理函数看到之前处理函数已经改写的内容。特别注意：如果替换了文本，却没同时提供新 `structuredContent`，Pi 会清除旧结构化结果，避免文本和机器可读数据互相矛盾。此处异常会被记录，后续处理函数还能运行。执行前的 `tool_call` 路径出现异常时，会由外层将该调用转成错误结果。

@pi packages/coding-agent/src/core/extensions/runner.ts#L1190-L1217

## 加载扩展意味着信任什么

扩展作为代码运行在 Pi 的进程内，能使用 Node 的文件和进程 API。项目里的 `.pi/extensions` 受项目信任控制。批准的含义是允许加载该项目提供的代码；批准后它能做哪些事，取决于启动 Pi 的账户和运行环境。第 14 章会沿着同一条 `tool_call` 路径看一次权限判断。

@pi packages/coding-agent/docs/security.md#L29-L47

## 常见问题

::: interview 为什么有些功能适合写成命令，有些适合写成工具？
谁应该发起操作决定了入口。用户在界面里明确要求切换显示模式，斜杠命令就能完成。模型需要在回答途中取一份数据，工具的名称、参数说明和结果回传机制正好适用。
:::

::: interview 一个监听函数返回 undefined，工具就一定执行吗？
这个监听者没有提出阻止。后续监听者仍然能拒绝，取消信号、参数校验、工具自身的错误也各有判断位置。看一次具体调用，要继续顺着循环往下读。
:::
