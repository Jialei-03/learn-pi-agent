---
motto: 读一个钩子，要找到它挂在哪个时刻，以及宿主收到结果后究竟做了什么。
learn:
  - 在上游事件类型中定位工具执行前、执行后和运行结束前这三个位置
  - 读懂课程适配器如何将 Pi 事件经标准输入交给外部程序
  - 从一份真实脚本看懂 Stop 如何让 Agent 多走一轮
prereq: 第 4、9 章
time: 25 分钟
---

假设助手最后只说了“改完了”。产品希望在结束前提醒它说明测试结果。把这句话写进系统提示，模型有机会照做；把检查接在宿主结束一次运行的代码上，Pi 就会在确定的时刻运行检查。这里要分清两层：**Pi 上游提供扩展事件，本课的 hooks 扩展把其中六种行为接成了外部命令协议。** 文中 `Stop`、`PreToolUse` 和 `hooks.json` 属于这个适配器。只安装原版 Pi 不会自动运行这些配置。

## Pi 还来得及改变什么

对照同一轮请求中可能经历的三个位置：

| Pi 事件 | 本课的命令钩子 | 此时还可以做什么 |
| --- | --- | --- |
| `tool_call` | `PreToolUse` | 检查已经校验的参数，阻止调用或在执行前调整参数 |
| `tool_result` | `PostToolUse` | 改变呈现给模型的结果、补充上下文；工具发生过的写入已在磁盘上 |
| `agent_before_settle` | `Stop` | 在运行最终结束前补入记录、要求再发一次模型请求 |

Pi 给最后一个事件定义了真实的返回结构。看 `BoundaryResult` 中两个带问号的字段：`entries?` 是可选的条目数组，`continue?` 是可选的布尔值。处理函数可以只提供自己要修改的部分。`agent_settled` 则是后续的最终通知，适合显示“已完成”；要续跑得使用更早的事件。

@pi packages/coding-agent/src/core/extensions/types.ts#L1035-L1053

一个完全在进程内运行的上游例子是 `confirm-destructive.ts`。它在 `session_before_switch` 收到事件，询问用户，再通过 `{ cancel: true }` 让 Pi 取消切换。这里没有配置文件或外部命令，事件和返回值直接连接到 Pi 的决定。

@pi packages/coding-agent/examples/extensions/confirm-destructive.ts#L10-L25

## 一次事件怎样送到外部脚本

课程适配器先在 `session_start` 加载用户目录的配置。只有当前项目已获信任时，才一并加载项目的 `.pi/hooks.json`。适配器按事件名找到匹配的命令。对一次工具事件，输入包括工作目录、会话 ID、工具名称、参数和本次工具调用的 ID。

@code extensions/hooks/index.ts#L25-L44

@code extensions/hooks/index.ts#L67-L78

代码中的 `tool_use_id: event.toolCallId` 是给**同一个值换字段名**。这是为了让外部命令按适配器支持的协议读取数据。与第 12 章 MCP 客户端另造一个 JSON-RPC 请求 ID 的情况不同，这里没有生成新编号。

`runCommand` 启动子进程，把事件对象序列化成 JSON 写到 stdin，从 stdout 和 stderr 收集结果。`child.stdin.end(...)` 同时表示这次输入发送完毕，外部脚本可以读到结尾再解析。一项事件可匹配多条命令，`runHooks` 按命令去重，用 `Promise.all` 等待它们都完成。多个命令之间没有“前一个执行完才能启动下一个”的顺序保证。

@code extensions/hooks/protocol.ts#runCommand collapse=true

@code extensions/hooks/protocol.ts#runHooks

### 钩子改了 limit，工具为什么会用新值？

从一个只读例子看两个参数体系。本地调用本课适配器的 `toClaudeTool` 和 `fromClaudeInput`，用 `/project` 作工作目录，让一个前置钩子把单次读取的行数从 20 调到 2。这两个函数只转换数据，这一步没有打开文件。

| 参数走到哪里 | 这一层拿到的值 |
| --- | --- |
| Pi 的 `read` 请求 | `{"path":"README.md","offset":4,"limit":20}` |
| 外部钩子收到的 `tool_input`（工具名为 `Read`） | `{"file_path":"/project/README.md","offset":4,"limit":20}` |
| 钩子在 `updatedInput` 中交回完整参数，把 `limit` 改成 2；适配器翻译回 Pi 格式 | `{"path":"/project/README.md","offset":4,"limit":2}` |

