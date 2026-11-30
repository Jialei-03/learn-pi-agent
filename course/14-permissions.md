---
motto: “工具可用”“这次调用获准”“操作系统允许写入”是三个不同的判断。
learn:
  - 从上游 protected-paths 扩展追踪一次文件修改如何被拦下
  - 看懂本课可选规则扩展中的 allow、ask、deny 和会话范围
  - 分清工具审批、项目信任和操作系统隔离各负责哪一层
prereq: 第 4、9、13 章
time: 25 分钟
---

假设助手打算修改项目中的 `.env`。这时需要问三个很具体的问题：Pi 是否启用了 `edit` 工具，这一次 `edit` 是否被扩展拦下，启动 Pi 的系统账户能否写那个文件。Pi v1.5.0 默认允许工具使用该账户已有的权限，不会对每个工具调用自动弹窗。下面从一个上游示例开始，看看弹窗或拒绝究竟是怎么加进去的。

@pi packages/coding-agent/docs/security.md#L3-L7

## 上游示例怎样拒绝一次 edit

@pi packages/coding-agent/examples/extensions/protected-paths.ts#L10-L29

这是 Pi 仓库随附的**示例扩展**。加载后，`pi.on("tool_call", ...)` 订阅每次工具执行前的事件。假设这次工具名是 `edit`，参数里的 `path` 是 `.env`，按源代码执行会发生以下事情：

1. 工具名属于 `write` 或 `edit`，通过第一个筛选条件。其他工具从这个监听者返回 `undefined`。
2. `protectedPaths.some((p) => path.includes(p))` 检查是否有任一受保护字符串包含在路径里。Python 可写成 `any(p in path for p in protected_paths)`。这是字符串匹配，连 `.env.example` 也会命中。
3. 命中时，如果 `ctx.hasUI` 为真，给界面发一条提醒。随后返回 `{ block: true, reason: ... }`。拒绝在 `if (ctx.hasUI)` 外面，所以即使没有界面，结果也一样。
4. Agent 循环读到 `beforeResult?.block`，将理由装进立即返回的错误结果。被拒绝的工具没有执行，模型下一步能收到失败理由。

@pi packages/agent/src/agent-loop.ts#L751-L767

这里的 `as string` 是 TypeScript 的类型断言，含义是“后续按字符串使用这一项”。这几个字不会在运行时把值转换成字符串。Agent 循环本身先按工具的参数定义做校验，再进入执行前回调。

@pi packages/agent/src/agent-loop.ts#L734-L748

## 规则从哪里来，谁执行它

有时我们希望“项目里的普通修改询问一次，某些目录中的文件始终不能改”。本课程仓库的 `extensions/permissions` 是一个可选规则扩展，挂在与上游示例相同的 `tool_call` 事件。下表里的规则语法、`/permissions` 和会话授权都属于**这份扩展**。

@figure assets/course/ch14-permissions.png 本课规则扩展根据工具和参数计算本次决定

会话启动时，扩展读用户目录的 `permissions.json`。项目已获信任时，额外读取项目的 `.pi/permissions.json`。如果某条规则禁止整个工具，它还会把该工具从活动工具列表中去除；只限制某些路径的规则，则必须等请求带来了具体的路径才能判断。

@code extensions/permissions/index.ts#L24-L38

当模型请求修改 `src/app.ts`，`decidePermission` 收到的是工具名、输入对象及当前规则和模式。对这种文件操作，先看对应工具和路径的 `deny`，再看 `ask`，再看 `allow`。默认模式下，若都未命中，在工作目录内修改普通文件会得到 `ask`。其他模式还有自己的限制。

@code extensions/permissions/rules.ts#L264-L284

| 决定 | 适配器返回给 Pi 的内容 | 后续行为 |
| --- | --- | --- |
| `allow` | 直接 `return` | 此扩展没有阻止；后续监听者仍可判断 |
| `deny` | `{ block: true, reason }` | Pi 生成错误结果 |
| `ask`，有界面 | 等待“允许一次、本会话都允许、拒绝” | 依用户选择决定本次调用 |
| `ask`，无界面 | `{ block: true, reason }` | 给出无法取得确认的原因 |

@code extensions/permissions/index.ts#L41-L56

