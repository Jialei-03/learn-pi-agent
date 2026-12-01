---
motto: 等一条命令退出、让模型再做一轮、进程重启后继续工作，需要保存不同的状态。
learn:
  - 区分正在运行的进程、正在运行的 Agent，以及跨重启存储的任务
  - 从 agent_end、agent_before_settle、agent_settled 判断谁还能要求继续
  - 读懂 durable 记录的执行意图、重放策略与中断结果
prereq: 第 3、5、7、9 章
time: 35 分钟
---

## 一个构建要跑十分钟，等待的是谁

假设用户让 Pi 修复测试。它调用 `bash` 运行测试时，界面可以不断收到日志，底层工具却一直在等子进程退出。如果希望模型在测试运行期间继续读别的文件，就要把「启动测试」和「等待测试结果」拆成两次动作。如果还希望 Pi 意外退出后继续处理，进程内的变量也不够。

| 现场的问题 | 需要记住什么 | 这一章对应的实现 |
| --- | --- | --- |
| 构建还在跑吗？ | 子进程的输出、退出状态 | Pi 内置 bash 的本地执行后端 |
| 测试还没通过，是否再让模型做一轮？ | 可检查的完成条件与会话状态 | Pi 会话的 `agent_before_settle` 扩展事件 |
| 工具可能已经执行，重启后怎么办？ | 已提交的检查点、执行参数、重放策略 | Pi 仓库的独立 `packages/durable` |

普通 `pi` 命令的会话在第 7 章用 `SessionManager` 保存。本章最后的 `Harness` 属于同一仓库里的另一套运行时，有自己的存储和任务调度器。两者的恢复保证不同。

## 屏幕已经有日志，为什么模型还没有收到工具结果？

@pi packages/coding-agent/src/core/tools/bash.ts#L137-L153 hl=137-147

Pi 内置的本地 `bash` 把 stdout 和 stderr 数据交给 `onData`，同时等待 `waitForChildProcess(child)`。向界面推送进度的回调可重复调用，工具执行的 Promise 最终只返回一次。用官方导出的 `createBashTool` 直接执行 `printf 'start\n'; sleep 1; printf 'done\n'`，分别读取更新回调和 `await execute(...)` 的返回对象，得到以下顺序。这里运行了真正的本地 shell，没有使用模型。

| 本次观察的时点 | 读到的内容 | 对程序意味着什么 |
| --- | --- | --- |
| 第一次更新 | `content: []` | 工具已经开始，还没有可显示的字节 |
| 第一次有文字的更新 | 一行 `start` | 命令仍可继续输出 |
| 后续更新 | 两行 `start`、`done` | 更新给出目前累计的输出快照，直接追加到旧文字会重复显示 `start` |
| `await execute(...)` 返回 | 最终结果中是相同的两行文字 | 工具调用已完成，现在循环可以将结果加入会话 |

@pi packages/coding-agent/src/core/tools/bash.ts#L317-L325

