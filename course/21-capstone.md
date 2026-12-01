---
motto: 遇到一个陌生的 Agent，顺着一条消息、一个工具调用和一份结果，就能读出它的结构。
learn:
  - 把「这个项目做什么」从终端输入一路跟到工具结果、下一次请求和会话记录
  - 用一份实际的 read 输出认出工具执行、工具关联和模型回答各自的证据
  - 根据问题发生的位置，在 Pi 的源码包和前面章节中找到下一站
prereq: 第 1–20 章可按需回看
time: 25 分钟
---

## 把第 1 章的问题再问一遍

用户问「这个项目是做什么的？」时，谁知道磁盘里的 README 写了什么？模型根据收到的消息可以决定去读文件。真正能打开文件的是工具。只有工具结果进入下一次模型请求后，模型才可能据此作答。本章回到这个简单的问题，把前面分散的机制放到一次调用中。

下图是沿着 v1.5.0 源码整理的调用关系。它画出「模型选择 `read`」这条分支；一次真实请求具体会选哪个工具由当次响应决定。

```mermaid
sequenceDiagram
    participant U as 用户或客户端
    participant S as AgentSession
    participant L as Agent 循环
    participant M as 模型接口
    participant R as read 工具
    U->>S: prompt 输入
    S->>L: 发起运行
    L->>M: 发送上下文与工具信息
    M-->>L: 助手消息含 toolCall
    L->>R: 校验后执行 read
    R-->>L: 文件内容
    L->>M: 带上 toolResult 的上下文
    M-->>L: 最终助手消息
    L-->>S: 消息与运行事件
    S-->>U: 更新界面或发出 RPC 事件
```

`AgentSession` 在整个过程中持续观察事件和管理持久化；图中把回传画在右侧读起来更容易，消息到达时就能刷新界面。

## 第一站，用户输入怎样成为模型请求

@pi packages/coding-agent/src/core/agent-session.ts#L2145-L2170 hl=2148-2155,2157-2169

进入 `AgentSession.prompt` 的是用户文字。扩展可以在更早的输入阶段接手它。对普通提示，Pi 可以展开 Skill 命令和提示模板；若当前会话正在运行，则按指定的方式插话或排队。对可开始的新运行，才往下走到模型配置检查和 `_startRun`。因此「已收到我的输入」和「已开始新的模型请求」是两个可分别观察的动作。

@pi packages/agent/src/agent-loop.ts#L390-L416 hl=399-406,409-416

底层循环准备本轮请求。可选的 `transformContext` 先处理消息，`convertToLlm` 转换消息，随后 `streamFunction` 带着所选模型、请求上下文和取消信号调适配器。**API 请求里实际发送的字段**要到第 2 章的 provider 适配器里看。这里的 `await` 和 Python 中一样，表示这一步要先取得异步结果，之后才能使用它。

## 第二站，工具调用什么时候才会打开文件

@pi packages/agent/src/agent-loop.ts#L251-L289 hl=254-262,267-279,283-287

模型响应完成后，循环筛出 `content` 里 `type === "toolCall"` 的块。`error` 或 `aborted` 会结束本轮；如果停止原因是 `length`，参数可能只收到一半，Pi 为这些调用生成错误结果。能走到 `executeToolCalls` 的完整工具请求，才进入第 4 章的工具处理流程。

@pi packages/coding-agent/src/core/tools/read.ts#L121-L131 hl=123-128

现在确实能在源码里指认「读取哪个工作区」：`read` 用本次调用的工作目录或工具默认目录，把参数里的 `path` 解析成绝对路径，交给底层文件操作；文本分支再处理行号和输出上限。

这一步可以用一份实际输出核对。在课程环境里，直接调用安装的 Pi 1.5.0 的 `createReadTool`，工作目录指向固定版本 Pi 源码，读取根目录 `README.md` 的第 13 行起 3 行。下面是工具返回的首个文本块原文。此次只执行本地工具，没有发起模型请求。

```text
# Pi

Pi is a minimal, extensible agent harness that you can make your own.

[192 more lines in file. Use offset=16 to continue.]
```

前三行来自文件，最后的方括号来自工具。它说明这次调用只取了选定的一段，下一次应从第 16 行继续。工具把「下一步还可以怎样读取」和正文一起放进结果，模型在下一轮就有足够的信息决定是否继续。

@pi packages/coding-agent/src/core/tools/read.ts#L194-L207
@pi README.md#L13-L19

## 第三站，哪条消息把文件交回给模型

@pi packages/agent/src/agent-loop.ts#L929-L952 hl=930-936,940-951

两个相邻的函数很容易混淆。一个发 `tool_execution_end` **事件**，通知界面工具已结束；另一个造 `role: "toolResult"` **消息**，让模型下一次看到工具返回的内容。二者都复用 `finalized.toolCall.id`。ID 表示「本结果对应哪一次调用」；执行成功与否看 `isError`。