“本会话都允许”不会把整个 Agent 切到全放行。这个实现调用 `suggestRules`，将生成的规则加入内存数组 `sessionRules`。对文件编辑，它生成以当前目录为基准的 `Edit(/**)`，范围会覆盖工作目录内后续符合条件的编辑和写入，**比只同意眼前这一个文件要宽**。已有的拒绝规则仍先判断。

@code extensions/permissions/rules.ts#L329-L338

`rules: [...rules, ...sessionRules]` 像 Python 把两个列表展开后合在一起。每次新调用都会重新组合，所以刚加入的批准对下一次生效。它没有写回用户配置文件。

## 工具列表中的 disabled 到底限制了什么？

上游另有一个可选扩展 `examples/extensions/tools.ts`。加载后，用户可以在交互终端输入 `/tools`。这条命令列出 `pi.getAllTools()` 返回的已配置工具，再按名称是否位于启用集合中显示 `enabled` 或 `disabled`。

@pi packages/coding-agent/examples/extensions/tools.ts#L66-L85 hl=67-72,76,80-84

假设你在这里关闭 `edit`。这个扩展从集合里移除 `edit`，调用 `pi.setActiveTools(...)` 并把选择记入当前会话。Pi 随后按新的工具表重建系统提示，下一轮才采用这套配置。此时扩展还没有见到任何文件名，自然也无从判断某个文件能否修改。

@pi packages/coding-agent/src/core/agent-session.ts#L1548-L1566 hl=1550-1555,1563-1566

所以诊断「模型为什么没有编辑」时，先看发生到了哪一步。如果 `edit` 已在工具选择器中关闭，应该查这一轮可用的工具；如果记录里已经有了 `edit` 请求和权限扩展返回的拒绝理由，就查命中的规则；如果工具已经运行并报告 `EACCES`，再查运行账户对目标路径的访问权限。这三处各自能回答一个具体问题。

## 当输入是路径或整条命令

对路径规则，仅看两个字符串是不是同一个前缀不够。macOS 上一个目录可能通过符号链接有多个名字，新建文件时目标本身又尚不存在。扩展中的 `realish` 对已有路径取真实路径；目标尚不存在时，先解析已有上级，再接回文件名。`matchPath` 同时考虑规则的起点和相对路径。判断依据比上游演示性的包含匹配更细，但仍是工具执行前的一次应用层判断。

@code extensions/permissions/rules.ts#realish

命令情况还多一层。比如 `npm run lint && npm run test` 包含两个操作，第一项获准并不能代替第二项。规则引擎拆分、归类并分别判断子命令；没有充分信息时，默认模式会要求确认。审批发生在工具入口，它能读取工具名、参数等已知信息，无法据此证明之后每个进程的全部效果。

## 项目信任、工具审批和隔离

| 想确认的事 | 去哪里看 |
| --- | --- |
| 这个项目能否在启动时自动加载自己提供的扩展或 MCP 配置？ | Pi 的项目信任决策 |
| 本次具体工具调用需要询问用户、拒绝还是放行？ | 已加载的权限扩展、输入、模式与用户选择 |
| 程序实际上能打开哪些文件、访问哪些服务？ | 操作系统账户、挂载、网络权限和隔离环境 |

工作目录决定默认从哪里找文件，对普通进程本身没有“只能访问这个目录”的含义。上游文档还区分了将整个 Pi 放进隔离环境，和仅把内置工具放进去这两种做法。后者仍把 Pi 进程与其他扩展留在外面；看清这两种部署的范围，才知道用户确认或程序错误会影响哪里。

@pi packages/coding-agent/docs/security.md#L11-L23

## 常见问题

::: interview 批准项目之后，是不是今后所有编辑都自动获准？
项目信任负责选择启动时加载哪些项目资源。项目可以加载权限扩展，扩展又可以对某次编辑要求单独确认。操作系统仍按进程账户检查实际访问权限。
:::

::: interview 用户没有看见弹窗，怎样判断是允许还是拒绝？
要读当前处理函数的分支。上游 protected-paths 示例无需询问，受保护路径会直接拒绝。本课扩展在命中 allow 时也可以直接通过，在需要 ask 却没有界面时则拒绝。因此，看工具结果的错误状态和理由比只看有没有弹窗更准确。
:::
