---
motto: 一个钩子能改变什么，取决于 Pi 在执行到哪一步时等待它的返回值。
learn:
  - 跟一次真实的 RPC 会话切换，看扩展如何取消操作
  - 分清工具执行前的阻止、执行后的结果处理和最终空闲通知
  - 读懂多个处理函数如何依次传递状态，以及何时允许再次请求模型
prereq: 第 4、9 章
time: 25 分钟
---

## 先看一次真的「取消新会话」

Pi 的上游示例 `confirm-destructive.ts` 在新建、切换会话之前询问用户。它通过 `pi.on("session_before_switch", handler)` 注册处理函数。`on` 用事件名记住这个函数，等用户真的要求切换时，宿主 Pi 才调用它。

@pi packages/coding-agent/examples/extensions/confirm-destructive.ts#L10-L25

在空的临时目录中，以 v1.5.0 的官方 `pi` 运行 `pi --offline --no-approve --no-extensions --no-session --mode rpc -e <示例的绝对路径>`。这里的路径指向上游的 `packages/coding-agent/examples/extensions/confirm-destructive.ts`。关闭自动发现后，`-e` 仍显式加载这个示例。通过标准输入发出 `get_state`、`new_session`、再次 `get_state`，在中间回答一次确认框，全程没有发送模型提示。下表是此次运行直接读到的字段。

| 按发生顺序 | 输入或实际返回 | 意味着什么 |
| --- | --- | --- |
| 1 | 先发 `get_state`，保存返回的 `sessionId` | 给后面的比较留一个基准 |
| 2 | 发 `new_session`；Pi 输出 `extension_ui_request`，`method` 为 `confirm`，标题为 `Clear session?` | 宿主正在等待扩展的异步结果 |
| 3 | 将该 UI 请求的 ID 原样放回 `extension_ui_response`，传 `confirmed: false` | RPC 客户端替终端里的用户选择取消 |
| 4 | Pi 发出通知 `Clear cancelled`；命令响应为 `success: true`，`data.cancelled: true` | Pi 正常处理了命令，切换操作被取消 |
| 5 | 第二次 `get_state` 的 `sessionId` 与第一次相同 | 仍在原会话中 |

源码中，`if (!ctx.hasUI) return` 会跳过询问。这次 RPC 模式可以通过协议请求客户端显示界面，所以进入了确认分支。`await ctx.ui.confirm(...)` 最终拿到布尔值；`ctx.ui.notify(...)` 只发通知，真正改变切换结果的是接下来的 `return { cancel: true }`。响应里的 `success` 和 `cancelled` 回答不同的问题，这也是为什么两者同时为真。[RPC 的 new_session 分支](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/coding-agent/src/modes/rpc/rpc-mode.ts#L435-L442)

## 做同一件事前后，扩展分别能改变什么？

| Pi 事件 | 处理函数取得的现场 | 返回值影响哪里 |
| --- | --- | --- |
| `session_before_switch` | 新建或恢复会话的原因 | `cancel: true` 保留当前会话 |
| `tool_call` | 已校验的工具名和参数 | 可修改传给工具的参数，也可返回 `block: true` 使本次调用以错误结果结束 |
| `tool_result` | 工具已经产生的结果 | 可替换结果中的内容、详情或错误标记；磁盘上的写入已经发生 |
| `agent_before_settle` | 整次运行的结局、已有候选条目和当前上下文 | 可追加条目、请求再进行一次模型调用 |
| `agent_settled` | 自动收尾已经结束 | 可通知界面或记日志 |

@pi packages/coding-agent/src/core/agent-session.ts#L683-L690

读工具执行前后这两段源码。循环先验证参数，接着用同一个准备好的参数对象构造回调上下文。扩展处理结束后，循环把这些参数传给工具的 `execute`。在 Python 里也能遇到这种现象：如果两个变量引用同一个字典，其中一方对字典内的键赋值，另一方随后读取这个键就会看到变化。

@pi packages/agent/src/agent-loop.ts#L734-L745

@pi packages/agent/src/agent-loop.ts#L774-L779

若前置处理返回了阻止理由，循环会走[第 14 章](14-permissions.md)中的提前返回分支，连 `execute` 都不会调用。选择事件时可以先问一句「现在这个动作已经发生了吗？」。阻止一次写入要在执行前作决定，向模型补充文件已写入的结果则可以在执行后处理。

## 两个扩展都监听收尾，谁的值生效？

@pi packages/coding-agent/src/core/extensions/types.ts#L1035-L1053

`entries?: ...` 和 `continue?: boolean` 的问号表示两个字段都可以省略。Pi 的 `emitBoundary` 按顺序等待监听者，把当前的 `entries`、`continue` 和预览上下文放进下一个事件。每个处理函数只更新自己明确返回的字段。[上游事件分发循环](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/coding-agent/src/core/extensions/runner.ts#L1036-L1085)

@pi packages/coding-agent/src/core/extensions/runner.ts#L1054-L1057

这里有一个很容易漏掉的 TypeScript 条件。`handlerResult?.continue !== undefined` 能区分“省略该字段”和“明确返回 false”。按这个条件推演，前一个监听者设为 `true` 后，后一个不提供该字段就保留 `true`；后一个给出 `false`，则会覆盖掉前面的值。`entries` 同样是用返回的数组整体替换，所以要保留已有条目时需要把它们一起带回去。

@pi packages/coding-agent/src/core/agent-session.ts#L2039-L2061

回到会话层，Pi 先提交返回的条目、刷新等待写入的消息，再检查最终上下文。过程中用户中止了运行，就停止；请求继续但没有可继续的上下文，也会停止。只有请求续跑或已有排队消息，并且条件允许时，才再发一轮。因此只在最后的 `agent_settled` 订阅进度，不会让模型凭空多回答一句。

## 常见问题

::: interview 为什么点击“取消”之后，协议层的命令仍然成功？
宿主成功执行了“尝试创建会话并询问用户”的流程，通过 data.cancelled 报告用户的选择。读取该操作的业务结果要看这个字段；是否真的停留在原会话还可通过前后两次 sessionId 验证。
:::

::: interview 后置钩子把某次 edit 的结果改成错误，文件会恢复吗？
tool_result 的返回值会影响会话和模型接下来看到的工具结果。文件修改发生在更早的 execute 阶段，恢复文件需要另一次真实的操作。
:::