在[第 1 章的真实录制](01-from-api-to-agent.md)里，Pi CLI 1.5.0 使用自带的 OpenAI 兼容适配器，经已配置的 HTTPS 网关访问 MiniMax-M3.1-Flash。首个 HTTP 响应给出工具调用 ID `call_01a232b74bde721796ad2c95`；Pi 的执行事件和结果消息沿用这个 ID，第二个 HTTP 请求的工具消息使用同一个 `tool_call_id`。这是这一次调用的实际 ID，无法仅从返回值判断服务内部由哪个组件生成了它。

工具结果追加到当前上下文后，下一次请求同时拥有「用户问了什么」「助手要求读什么」「读取返回了什么」。即使两个 `read` 同时读取不同文件，模型也能按调用 ID 匹配结果。当前端已经展示文件内容、模型还在思考下一句话时，从界面上就能看到这两个步骤的时间差。

## 第四站，回答结束后分别留下什么

@pi packages/coding-agent/src/core/agent-session.ts#L1162-L1184 hl=1163-1168,1174-1183

`message_end` 到达时，会话层将普通助手、用户、工具结果等消息交给 `sessionManager.appendMessage`，自定义消息另有专门入口。内部会话条目的 ID 用于追踪这棵会话树上的位置，模型工具调用 ID 用于配对两条消息，两种编号可能同时出现在同一份记录里。

当底层循环结束时，上层还可能处理自动重试、上下文压缩或待发送的后续消息。RPC 客户端观察 `agent_settled` 才知道这次会话已经空闲。要判断「用户的真实任务是否完成」，还得比较回答、文件或测试与用户目标的关系，这属于第 20 章的评测问题。

### 两次独立的真实采集分别能查到什么？

| 要验证的问题 | 打开哪一份记录 | 本次能直接找到的证据 |
| --- | --- | --- |
| API 返回的 ID 有没有原样回传？ | [第 1 章的 HTTP 请求、SSE 和 Pi 事件](01-from-api-to-agent.md) | 两次 HTTP 请求。第一轮返回 `tool_calls`，Pi 内部记录 `toolUse`；`read` 的结果随第二次请求发送，最后以 `stop` 结束 |
| 重启后工具结果还在不在？ | [第 7 章的 JSONL 与 RPC 读回](07-sessions.md) | 使用 `--session` 的另一次调用 ID 为 `call_01a232bc209874ed93ffbbbd`；第二个进程读取原文件，仍能找到该助手请求与对应的 `toolResult` |
| 两份记录里的工具读了什么？ | 分别查看每份记录自己的工具参数和文本块 | 均读取上游 `README.md` 的第 13–15 行。三行正文是 `# Pi`、一个空行和对 Pi 的英文介绍；后面的提示行由工具追加 |

第一份采集显式使用 `--no-session`，适合查 API 实际传输了什么。第二份使用 `--session`，适合查状态怎样写入并被新进程读回。两次提示和文件相同，调用 ID 各自独立。排查自己的项目时也可以这样做：只在同一份运行里用相等的 ID 串联证据；跨运行比较任务内容、工作目录、版本和工具参数。

## 用现象找到负责的代码

| 实际看到的现象 | 首先检查什么 | 对应章节 |
| --- | --- | --- |
| 屏幕只出现半句话，或者工具参数只收到一半 | provider 的流式事件、最终停止原因、截断分支 | [模型协议](02-model-protocol.md)、[循环](03-agent-loop.md) |
| 模型选了 read，却读不到期望的文件 | 工具的工作目录、参数、错误结果、工具在哪个进程执行 | [编程工具](05-coding-tools.md)、[执行环境](15-sandbox.md) |
| 恢复对话后模型记不起很早的一次决定 | 当前会话分支、加载的项目说明、压缩后保留的消息 | [上下文装配](06-context-assembly.md)、[会话](07-sessions.md)、[压缩](08-compaction.md) |
| 有些安装有计划或子 Agent，自己的安装里找不到 | 已加载哪些扩展，当前活动工具表里有哪些名字 | [扩展](09-extensions.md)、[计划模式](16-plan-todo-checkpoint.md)、[子 Agent](17-subagents.md) |
| 工具调用结束了，界面还显示忙碌 | 等的是工具、底层运行，还是整个会话；是否仍有后续消息 | [长任务](18-long-running.md)、[SDK 与 RPC](19-sdk-rpc.md) |

Pi 上游 README 自己把交互方式、默认功能与扩展点列在一起。内置的模型循环随 Pi 运行；官方扩展示例要经过显式加载或自动发现，才能参与这次会话。这也是定位功能时最先值得确认的事实。

@pi README.md#L15-L21

## 常见问题

::: interview 为什么有时一次提问在轨迹里有多次模型请求？
第一次请求可以产生读文件等工具调用。执行得到的内容要通过后续请求才能被模型使用。完整任务的成本应累计这次运行中的所有模型请求。
:::

::: interview 排查 Agent 回答错误，从哪里查最省时间？
先找决定答案的那项材料。例如答案依赖 README，就查工具调用参数、执行结果与调用 ID，再查下一次请求有没有携带结果。如果文件压根没读到，优先看工具和工作区；材料已送回模型，才继续检查上下文和最终回答。
:::
