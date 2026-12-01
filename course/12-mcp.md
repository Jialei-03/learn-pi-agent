---
motto: 模型说要查什么，Pi 的 MCP 客户端负责把请求送到真正提供数据的服务。
learn:
  - 区分模型工具调用和 Pi 到 MCP 服务器之间的第二次调用
  - 用官方 Pi CLI 连接上游的 stdio 测试服务，看懂握手、工具发现和调用
  - 读懂 Promise、超时、进度通知以及对模型可见的工具范围
prereq: 第 2、4、9 章
time: 35 分钟
---

Pi 的 `read` 在本地读文件。如果任务变成“查一下工单里有没有人遇到过这个问题”，工单数据可能在另一个进程或远端服务。**MCP（Model Context Protocol）**规定客户端和服务之间如何说明“我能做什么”、怎样收请求和回结果。Pi 实现客户端，提供工具的一侧实现服务器。模型本身无需直接和工单服务器通信。

```mermaid
sequenceDiagram
  participant M as 模型 API
  participant P as Pi 工具与 MCP 客户端
  participant S as MCP 服务进程
  M->>P: 工具调用和模型侧调用 ID
  P->>S: tools/call 和 JSON-RPC 请求 ID
  S-->>P: 同一请求 ID、结果内容
  P-->>M: 带模型侧调用 ID 的工具结果
```

## 先分清两次调用和两个 ID

| 边界 | 请求从哪里来 | 返回时怎么配对 |
| --- | --- | --- |
| 模型 API ↔ Pi | 助手回复携带工具名、参数和工具调用 ID | Agent 把工具结果关联到同一次模型工具调用 |
| Pi ↔ MCP 服务器 | Pi 的 MCP 客户端发送 JSON-RPC 请求 | 客户端分配自己的请求 ID，服务端在响应中回传它 |

看 `createMcpToolDefinition` 返回的工具对象。`execute(_toolCallId, params, signal, onUpdate)` 收到第一层的工具调用标识。它拿到客户端后调用 `client.callTool(tool.name, ...)`，没有把这个标识当作 JSON-RPC 的 ID 传过去。真正分配线路请求号的是 `const id = this.nextRequestId++`。

@pi packages/coding-agent/src/extensions/mcp/tools.ts#L328-L350

@pi packages/mcp/src/client.ts#L399-L416

`nextRequestId++` 是先取出当前数字作本次的 `id`，再把计数器加一。这个号码只为客户端关联消息；即使两个编号碰巧相同，也不能跨协议使用。

### 为什么同一个工具在日志里有两种名字？

上游测试给了一个具体例子。服务器名是 `my-server`，它在 `tools/list` 中公布的工具叫 `get.item/v2`。Pi 登记工具时要让不同服务器的名字可以共存，还要让名字能用在 codemode 中。先拼为 `mcp__my-server__get.item/v2`，再把许可字符之外的每个字符换成下划线，得到 `mcp__my_server__get_item_v2`。真正发起 `tools/call` 时，Pi 从当初的工具定义取 `tool.name`，发送的仍是 `get.item/v2`。

@pi packages/coding-agent/test/mcp-extension.test.ts#L292-L303

再看两个名字恰好撞到一起时会怎样。假设同一台服务器 `s` 同时列出 `a-b` 和 `a_b`，两者清理后的普通名称都是 `mcp__s__a_b`。Pi 预先检查这份列表里有几个同名候选。用上述输入调用这版源码的 `createMcpToolName` 并标记该候选已占用，本地得到以下结果。

| 服务端名字 | Pi 登记的名字 |
| --- | --- |
| `a-b` | `mcp__s__a_b_ed3867d6` |
| `a_b` | `mcp__s__a_b_8d47d403` |

@pi packages/coding-agent/src/extensions/mcp/tools.ts#L84-L93

这里 `isTaken` 是传进命名函数的另一个函数，跟 Python 把 `lambda name: ...` 当参数传进去一样。返回 `true` 时，Pi 用原始服务器名和工具名计算哈希，取前八位补到名称末尾。对同一份工具列表，先列哪一个都能得到各自的名字；一次工具调用的请求 ID 则会随调用重新分配。

@pi packages/coding-agent/src/extensions/mcp/index.ts#L398-L413

## 让 Pi 连接上游自己的 stdio 服务

