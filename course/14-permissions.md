---
motto: “工具可用”“这次调用获准”“操作系统允许写入”是三个不同的判断。
learn:
  - 从上游 protected-paths 扩展追踪一次文件修改如何被拦下
  - 比较官方两个示例，区分直接拒绝和等待用户确认的分支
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

## 另一个官方示例为什么有时会询问用户？

Pi 的 `permission-gate.ts` 也接在 `tool_call` 上，但它检查的是 `bash` 的命令文字。先读筛选条件，再读需要确认时的分支。这份示例可通过 `pi -e <扩展路径>` 显式加载。[上游 permission-gate.ts 全文](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/coding-agent/examples/extensions/permission-gate.ts#L10-L33)

@pi packages/coding-agent/examples/extensions/permission-gate.ts#L13-L28

| 按上游代码检查的输入或状态 | 这个处理函数会返回什么 |
| --- | --- |
| 工具名是 `read` | 第一个 `if` 直接返回 `undefined`，留给 Pi 继续处理 |
| 工具名是 `bash`，命令是 `pwd` | 三个正则表达式均未命中，函数最终返回 `undefined` |
| 命令文字命中示例规则，且 `ctx.hasUI` 为假 | 返回 `block: true`，说明缺少可用于确认的界面 |
| 命中且有界面，用户选择 `No` 或关闭选择框 | `choice !== "Yes"` 成立，理由是 `Blocked by user` |
| 命中且选择 `Yes` | 离开条件分支，示例对此次调用不再阻止 |

`dangerousPatterns.some((p) => p.test(command))` 读作“这些正则表达式中只要有一个匹配整段命令文字”。这个示例没有解析 shell 抽象语法树，因此命中文本描述的是一次提醒规则。对照前面 `protected-paths` 的 `some` 可以看出，两者都在工具执行前检查输入，一份匹配文件路径，另一份匹配命令文本；处理无界面情况的方式取决于各自的分支。

## 工具列表中的 disabled 到底限制了什么？

上游另有一个可选扩展 `examples/extensions/tools.ts`。加载后，用户可以在交互终端输入 `/tools`。这条命令列出 `pi.getAllTools()` 返回的已配置工具，再按名称是否位于启用集合中显示 `enabled` 或 `disabled`。

@pi packages/coding-agent/examples/extensions/tools.ts#L66-L85 hl=67-72,76,80-84

假设你在这里关闭 `edit`。这个扩展从集合里移除 `edit`，调用 `pi.setActiveTools(...)` 并把选择记入当前会话。Pi 随后按新的工具表重建系统提示，下一轮才采用这套配置。此时扩展还没有见到任何文件名，自然也无从判断某个文件能否修改。

@pi packages/coding-agent/src/core/agent-session.ts#L1548-L1566 hl=1550-1555,1563-1566

所以诊断「模型为什么没有编辑」时，先看发生到了哪一步。如果 `edit` 已在工具选择器中关闭，应该查这一轮可用的工具；如果记录里已经有了 `edit` 请求和权限扩展返回的拒绝理由，就查命中的规则；如果工具已经运行并报告 `EACCES`，再查运行账户对目标路径的访问权限。这三处各自能回答一个具体问题。

## 一条路径规则能约束哪些工具？

把 `protected-paths` 中的工具名条件和路径条件放在一起读。它只对 `edit` 或 `write` 检查 `.env`、`.git/`、`node_modules/` 这三个字符串。即使两个工具最后都能访问同一个文件，模型选择的工具名不同，经过的处理分支也可能不同。用这个角度检查生产环境的权限时，要列出实际启用的工具，以及运行这些工具的账户。

同样，前一节 `/tools` 的选择改变后续请求声明的工具集合；它不修改操作系统中文件的所有者或权限。于是“模型没看到 edit”“应用拒绝这一次 edit”“操作系统返回 EACCES”可以在调用链上的三个不同位置确认。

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
要读当前处理函数的分支。上游 protected-paths 示例无需询问，受保护路径会直接拒绝。上游 permission-gate 仅对匹配的 bash 命令要求确认，命中但没有界面时直接返回阻止理由。因此，看工具结果的错误状态和理由比只看有没有弹窗更准确。
:::