`onUpdate` 是调用者传进来的函数。运行时先用空数组调用它，收到数据时调用 `output.append(data)` 累积字节，再安排屏幕更新。实际进程可能一次写很多行，也可能很快退出；回调次数受输出间隔与刷新节流影响。写界面时应展示传入的最新快照，判断成功或失败则要等命令结束。[上游怎样构造更新快照](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/coding-agent/src/core/tools/bash.ts#L281-L312)

## 最后一条助手消息写完，会话为什么还能继续

@pi packages/coding-agent/docs/extensions.md#L663-L689

- `agent_end` 通知观察者底层这一轮运行已经结束。产品层可能仍有重试、压缩或排队消息。
- `agent_before_settle` 是会话即将空闲时可以作决定的位置。处理函数可以追加条目，并请求再进行一次模型调用。
- `agent_settled` 表示本轮收尾已经完成。用户中止运行时，Pi 会抑制自动继续。

@pi packages/coding-agent/src/core/agent-session.ts#L2038-L2057 hl=2043-2056

把 `const shouldContinue = result.continue || this.agent.hasQueuedMessages()` 读成 Python 的 `result.continue_flag or has_queued_messages()` 即可。处理函数想继续，或队列里已有消息，都能让 Pi 考虑下一次请求。最终还会检查会话是否允许继续。

实际对照可以看[第 1 章的官方 Pi 录制](01-from-api-to-agent.md)。那次执行里先出现 `tool_execution_end`，随后第二轮才有最终助手消息。`agent_end` 后又出现 `agent_settled`。通读这些事件时要看观察对象：文件读取已经完毕、模型本次生成结束、整个会话可以接收新的工作，是三个不同的时点。

还有一个分支容易遗漏。源码在提交扩展的候选条目后检查 `_abortDuringBeforeSettle`。如果用户在收尾期间要求中止，函数返回 `false`。这正好说明为什么显示「空闲」要订阅最终事件，不能在 `tool_execution_end` 到达时自行猜测。

## 崩溃恢复为什么要先记「准备执行」

假设工具会为一次构建创建外部工单。最难的窗口是：对方可能已经建好工单，本地进程却没来得及保存结果。单凭对话里缺少一条 `toolResult`，无法判断该不该再创建一次。

@pi packages/durable/src/harness/generation.ts#L1028-L1055 hl=1030,1041,1054

Durable 把助手消息和工具任务的调度信息放在同一次存储提交里。允许并行的调用可以建立各自的任务；要求串行的批次先建第一个任务，其他调用 ID 存入 `pending`。于是恢复时能查出这次回复还有哪些调用待处理。

@pi packages/durable/src/harness/tool.ts#L195-L209 hl=195-199,202-208

工具执行前先提交 `phase: "execute"`、最终参数和重放策略。顺序很重要：`await runtime.commit(...)` 完成后，程序才调用 `run(...)`。类型标记 `as const` 让 TypeScript 保留 `"execute"` 这个确切值；真正把意图写入存储的是 `commit`。

| 重启时找到的状态 | 程序知道什么 | 下一步 |
| --- | --- | --- |
| 已排队，但还没有提交执行意图 | 底层工具还没经过调用点 | 从准备阶段继续，前置处理可能再次运行 |
| 已提交执行意图，但没有终态 | 外部操作可能已经部分或全部发生 | 旧记录和当前工具都声明 `safe` 才按已存参数重放，否则记录中断 |
| 工具结果和终态都已提交 | 调用已有结论 | 从已存结果继续后面的任务 |

@pi packages/durable/src/harness/tool.ts#L218-L227

不宜重放时，上游源码的原话是 `was interrupted and may have partially run`。它精确表达了程序所拥有的信息。第一个工具调用 ID 能关联请求和结果；要让外部系统避免重复创建，还需要对方支持去重或能按业务标识查证。

@pi packages/durable/src/harness/tool.ts#L846-L872 hl=848,863-871

工具产生结果后，在同一事务里把结果加入对话、让任务进入终态。上游恢复测试还明确断言：中断时保存的策略为 `unsafe`，重新打开后工具的调用次数为 1，报告保留部分输出。这里展示的是测试源码里的断言。

@pi packages/durable/test/harness-tools-recovery.test.ts#L109-L134 hl=122-131

## 重启后，相对路径还指向原来的文件吗？

`cwd` 是进程解析相对路径时用的工作目录。即使重放时沿用已存的参数，当前会话配置也会影响执行。Durable 在恢复分支重新查找工具，然后清掉上次尝试留在界面里的进度，把保存在检查点里的参数传给 `run`。

@pi packages/durable/src/harness/tool.ts#L202-L220 hl=203,207-209,214-220

上游有一个专门检查这点的回归测试。它让一个允许重放的工具记录自己看到的工作目录，在第一次调用还没结束时改变会话配置，关闭并重新打开同一个 SQLite 存储。下面是测试对两种配置的断言。

@pi packages/durable/test/harness-tools-recovery.test.ts#L255-L272 hl=256,259-260,265-271

| 关闭前改了什么 | 恢复后观察到什么 |
| --- | --- |
| 工作目录从 `/one` 改成 `/two` | 工具记录了两次执行，分别看见 `/one` 和 `/two`。 |
| 把会话的扩展列表清空 | 工具只记录了最初的 `/one`，结果包含 `was interrupted`。恢复时已经找不到该工具。 |

因此分析一次恢复，最好把两件事分别查清楚。**参数**回答「调用时传了什么」，例如 `src/main.ts`；**工作目录**回答「这个路径从哪儿算起」。`replay: "safe"` 是工具对重复执行的声明，工作区的目录和文件内容仍可能变化。

## 常见问题

::: interview 模型回复「测试已通过」，怎样判断它说的是否属实？
先看实际测试进程是否已经退出以及退出码，然后对照执行的命令和目标。例如本章实际运行的 shell 先输出 start，随后仍在等待。工具进度回调、最终工具结果和评分器的判断分别提供不同的证据。
:::

::: interview 普通会话恢复和 durable 的重放为什么要分开理解？
普通会话记录能重建消息上下文。Durable 额外记录了每个工具任务的检查点和当时的重放声明；恢复时才能区分「还没调用」和「可能已经调用」。外部操作的最终结果仍可能需要向外部系统查证。
:::