Pi 仓库的 MCP 包包含一份用于测试传输的 `stdio-server.mjs`。它启动一个真实的本地子进程，在标准输入输出上收发 JSON-RPC，只提供一个将文本原样返回的 `echo` 工具。上游传输测试用它检验发现、调用、诊断输出和关闭连接。我们可以原样连接它，观察 Pi 真正发现了什么。[官方服务程序](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/mcp/test/fixtures/stdio-server.mjs) [官方传输测试](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/mcp/test/stdio.test.ts#L8-L28)

实测使用 Pi v1.5.0 的 `pi mcp`，在一个空的工作目录中将环境变量 `PI_CODING_AGENT_DIR` 指向另一个空的临时目录。这样 `add` 写在临时目录的 `mcp.json`，不会触碰已有配置。把下表中的 `<服务文件>` 换成上游 `packages/mcp/test/fixtures/stdio-server.mjs` 的绝对路径，即可用同一套输入复查。

| 执行顺序 | 实际返回中值得看的字段 |
| --- | --- |
| `pi mcp list --json` | `servers: []`、`errors: []`，当前没有配置服务 |
| `pi mcp add upstream-stdio -- node <服务文件>` | Pi 报告已添加名为 `upstream-stdio` 的全局服务，写入上述临时配置目录 |
| 再执行 `pi mcp list --json` | 服务状态是 `connected`，`tools` 数组是 `["echo"]`，呈现方式是 `codemode`，`errors` 仍为空 |
| 使用同版本 `McpClient` 与 `StdioTransport` 连接同一文件，执行上游测试中的 `client.callTool("echo", { text: "hello" })` | 返回 `content: [{ type: "text", text: "hello" }]`；调用 `client.close()` 后连接状态为 `closed` |

前三行走的是 CLI 的服务管理入口；第四行直接调用官方客户端。两条路径都实际启动了上游测试服务，没有模型参与。现在可以把观察到的结果对回协议顺序。

1. **握手**。客户端发送 `initialize`，服务回复协议版本、能力和自身信息。客户端检查返回的版本，然后发 `notifications/initialized`；通知不占待回复的请求号。
2. **发现**。`tools/list` 返回 `echo` 的说明和输入结构。可分页的服务还有 `nextCursor`，Pi 会据此继续读取，并防止同一个游标无限循环。
3. **执行**。`tools/call` 带原始工具名 `echo` 和对象 `{ text: "hello" }`。服务回传这次请求的 ID 和结果。这里 `hello` 来自传入的参数，没有对话模型在猜回复。

@pi packages/mcp/src/client.ts#L235-L245

@pi packages/mcp/src/client.ts#L363-L375

标准输入输出是字节流，一次读取可能只到半行，也可能读到几行。Pi 先把字节并入缓冲区，找到换行才解析一条 JSON。服务的诊断日志应写入 stderr，stdout 用来传协议消息。若选择 HTTP 传输，客户端上层的握手、工具名和请求配对仍有相同含义，底层收发方式不同。

@pi packages/mcp/src/transports/stdio.ts#L181-L205

## Promise 怎样知道哪个请求完成了

客户端一次可以有多个请求在等。调用 `new Promise((resolve, reject) => ...)` 时，JS 运行时给这一个 Promise 提供对应的成功和失败函数。Pi 把它们和计时器等状态包进 `entry`，按请求 ID 存进 `pending`。可以把 `Map` 理解为 Python 的字典，值相当于一个还没完成的 Future 加上管理它的信息。

@pi packages/mcp/src/client.ts#L416-L422

@pi packages/mcp/src/client.ts#L435-L443

收到响应时，`handleResponse` 按 `message.id` 查到对应的 `entry`，清理待处理记录，再调用 `entry.resolve(message.result)` 或 `entry.reject(...)`。于是等着这一项 `await client.callTool(...)` 的代码才能继续。这里的 `resolve` 解决的是异步结果；它和文件路径模块里的同名函数各有来源。

@pi packages/mcp/src/client.ts#L481-L490

进度通知另有 `progressToken`。Pi 据此找到正在等待的请求，刷新超时计时器并调用进度回调。真正的结果仍要等正式响应。若超时或取消，客户端结束本地等待，并在允许取消的请求上通知服务器；远端是否已经完成外部操作，还要看服务端自己的状态。

@pi packages/mcp/src/client.ts#L536-L546

## 上百个工具都要发给模型吗

Pi 收到工具列表后，可以先把工具登记在运行时，再决定这一轮怎样让模型接触它们。上游 v1.5.0 的四种配置如下。

| 配置 | 对模型或程序的影响 |
| --- | --- |
| `direct` | 定义直接声明给模型，也可以经 codemode 调用 |
| `deferred` | 默认不占直接工具位，经 `tool_search` 找到后可在下一次模型请求中声明 |
| `codemode`（默认） | 通过 codemode 脚本发现、调用，可组合或筛选结果 |
| `hidden` | 保留注册信息，工具不可达 |

`deferred` 和 `codemode` 是两种默认呈现方式，两套间接入口都可到达相应工具。首个提示仅对包含直接暴露工具的服务器最多等待 10 秒，使首个请求尽量带齐直接声明。服务列表很长时，按需发现可以减少请求里重复发送的工具定义。

@pi packages/coding-agent/docs/mcp.md#L191-L204

@pi packages/coding-agent/docs/mcp.md#L226-L228

## 一次调用成功返回后

`convertMcpResult` 负责把外部结果变为 Pi 的工具结果。面向模型的文本默认按 20 KiB 的预算截取首尾，超出时尝试把完整文本保存到临时文件，并在输出里提示位置。若保存失败，输出会写明失败原因。业务层的 `isError`、服务器名、实际工具名和结构化数据也有各自的位置。

@pi packages/coding-agent/src/extensions/mcp/tools.ts#L180-L201

@pi packages/coding-agent/src/extensions/mcp/tools.ts#L272-L285

## 常见问题

::: interview 为什么工具能列出来，调用时还是报错？
列出工具只说明服务器在当时公布了它的定义。实际执行还取决于业务参数、授权、连接状态和服务器当前的数据。区分连接错误、JSON-RPC 错误和工具在结果里报告的 isError，有助于找到应该检查的那一层。
:::

::: interview 工具的 readOnlyHint 可以当成权限证明吗？
这是工具提供方的自述，适合用来展示或辅助分类；权限策略还要考虑用户信任的服务和实际授予的凭据。项目级 MCP 配置可以指定子进程或远端连接，Pi 将它纳入项目信任范围。
:::
