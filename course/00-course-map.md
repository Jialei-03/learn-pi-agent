---
learn:
  - 从终端的一句提问追到真正读取 README 的代码
  - 分清模型回复、工具结果、界面事件和磁盘上的会话记录
  - 用 Python 的列表和 async 函数读懂 Pi 的第一段 TypeScript
prereq: 认识函数和列表即可；学过 Python 可以直接读
time: 15 分钟
---

你在 Pi 的终端问「README 讲了什么？」模型服务收到的是网络请求，README 却在你的电脑上。**文件内容究竟在哪一步进入了对话？** 当助手回复里出现 `read` 调用时，Pi 才有机会在本机打开文件。它把读出的内容加进消息历史，下一次模型请求才能带上这些文字。

这条路贯穿全课。源码固定在 [Pi v1.5.0 的提交 `f9a2636`](https://github.com/earendil-works/pi/tree/f9a26365568127461c47a07a37dcb42c140a3ac5)。网页直接展示源码、图解和已有的运行记录，打开第 1 章即可开始阅读。

## 一个 Coding Agent 由什么组成

<figure class="diagram">
<svg viewBox="0 0 760 470" role="img" aria-label="Pi 的四层结构">
  <defs>
    <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--signal)"/></marker>
  </defs>
  <g font-size="12.5">
    <!-- 层标签 -->
    <g fill="var(--muted)" font-size="12" font-weight="700" letter-spacing=".06em">
      <text x="16" y="52">界面</text><text x="16" y="152">产品</text><text x="16" y="282">循环</text><text x="16" y="392">模型</text>
    </g>
    <!-- 界面层 -->
    <rect x="70" y="22" width="540" height="56" rx="10" fill="var(--bg-soft)" stroke="none"/>
    <text x="596" y="40" fill="var(--muted)" font-size="11" class="mono" text-anchor="end">packages/tui · coding-agent/src/modes</text>
    <g fill="var(--bg)" stroke="var(--line-2)" stroke-width="1">
      <rect x="84" y="47" width="118" height="24" rx="6"/><rect x="212" y="47" width="118" height="24" rx="6"/><rect x="340" y="47" width="118" height="24" rx="6"/><rect x="468" y="47" width="128" height="24" rx="6"/>
    </g>
    <g fill="var(--ink)" text-anchor="middle"><text x="143" y="63">终端交互 TUI</text><text x="271" y="63">print / json</text><text x="399" y="63">RPC 模式</text><text x="532" y="63">TypeScript SDK</text></g>

    <!-- 产品层 -->
    <rect x="70" y="100" width="540" height="120" rx="10" fill="var(--bg-soft)" stroke="none"/>
    <text x="596" y="118" fill="var(--muted)" font-size="11" class="mono" text-anchor="end">packages/coding-agent/src/core</text>
    <rect x="84" y="128" width="512" height="34" rx="7" fill="var(--ink)"/>
    <text x="340" y="150" fill="var(--paper)" text-anchor="middle" font-weight="700">AgentSession：把下面所有东西组装起来，处理重试、压缩、持久化</text>
    <g fill="var(--bg)" stroke="var(--line-2)" stroke-width="1">
      <rect x="84" y="172" width="96" height="36" rx="6"/><rect x="188" y="172" width="96" height="36" rx="6"/><rect x="292" y="172" width="96" height="36" rx="6"/><rect x="396" y="172" width="96" height="36" rx="6"/><rect x="500" y="172" width="96" height="36" rx="6"/>
    </g>
    <g fill="var(--ink)" text-anchor="middle"><text x="132" y="194">工具</text><text x="236" y="194">上下文</text><text x="340" y="194">会话 JSONL</text><text x="444" y="194">压缩</text><text x="548" y="194">扩展 / MCP</text></g>

    <!-- 循环层 -->
    <rect x="70" y="244" width="540" height="72" rx="10" fill="var(--bg-soft)" stroke="none"/>
    <text x="596" y="262" fill="var(--muted)" font-size="11" class="mono" text-anchor="end">packages/agent（pi-agent-core）</text>
    <g fill="var(--bg)" stroke="var(--line-2)" stroke-width="1"><rect x="84" y="272" width="240" height="32" rx="6"/></g>
    <rect x="336" y="272" width="260" height="32" rx="6" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="1.2"/>
    <g text-anchor="middle"><text x="204" y="292" fill="var(--ink)">Agent：状态、队列、取消、事件</text><text x="466" y="292" fill="var(--accent-ink)" font-weight="700">runLoop：模型 ⇄ 工具 的循环</text></g>

    <!-- 模型层 -->
    <rect x="70" y="340" width="540" height="72" rx="10" fill="var(--bg-soft)" stroke="none"/>
    <text x="596" y="358" fill="var(--muted)" font-size="11" class="mono" text-anchor="end">packages/ai（pi-ai）</text>
    <g fill="var(--bg)" stroke="var(--line-2)" stroke-width="1"><rect x="84" y="368" width="200" height="32" rx="6"/><rect x="296" y="368" width="300" height="32" rx="6"/></g>
    <g fill="var(--ink)" text-anchor="middle"><text x="184" y="388">统一消息与流式事件</text><text x="446" y="388">Provider 适配：Anthropic / OpenAI / …</text></g>

    <!-- 外部 -->
    <rect x="300" y="432" width="160" height="28" rx="14" fill="var(--ink)"/>
    <text x="380" y="451" fill="var(--paper)" text-anchor="middle" font-weight="700">模型服务的 HTTP API</text>

    <!-- 旁路包 -->
    <text x="640" y="40" fill="var(--muted)" font-size="11" font-weight="700" letter-spacing=".06em">其他相关包</text>
    <g fill="none" stroke="var(--line-2)" stroke-dasharray="3 3">
      <rect x="636" y="50" width="110" height="30" rx="6"/><rect x="636" y="88" width="110" height="30" rx="6"/><rect x="636" y="126" width="110" height="30" rx="6"/><rect x="636" y="164" width="110" height="30" rx="6"/><rect x="636" y="202" width="110" height="30" rx="6"/><rect x="636" y="240" width="110" height="30" rx="6"/>
    </g>
    <g fill="var(--ink-2)" text-anchor="middle" class="mono" font-size="11.5"><text x="691" y="69">mcp</text><text x="691" y="107">codemode</text><text x="691" y="145">schema</text><text x="691" y="183">durable</text><text x="691" y="221">telemetry</text><text x="691" y="259">evals</text></g>

    <!-- 请求路径 -->
    <g stroke="var(--accent)" stroke-width="1.5" fill="none" marker-end="url(#arr)">
      <path d="M143 71 V128"/><path d="M200 162 V272"/><path d="M466 304 V368"/><path d="M380 400 V432"/>
    </g>
    <g fill="var(--signal)" font-weight="700" font-size="12"><text x="150" y="93">① prompt</text><text x="207" y="236">② agent.prompt</text><text x="473" y="332">③ streamSimple</text><text x="388" y="424">④ HTTP</text></g>
  </g>