@code extensions/hooks/index.ts#L79-L84

`Object.assign(input, next)` 会把 `next` 的键值写回原对象。前一行先删光这个对象的旧键，两步加在一起，类似 Python 的 `input_dict.clear()` 后接 `input_dict.update(next_dict)`。保留对象身份很重要：Agent 循环把校验后的 `validatedArgs` 交给钩子，会话层将它原样放进 `event.input`。改变这个对象里的 `limit` 后，同一对象随后又作为工具的参数使用。若钩子只交回 `{"limit":2}`，原来的路径也会随旧键一起被清掉。因此这个适配器要求 `updatedInput` 携带这次工具调用所需的完整参数。

@pi packages/coding-agent/src/core/agent-session.ts#L683-L690

@pi packages/agent/src/agent-loop.ts#L734-L745

@pi packages/agent/src/agent-loop.ts#L774-L779

## 一份现成的 Stop 脚本如何续跑

本仓库有一份很小的外部脚本，正好可以从头读到尾。

@code labs/fixtures/hooks/require-tests.mjs

`for await (const chunk of process.stdin)` 类似 Python 的 `async for chunk in stream`，可以分几次接收输入。攒齐后，`JSON.parse(raw)` 把文本转成对象，`const { stop_hook_active, last_assistant_message } = ...` 从对象取出两个同名字段。脚本检查上一条助手文字。第一次收尾而且文字未提到测试通过时，它向 stdout 写一条带 `decision` 和 `reason` 的 JSON。

这份脚本实际检查的是**助手回复中的措辞**。它没有运行测试，也没有读取测试程序的退出码。若目的是判断测试真的通过，证据应来自测试进程或 CI 的结果。这一区别仅看“结束之前请先运行 npm test”那句提醒是看不出来的。

接下来轮到适配器解释脚本的输出。它订阅 `agent_before_settle`，取出 `verdict.block`，设置 `stopHookActive = true`，再返回已有条目加上一条解释以及 `continue: true`。`[...event.entries, 新条目]` 用 Python 可理解为 `[*entries, new_entry]`，得到一个新列表。

@code extensions/hooks/index.ts#L103-L117

Pi 的会话层将边界条目写入会话，再检查这些改动是否为继续请求提供了有效上下文。下一次收尾时，脚本看到 `stop_hook_active` 为真就放行。这个标记需要钩子配合读取；一个无条件要求继续的外部脚本仍可能导致重复调用。

@pi packages/coding-agent/src/core/agent-session.ts#L2039-L2061

```mermaid
sequenceDiagram
  participant P as Pi 会话
  participant E as hooks 扩展
  participant H as 外部脚本
  P->>E: agent_before_settle
  E->>H: stdin 传入上一条助手文字和标记
  H-->>E: stdout 给出 block 和理由
  E-->>P: 附上一条说明，请求继续
  P->>P: 检查上下文，再发模型请求
```

## 输入、输出和故障

`PreToolUse` 分支可以返回阻止理由或要求确认。适配器只在有界面时询问；如果需要确认却无法取得确认，会返回 `block: true`。`PostToolUse` 此时已经拿到了执行结果，适合追加说明或改写给模型看的文字。

@code extensions/hooks/index.ts#L87-L100

查看故障要读适配器的 `interpret`。退出码 2 被解释为阻止，但不同事件的“阻止”有不同含义：执行前可以阻止工具，执行后只能把说明放入上下文。其他非零退出默认记为故障提示；配置了适配器自己的 `onFailure: "block"` 时，非零退出也进入阻止分支。stdout 的机器结果和 stderr 的诊断信息分开，便于程序判断和用户排查。

@code extensions/hooks/protocol.ts#L93-L96

## 常见问题

::: interview 为什么使用外部程序，而不直接写 TypeScript 回调？
Pi 的回调可以直接读写事件对象。外部程序用 JSON 和退出状态同宿主交流，因此也可用 Python 或其他语言实现，代价是多一次进程启动、序列化和错误处理。本章的适配器只实现了源码列出的六类命令事件。
:::

::: interview 刚做完一次写入，后置钩子说失败，文件会自动恢复吗？
后置钩子能改变 Agent 下一步看到的结果，已经产生的文件变动需要单独处理。需要在写入前作决定的规则应接到执行前，系统级限制则由操作系统或隔离环境承担。
:::
