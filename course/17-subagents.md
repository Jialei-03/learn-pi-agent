---
motto: 要理解一次委派，找出传给子进程的参数，以及父进程真正取回的那段内容。
learn:
  - 从官方 subagent 示例读懂任务说明、角色定义、工作目录分别从哪里来
  - 沿着子进程的标准输出，区分父模型看到的文本和界面能展开的记录
  - 理解并发上限、按输入顺序汇总，以及链式任务如何交接
prereq: 第 3、4、9 章
time: 25 分钟
---

## 一个子 Agent 收到的第一句话

假设主 Agent 正在解释「这个项目的测试从哪里开始」，想请一个专门读仓库的角色先找文件。Pi v1.5.0 提供了一个名为 `subagent` 的**示例扩展**。只有加载该扩展，父模型才有这个工具。示例仓库还附了一份 `scout.md` 角色定义。扩展默认在用户级角色目录里找角色；这份文件进入该目录后，父 Agent 才能按 `scout` 这个名字派发任务。[上游的角色发现代码](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/coding-agent/examples/extensions/subagent/agents.ts#L128-L141)

@pi packages/coding-agent/examples/extensions/subagent/agents/scout.md#L1-L16

角色文件上面是配置，下面是给子 Agent 的文字说明。读 `tools:` 一行就能看见 scout 可用的工具，包括 `bash`。角色名和「调查代码」的说明表达了分工；实际可执行哪些操作，还取决于这张工具表和运行环境。

@pi packages/coding-agent/examples/extensions/subagent/index.ts#L298-L305

`runSingleAgent` 先按名字找角色，然后准备启动新 Pi 的参数。`--mode json` 让子进程用 JSON 事件向外报告，`-p` 表示完成任务后退出，`--no-session` 禁用子进程的会话持久化。角色文件指定模型时优先使用它，未指定时才读取派发时的默认模型。TS 的 `a ?? b` 表示只有 `a` 是 `undefined` 或 `null` 时才取 `b`。

@pi packages/coding-agent/examples/extensions/subagent/index.ts#L335-L354 hl=336-345,347-351

角色提示写入临时文件，通过 `--append-system-prompt` 交给子进程；任务说明拼成 `Task: …` 单独传入。传给 `spawn` 的参数列表里没有父会话的完整消息历史。默认工作目录却是父 Agent 的工作目录。于是，子 Agent 可以读同一份 README，同时拥有自己的一段对话历史。若两个角色都能写同一文件，独立对话也不会消除写入冲突。

```mermaid
sequenceDiagram
    participant A as 父 Agent
    participant T as subagent 工具
    participant P as scout 子进程
    A->>T: 角色名与任务说明
    T->>P: 角色提示、工作目录、Task
    P->>P: 读文件，积累自己的会话消息
    P-->>T: stdout 发出 JSON 消息事件
    T-->>A: 工具结果 content 包含整理后的结论
```

## 子进程读了很多文件，父模型最后看到什么

@pi packages/coding-agent/examples/extensions/subagent/index.ts#L354-L383 hl=362-373,379-381

父进程读取 stdout 中的 JSON 事件。收到 `message_end` 就把消息放进 `currentResult.messages`，遇到助手消息还累加请求轮数与用量。这些信息可用于更新界面。给父模型的最终工具结果另外组装：

@pi packages/coding-agent/examples/extensions/subagent/index.ts#L698-L711

`content` 是作为工具结果送回模型的部分；`details` 还保存此子任务的结构化记录。在单任务成功路径，`getFinalOutput` 从后向前扫描消息，在最近一条含文本的助手消息中取**第一个文本块**。读源码能看出，模型读过的每一个文件不会因此重新占满父对话。

@pi packages/coding-agent/examples/extensions/subagent/index.ts#L168-L188

工具失败则走另一条分支：非零退出码、助手停止原因为 `error` 或 `aborted` 都被识别为失败，优先取模型错误信息或 stderr。这是了解「模型没给结论」和「子进程本身出错」的入口。成功返回的文字仍是子模型整理的结论；角色文件要求带路径与行号，就是为了让接手者能回到文件核对。

## 并行时，先结束的任务会不会排到前面

扩展接受单个任务、并行数组 `tasks` 或按顺序执行的 `chain`。上游示例每批并行最多接收 8 项，同时最多运行 4 项。后一个数字控制活跃子进程数。两个数字都属于此示例的配置。

@pi packages/coding-agent/examples/extensions/subagent/index.ts#L32-L36

@pi packages/coding-agent/examples/extensions/subagent/index.ts#L217-L235 hl=223-232

每个 worker 用 `nextIndex++` 领取一个任务下标，然后才 `await`。一个 worker 一结束就能领下一项，无须等同批其他 worker 结束。`results[current] = ...` 按**输入下标**写结果：即便第 3 项先于第 1 项完成，最终列表仍与任务列表一一对应。`<TIn, TOut>` 只是给「一种输入、一种输出」的类型起名，不改变调度行为。

并行汇总会给每项加上完成或失败标记，并截短过长的文本，完整结果仍放在 `details` 中。一个成功的任务不会掩盖另一个任务的错误。

@pi packages/coding-agent/examples/extensions/subagent/index.ts#L667-L683

### 一个角色名拼错了，谁会收到错误？

设想把子任务分派给了一个没有安装的角色。同一次查找在三种调用方式里，会让父 Agent 看到三种结果。先读 `agents.find(...)` 之后的分支。它直接返回一条 `SingleResult`，其中 `exitCode` 为 1、`messages` 是空数组、`stderr` 写着可用角色名。代码还没走到创建子进程的地方。这也解释了为什么有退出码却找不到子进程的模型消息。

@pi packages/coding-agent/examples/extensions/subagent/index.ts#L282-L296 hl=284-293

| 父 Agent 发出的调用 | 扩展如何处理这一条失败 |
| --- | --- |
| 单个任务 | 返回工具错误，`isError: true`，文字里带具体原因。 |
| 链式任务 | 在出错步骤返回 `isError: true`。已经做完的步骤还在 `details` 里，后续步骤不会启动。 |
| 并行任务 | 这条失败进入结果列表，其他 worker 可以继续。汇总文字包含成功项数，每项各列出 `completed` 或 `failed`。这个汇总分支没有设置顶层 `isError`。 |

于是有了一个实际的诊断顺序。看到并行调用返回，先读 `Parallel: … succeeded`，再去失败项的 `details.results` 查看角色名和 `stderr`。如果是 `Unknown agent`，应该检查角色的注册或拼写。重试模型请求无法修正这次查找。

## 有依赖关系时，谁把上一步传给下一步

文件定位和基于这些位置做审阅是有先后的。链式分支在前一个子任务成功后保存 `previousOutput`，遇到下一项任务文字中的 `{previous}` 时替换成这段输出。前一步失败会立即返回，标明停在哪一步。

@pi packages/coding-agent/examples/extensions/subagent/index.ts#L548-L555

@pi packages/coding-agent/examples/extensions/subagent/index.ts#L583-L598

这个接口解释了为什么交接文字很重要。若上一步交回「我看完了」，下一步拿到的也只有这么一句。如果它交回「入口是哪个文件、哪个函数、什么条件触发」，接手者就有可定位的起点。

## 常见问题

::: interview 指派给子 Agent 后，父会话之前讲过的背景会自动跟过去吗？
示例明确传入任务说明、角色提示，以及模型、工作目录等配置。父会话中独有的目标和约束要写进任务说明。子进程仍可读取工作目录中自身能访问的项目资料。
:::

::: interview 两个子任务分别读源码和文档，能知道谁先结束吗？
界面可以通过进行中的更新看到各自状态。最终工具结果按输入下标组织，位置可以和原始任务对应；展示顺序不能用来反推结束顺序。
:::