</svg>
<figcaption>Pi 的四层结构。橙色箭头是一次请求向下走的路径；会话层通过事件接收进展。</figcaption>
</figure>

| 你关心的问题 | 负责这件事的代码 | 对应章节 |
| --- | --- | --- |
| 用户的文字怎样进入会话？ | 终端界面接收输入，产品层的 `AgentSession` 处理命令、模板和会话状态 | [第 1 章](01-from-api-to-agent.md)、[第 19 章](19-sdk-rpc.md) |
| 谁决定下一步还要不要问模型？ | `packages/agent` 的循环检查助手消息里的工具调用、待处理消息和结束条件 | [第 3 章](03-agent-loop.md) |
| 谁读了电脑上的文件？ | `packages/coding-agent/src/core/tools/read.ts` 里的工具实现 | [第 4 章](04-tool-system.md)、[第 5 章](05-coding-tools.md) |
| 发给不同服务商的数据长什么样？ | `packages/ai` 的模型适配器把 Pi 的消息转成服务商接受的请求，再解析响应 | [第 2 章](02-model-protocol.md) |

## 一次回车经过哪些代码

第 1 章的 Pi CLI 实录中，第一轮请求读 README 第 13–15 行，第二轮收到工具结果并回答。先沿着 Pi 源码看看这两次请求之间发生了什么。图的界面部分展示交互式终端如何订阅事件；录制时使用的是同一款 CLI 的 JSON 模式，可以直接读到它输出的事件。

