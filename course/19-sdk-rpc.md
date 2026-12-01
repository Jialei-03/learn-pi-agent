---
motto: 同一段会话可以交给终端，也可以由一个 Python 程序通过标准输入和输出控制。
learn:
  - 从 main.ts 找到交互、打印、JSON 和 RPC 分叉的位置
  - 读懂 SDK 返回的 AgentSession，以及 RPC 命令、回执和事件的关系
  - 用一次真实的状态查询看懂 Python 如何与 Pi 通信
prereq: 第 3、7、18 章
time: 30 分钟
---

## Python 程序怎样知道 Pi 做到哪了

假设你要在 Python 应用里显示 Pi 正在做什么。打开终端看到文字，很容易；让程序知道「命令被接受了」「文件正在读取」「这次会话已空闲」，就需要区分不同类型的消息。**SDK** 是直接在 Node 程序里调用的 TypeScript 接口。**RPC** 是另一种入口：Python 启动一个 Pi 子进程，往它的标准输入写一行 JSON，再从标准输出读消息。这里的 RPC 可以全程在同一台电脑上完成。

| 调用方式 | 消费者能拿到什么 |
| --- | --- |
| `pi -p "问题"` | 打印模式，适合只需要最终文本的脚本 |
| `pi --mode json "问题"` | 单次运行的事件流，可观察过程 |
| `pi --mode rpc` | 客户端保持与同一个 Pi 子进程的连接，可以连续发起任务、查状态或取消运行 |
| `createAgentSession()` | Node 宿主拿到对象，直接调用方法和订阅事件 |

@pi packages/coding-agent/src/main.ts#L112-L127

`resolveAppMode` 先检查明确指定的 `rpc` 和 `json`。接着判断打印选项以及 stdin、stdout 是否连着终端。JSON 模式复用了打印运行器，差别在于写出的是文字还是一行行事件。

SDK 先解析工作目录、模型运行时、设置和会话管理器；若调用者没提供资源加载器，再创建默认加载器并等它读完。最后的返回对象中，`session` 才是管理这一段连续对话的实例。

@figure assets/agent-sdk-illustrations/03-create-session-assembly.png createAgentSession 把配置、模型、工具和会话存储装进一个 AgentSession

@pi packages/coding-agent/src/core/sdk.ts#L191-L207 hl=192,198-205

@pi packages/coding-agent/src/core/sdk.ts#L474-L481

## 一次真实的 RPC 往返

课程环境用 Pi CLI 1.5.0 在全新的临时工作目录启动 `--mode rpc --offline --no-session --no-extensions`，只发了一条状态查询。下面第一行是写入 stdin 的完整命令，第二行是**实际响应的字段摘录**，保留了请求 ID、命令和两个状态字段。读取这几个字段没有向模型发送请求。

```jsonl
{"type":"get_state","id":"state-1"}
{"id":"state-1","type":"response","command":"get_state","success":true,"data":{"isStreaming":false,"messageCount":0}}
```

`state-1` 是客户端在发命令时自己选的编号。`isStreaming: false` 表明此刻没有正在进行的流式运行，`messageCount: 0` 来自这个新会话的消息数组长度。负责填这些字段的代码很短：

@pi packages/coding-agent/src/modes/rpc/rpc-mode.ts#L448-L464 hl=452,460,463

在 Python 端，对应的写法也能直接在 Pi 的官方文档中看到。启动一次进程，给字典做 `json.dumps`，追加换行并 `flush()`，让对端现在就能读到它。从 stdout 读到完整一行，才交给 `json.loads`。这是「一行一个 JSON」的含义。

@pi packages/coding-agent/docs/rpc.md#L102-L129 lang=python

### 关掉原来的 Pi 进程，RPC 还能查到工具输出吗？

第 7 章的实录用另一个 Pi 进程从磁盘恢复会话。第一进程与 MiniMax 完成了一次真正的文件读取并退出，第二进程以 `--mode rpc --session <原会话文件>` 打开同一 JSONL。直接向标准输入依次写入两行 JSON：`{"id":"state-1","type":"get_state"}`、`{"id":"messages-1","type":"get_messages"}`。这两条命令分别读取本地状态和消息，恢复过程没有追加模型请求。

| 实录中的响应 ID | 核对的返回字段 | 可以判断什么 |
| --- | --- | --- |
| `state-1` | `messageCount: 5`、`isStreaming: false`、`pendingMessageCount: 0` | 已载入 5 条消息，当前没有正在生成的回复或排队消息 |
| `messages-1` | 第 3 条消息（助手）的 `toolCall.id` 与第 4 条消息（工具结果）的 `toolCallId` 均为 `call_01a232bc209874ed93ffbbbd` | 新进程能从历史读回当时的调用关系和工具返回的文本 |

因此 UI 想恢复「上次读到了什么」时可以先发送 `get_messages`，想恢复「现在该不该显示正在输入」时发送 `get_state`。这两个 RPC 请求自己的 ID 由客户端分配，和历史工具调用里的 ID 属于两个不同的请求序列。[同一实录的会话文件与读回结果](07-sessions.md)

### 一条命令写错，同一个 Pi 进程还能继续响应吗？

在空的临时工作目录打开终端，启动 `pi --mode rpc --offline --no-session --no-extensions`，依次向标准输入提交两行 JSON：`{"id":"r1","type":"get_message"}` 和 `{"id":"r2","type":"get_messages"}`。第一行的命令名少了一个 s，第二行是正确命令。每条 JSON 后按一次回车，让 Pi 知道这一条请求已经完整。