1. **收到输入。** [`AgentSession.prompt()`](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/coding-agent/src/core/agent-session.ts#L2113) 处理输入事件、命令和模板。普通提问进入本次会话，随后由 [`this.agent.prompt(messages)`](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/coding-agent/src/core/agent-session.ts#L1920) 交给循环层。
2. **准备本次运行。** [`runAgentLoop()`](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/agent/src/agent-loop.ts#L111) 把新输入接到已有消息后面，发出开始事件，再进入 `runLoop()`。
3. **发送模型请求。** [`streamAssistantResponse()`](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/agent/src/agent-loop.ts#L390) 准备模型能接收的消息，调用相应的适配器。这次的 [OpenAI 兼容适配器](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/ai/src/api/openai-completions.ts#L365-L385) 组装并发送 HTTP 请求。服务端可以在同一条响应里陆续发来多个事件，这种传输方式叫 SSE（Server-Sent Events）。
4. **读文件。** 第一轮响应里确实有一个完整的 `read` 调用。[循环的分支](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/agent/src/agent-loop.ts#L267) 把调用交给工具执行流程。文本文件的[读取操作](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/coding-agent/src/core/tools/read.ts#L154)发生在工具内部。
5. **把结果带回去。** 同一分支的 `currentContext.messages.push(result)` 让下一次请求可以带上读取结果。这时模型才有文件内容可供总结。
6. **显示和保存。** 界面在运行过程中就能收到事件。对于普通对话消息，会话层收到 `message_end` 后把完成的消息交给 [`sessionManager.appendMessage()`](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/coding-agent/src/core/agent-session.ts#L1163)。所以屏幕上文字逐步出现，和会话里多出一条完整消息，是两个时点。

::: steps 一次回车从界面走到模型再走回来
--- **产品层接住输入。** `AgentSession.prompt()` 先检查这是不是 `/命令`，再展开提示模板，把文字包装成一条 user 消息，交给循环层的 `agent.prompt()`。
%%{init: {"sequence":{"width":110,"actorMargin":10,"messageFontSize":14,"noteFontSize":13,"actorFontSize":13,"mirrorActors":false,"boxMargin":6,"messageMargin":28,"noteMargin":6}}}%%
sequenceDiagram
  participant U as 界面
  participant S as AgentSession
  participant L as runLoop
  participant P as packages/ai
  participant H as 模型 API
  rect rgb(255, 230, 213)
    U->>S: 读取 README 的第 13–15 行
    Note over S: 不是 /命令<br/>展开提示模板<br/>包成 user 消息
    S->>L: agent.prompt()
  end
--- **循环层准备一次运行。** `Agent.prompt()` 创建取消信号、标记“正在运行”，再调用 `runAgentLoop()`，后者把一切交给 `runLoop()`。
%%{init: {"sequence":{"width":110,"actorMargin":10,"messageFontSize":14,"noteFontSize":13,"actorFontSize":13,"mirrorActors":false,"boxMargin":6,"messageMargin":28,"noteMargin":6}}}%%
sequenceDiagram
  participant U as 界面
  participant S as AgentSession
  participant L as runLoop
  participant P as packages/ai
  participant H as 模型 API
  U->>S: 读取 README 的第 13–15 行
  Note over S: 不是 /命令<br/>展开提示模板<br/>包成 user 消息
  S->>L: agent.prompt()
  rect rgb(255, 230, 213)
    Note over L: 创建取消信号<br/>标记正在运行
    L->>L: runAgentLoop<br/>进入 runLoop
  end
--- **循环开始转。** `runLoop` 把上下文交给 `streamAssistantResponse()`，它调用模型层的流式函数；OpenAI 兼容适配器把统一格式的消息翻译成请求体，发出 HTTP 请求。
%%{init: {"sequence":{"width":110,"actorMargin":10,"messageFontSize":14,"noteFontSize":13,"actorFontSize":13,"mirrorActors":false,"boxMargin":6,"messageMargin":28,"noteMargin":6}}}%%
sequenceDiagram
  participant U as 界面
  participant S as AgentSession
  participant L as runLoop
  participant P as packages/ai
  participant H as 模型 API
  U->>S: 读取 README 的第 13–15 行
  Note over S: 不是 /命令<br/>展开提示模板<br/>包成 user 消息
  S->>L: agent.prompt()
  Note over L: 创建取消信号<br/>标记正在运行
  L->>L: runAgentLoop<br/>进入 runLoop
  rect rgb(255, 230, 213)
    L->>P: streamSimple
    P->>H: 翻译成请求体<br/>发出 HTTP
  end
--- **模型要求读文件。** 返回的 SSE 流被适配器组装回统一格式；这条助手消息里有一个 `read` 工具调用。
%%{init: {"sequence":{"width":110,"actorMargin":10,"messageFontSize":14,"noteFontSize":13,"actorFontSize":13,"mirrorActors":false,"boxMargin":6,"messageMargin":28,"noteMargin":6}}}%%
sequenceDiagram
  participant U as 界面
  participant S as AgentSession
  participant L as runLoop
  participant P as packages/ai
  participant H as 模型 API
  U->>S: 读取 README 的第 13–15 行
  Note over S: 不是 /命令<br/>展开提示模板<br/>包成 user 消息
  S->>L: agent.prompt()
  Note over L: 创建取消信号<br/>标记正在运行
  L->>L: runAgentLoop<br/>进入 runLoop
  L->>P: streamSimple
  P->>H: 翻译成请求体<br/>发出 HTTP
  rect rgb(255, 230, 213)
    H-->>P: SSE 流
    P-->>L: 助手消息<br/>含 read 调用
  end
--- **执行工具，再转一圈。** `executeToolCalls()` 执行 `read`，结果追加到上下文，然后再发一次模型请求。在这个例子里，下一条回复只有文字，队列也空了。
%%{init: {"sequence":{"width":110,"actorMargin":10,"messageFontSize":14,"noteFontSize":13,"actorFontSize":13,"mirrorActors":false,"boxMargin":6,"messageMargin":28,"noteMargin":6}}}%%
sequenceDiagram
  participant U as 界面
  participant S as AgentSession
  participant L as runLoop
  participant P as packages/ai
  participant H as 模型 API
  U->>S: 读取 README 的第 13–15 行
  Note over S: 不是 /命令<br/>展开提示模板<br/>包成 user 消息
  S->>L: agent.prompt()
  Note over L: 创建取消信号<br/>标记正在运行
  L->>L: runAgentLoop<br/>进入 runLoop
  L->>P: streamSimple
  P->>H: 翻译成请求体<br/>发出 HTTP
  H-->>P: SSE 流
  P-->>L: 助手消息<br/>含 read 调用
  rect rgb(255, 230, 213)
    L->>L: executeToolCalls<br/>执行 read
    Note over L: 结果进上下文<br/>回到第 3 步
  end
--- **界面收到更新。** 每一步循环都发出事件；`AgentSession` 订阅它们：界面据此实时刷新，普通消息完成时，交给会话管理器记录。
%%{init: {"sequence":{"width":110,"actorMargin":10,"messageFontSize":14,"noteFontSize":13,"actorFontSize":13,"mirrorActors":false,"boxMargin":6,"messageMargin":28,"noteMargin":6}}}%%
sequenceDiagram
  participant U as 界面
  participant S as AgentSession
  participant L as runLoop
  participant P as packages/ai
  participant H as 模型 API
  U->>S: 读取 README 的第 13–15 行
  Note over S: 不是 /命令<br/>展开提示模板<br/>包成 user 消息
  S->>L: agent.prompt()
  Note over L: 创建取消信号<br/>标记正在运行
  L->>L: runAgentLoop<br/>进入 runLoop
  L->>P: streamSimple
  P->>H: 翻译成请求体<br/>发出 HTTP
  H-->>P: SSE 流
  P-->>L: 助手消息<br/>含 read 调用
  L->>L: executeToolCalls<br/>执行 read
  Note over L: 结果进上下文<br/>回到第 3 步
  rect rgb(255, 230, 213)
    L-->>S: message_end<br/>tool_execution_end<br/>turn_end …
    S-->>U: 刷新界面
    Note over S: 写入会话文件
  end
:::

### 到底是哪一行代码读到了文件？

上面的图里写着「执行 read」。把这一步放大，高亮的两行就是 Pi 处理文本文件时实际做的事。第一行等待读取字节，第二行按 UTF-8 把字节解码成文字，类似 Python 的 `Path(path).read_bytes().decode("utf-8")`。

@pi packages/coding-agent/src/core/tools/read.ts#L154-L156 hl=154-155

可以先在终端运行 `pi --version`。本课程与这次实际运行使用的版本都是 `1.5.0`。想知道终端里的 `pi` 究竟启动了谁，可以查看官方包清单。`name` 和 `version` 分别给出包名和版本，`bin.pi` 将命令名指向已打包的 CLI 入口。Node 启动那个入口以后，才会依照所选模式创建会话、装配工具并接收问题。

@pi packages/coding-agent/package.json#L1-L12 hl=2-3,9-11

要观察一次真的文件读取，可以直接阅读[第 1 章](01-from-api-to-agent.md)的运行记录。先找助手提出的 `read`，再找同一 ID 的工具结果。前者只有“要打开哪个文件”的参数，后者才带有读到的正文。

## 用 Python 的思路读第一段 TypeScript

这是刚才第 2 步。先看它准备的两个数组，再看最后一行返回哪个数组。

@pi packages/agent/src/agent-loop.ts#L111-L135 hl=119-124,133-134

- `prompts: AgentMessage[]` 表示参数是一组消息，类似 Python 的 `prompts: list[AgentMessage]`。`declareToolChanges` 会检查本次可用工具是否有变化，必要时把变化写进系统消息，因此 `initialMessages` 可能还包含工具声明。
- `[...initialMessages]` 类似 Python 的 `list(initial_messages)`，创建新的列表，元素仍指向同一批消息。`newMessages` 用来收集**这次运行新增**的消息。
- `[...context.messages, ...initialMessages]` 类似 Python 的 `[*history, *initial_messages]`，把两组消息接在一起。因此 `currentContext.messages` 还包括以往的对话，让模型可以接着聊。
- `await emit({ type: "agent_start" })` 通知订阅者运行开始。`{ type: "agent_start" }` 是一个带 `type` 字段的对象，可以先当作 Python 字典来读。
- `await runLoop(...)` 等待循环完成。`Promise<AgentMessage[]>` 写在函数签名里，表示调用者用 `await` 等到的结果是一组消息。最后的 `return newMessages` 只交回这次新增的部分。

例如，用户先问项目用途，再问「它怎么启动？」第二次运行需要第一问的历史作上下文。把本次输出交给调用者时，又要避免把第一问的消息重复算一遍。源码里保留两个数组，就能同时满足这两件事。

## 哪些能力随 Pi 提供

| 能力 | 在 v1.5.0 的哪里 | 阅读时要留意什么 |
| --- | --- | --- |
| 工具循环、会话存储、系统提示 | Pi 核心包 | 这些路径参与处理普通的聊天请求。 |
| MCP 外部工具接入 | 随 Pi 发布的内置扩展 | 注册表中标有 `builtin: true`。连接哪些服务器取决于配置。 |
| 子 Agent、Plan Mode、权限确认、Git 检查点 | 上游的 `examples/extensions/` | 这些代码展示 Pi 的扩展 API 能做到什么；是否生效取决于是否加载相应扩展。 |
| 项目协作说明 | 工作目录或其祖先目录中的 `AGENTS.md` 等文件 | 由资源加载器读取，作为系统提示的一部分发给模型；发现顺序见第 6 章。 |

这是 MCP 等内置扩展的注册位置。数组里每个对象描述一个扩展，`factory` 指向创建扩展的函数。

@pi packages/coding-agent/src/extensions/index.ts#L7-L14 hl=11-13

## 从哪里继续读

- **想知道 Agent 怎么读文件。** 从[第 1 章](01-from-api-to-agent.md)开始。第 2 章追一次真实 API 返回的工具调用 ID，第 3 章读 Pi 怎样决定继续或停下。
- **想知道关掉终端后为什么还能续聊。** [第 7 章](07-sessions.md)讲磁盘上的 JSONL 会话树，[第 8 章](08-compaction.md)讲历史超过模型窗口后怎样选摘要与最近消息。
- **想把 Pi 接到 Python 或自己的界面。** [第 19 章](19-sdk-rpc.md)讲 RPC 和 TypeScript SDK。RPC 让另一个进程通过标准输入输出与 Pi 交换一行一条的 JSON；SDK 让 TypeScript 程序在同一进程里创建会话、订阅事件。

正文的 **Pi v1.5.0** 代码框可直接打开对应提交与行号。标为上游扩展示例的代码来自同一个提交的示例目录。第 1、2 章把 Pi CLI 的工具事件和模型接口实际返回的字段放在一起，可以沿着同一次读取在两种记录里找同一个调用 ID。

## 常见问题

::: interview 一句话为什么会引起多次模型请求？
第一轮模型看到了提问和工具说明，可以请求 Pi 打开一个文件。Pi 执行完工具，把结果加入历史，再次请求模型。第二轮模型才看到了文件内容，也可能根据内容继续请求另一个文件。
:::

::: interview SSE、遥测和评测分别在看什么？
SSE 描述服务器怎样把一条响应拆成事件陆续发给客户端。遥测（telemetry）描述一次运行中发生了什么，例如模型请求花了多久。评测（evals）用给定任务和判定标准检查运行结果，例如修完后测试是否通过。前者见[第 2 章](02-model-protocol.md)，后两者见[第 20 章](20-evals.md)。
:::