在空的临时工作目录用 Pi 1.5.0 执行时，收到下面两条回执。这里按 JSON 格式展示完整字段。

```jsonl
{"id":"r1","type":"response","command":"get_message","success":false,"error":"Unknown command: get_message"}
{"id":"r2","type":"response","command":"get_messages","success":true,"data":{"messages":[]}}
```

第一条的 `success: false` 表示 Pi 能解析这行 JSON，但找不到这个命令。第二条的空数组来自刚启动的会话。在同一进程内，未知命令只导致这条命令返回错误，Pi 仍可处理下一条输入。两次响应里的 `id` 都回传了输入中的编号，和模型请求工具时返回的调用 ID 分属不同的接口。

@pi packages/coding-agent/src/modes/rpc/rpc-mode.ts#L711-L717 hl=714-715

## prompt 的回执为什么常常比回答早到

@pi packages/coding-agent/src/modes/rpc/rpc-mode.ts#L394-L414 hl=398-405,408-413

客户端发 `prompt` 后，服务端调用同一个 `session.prompt`。`preflightResult: (disposition) => { ... }` 是传入的回调函数，预检有结果时就能写回执，模型可以在之后继续生成。这个 `disposition` 有三种常见值：

| 回执中的值 | 程序接下来该怎样解释 |
| --- | --- |
| `started` | 本次输入启动运行，继续监听消息和工具事件 |
| `queued` | 已在忙碌会话里排队等待，回执本身没有模型回答 |
| `handled` | 这条输入已被扩展等逻辑处理，本次输入没有启动运行 |

如果需要最终消息内容，读取相应的 `message_end`。如果需要知道会话已完成自动重试、后续工作和收尾，则等待 `agent_settled`。例如要让界面上的停止按钮恢复成发送按钮，后一个信号更合适。

```mermaid
sequenceDiagram
    participant C as Python 客户端
    participant P as Pi RPC
    participant S as AgentSession
    C->>P: prompt 带客户端请求 ID
    P->>S: session.prompt
    S-->>P: 预检通过 started
    P-->>C: response 带相同 ID
    S-->>C: message_update 增量与 message_end 完整消息
    S-->>C: agent_settled 会话已空闲
```

这是新提示启动运行时的协议顺序示意。更多状态也可能出现在两端之间。JSON 输出特意移除了反复变长的完整消息快照，保留了增量和用量；最后的 `message_end` 带有完整消息。若每次增加一个字都重发目前的整段文字，一段长回答的传输量会迅速放大。

@pi packages/coding-agent/src/modes/json-event.ts#L40-L61 hl=41-44,56-60

## 同时发两条命令，如何知道回复给谁

服务端每读到一行就开始处理，`void handleInputLine(line)` 没有在读循环里等待上一条命令做完。所以耗时命令执行中仍可查询状态，两条回执的到达顺序也可能与发送顺序不同。Pi 自带的客户端为每条命令新建一个 ID，先登记，再往 stdin 写。

@pi packages/coding-agent/src/modes/rpc/rpc-client.ts#L576-L597 hl=576-586,594-597

`new Promise((resolve, reject) => ...)` 可以用 Python 的 `Future` 理解。发送函数拿到一个「将来才有结果」的对象，把完成它的方法存在 `pendingRequests` 中。读响应的是另一个函数，两者靠同一个 ID 找到彼此。

@pi packages/coding-agent/src/modes/rpc/rpc-client.ts#L523-L542 hl=528-532,535-539

客户端先看记录是否为 `response` 并具有待处理的 ID。匹配时从表里删除它并执行 `pending.resolve(data)`，原来那个等待的人此时获得结果。其他记录交给事件监听器。**这个命令 ID 和模型工具调用 ID 用途不同**：前者关联宿主发出的 RPC 命令，后者关联模型发出的工具请求与工具结果。

## 取消这次回答，还是结束整个 Pi 进程

@figure assets/agent-sdk-illustrations/06-abort-vs-dispose.png 取消本次运行和释放整个会话发生在不同层次

RPC 的 `abort` 要等 `session.abort()` 完成才回复。方法先取消重试、压缩等工作，向底层 Agent 传播取消，最后等会话空闲。Python 客户端还可以继续用同一进程发起下一条请求。关闭 stdin 则让 RPC 模式走关闭流程；若需要这次任务正常结束再退出，应先观察它的收尾事件。

@pi packages/coding-agent/src/core/agent-session.ts#L2519-L2529 hl=2523-2528

@pi packages/coding-agent/src/modes/rpc/rpc-mode.ts#L802-L815 hl=802-809

## 常见问题

::: interview 客户端能按读取到的第一行判断问题已经回答了吗？
先读这条记录的 type。状态查询的 response 就是查询结果；prompt 的 response 说明输入如何被接收，助手消息和会话结束另有事件。
:::

::: interview 一个网络或管道数据块能直接交给 JSON.parse 吗？
一次读取可能只有半行，也可能有多行。Pi 先让解码器把收到的字节变成文字。遇到半个 UTF-8 字符，解码器会等下一块。Pi 把解码出的文字接到 `buffer` 末尾，再找 `\n`，找到一个就交出一条记录。Python 对管道逐行读取也可以按换行取得完整的 JSON。对一整串文本调用 `splitlines()` 时要留意，它还识别其他 Unicode 分隔符。
:::

@pi packages/coding-agent/src/modes/rpc/jsonl.ts#L14-L46
