---
motto: 切换工具、恢复一张清单、恢复文件，改的是三种不同的状态。
learn:
  - 沿着官方 plan-mode 示例看 /plan 如何改变下一次模型请求
  - 读懂 todo 工具结果里的 content、details 和分支恢复
  - 从 git-checkpoint 的事件和 Map 判断哪些文件状态能够恢复
prereq: 第 7、9、14 章
time: 30 分钟
---

## 同一个需求，三份不同的状态

假设用户说「先看一下这个项目的测试入口，列好计划，等我确认再改」。从人的角度，这是一项任务。从程序的角度，至少要回答三个问题。**这一轮模型能用哪些工具？** 这是计划模式。**哪些步骤已经完成？** 这是任务清单。**如果改错了，能恢复哪些文件？** 这是工作区检查点。

本章的三个实现来自 Pi v1.5.0 的 `examples/extensions/`。它们是分别加载的上游示例。下面出现的命令、工具和状态，都标明属于哪个示例。

## 输入 /plan 后，下一轮到底变了什么

@pi packages/coding-agent/examples/extensions/plan-mode/index.ts#L104-L138 hl=105-108,116-122,125-135

扩展先记下当前活动工具表，再调用 `pi.setActiveTools(...)`。进计划模式时会移除内置写工具 `edit` 和 `write`，加入用于探索的工具；其余已经激活的工具可能继续存在。退出时恢复之前记下的工具表，保持用户原来的配置。状态变化还会通过 `appendEntry("plan-mode", ...)` 写到会话。

@pi packages/coding-agent/examples/extensions/plan-mode/index.ts#L87-L95

这里的 `activeToolNames.filter((name) => !PLAN_MODE_DISABLED_TOOLS.has(name))` 类似 Python 的 `[name for name in active_names if name not in disabled]`。它逐个检查工具名。把 `edit` 从列表里去掉，作用在于下一次构造请求时模型看不到这项工具说明。仍然保留的 `bash` 另有一个 `tool_call` 处理函数检查命令文本。这些是示例的应用层限制；它能覆盖哪些操作，还要看激活了哪些其他工具。

@pi packages/coding-agent/examples/extensions/plan-mode/index.ts#L164-L174

### 计划文字怎样变成可以点击的步骤

示例会给模型一条要求：在 `Plan:` 标题下按编号列出步骤。运行结束后，它读取最后一条助手消息，提取文本，再用 `extractTodoItems` 识别列表。正因为这里消费的是文字，模型即便给出了人能看懂的计划，格式不符时程序也可能提取不到步骤。

@pi packages/coding-agent/examples/extensions/plan-mode/utils.ts#L129-L149

实际调用这个版本的 `extractTodoItems`，给它下面两份输入。两份都是演示用文本，输出来自本地执行的上游函数。

| 输入 | 函数的返回值 |
| --- | --- |
| 第一行是 `Plan:`，随后两行是 `1. Locate the tests` 和 `2. Confirm the entry point` | 两个对象，编号 1、2，两个 `completed` 字段都是 `false` |
| 保留同样两个编号步骤，只去掉标题 | 空数组 `[]` |

如果界面没显示计划，首先看助手消息能否被这个解析器识别，随后再看有没有可用的 UI。

@pi packages/coding-agent/examples/extensions/plan-mode/index.ts#L283-L317 hl=283-294,305-317

存在可用的 UI、也有步骤可展示时，示例才弹出选择框。用户选择执行后，恢复原工具表，并把步骤作为 follow-up 送回会话，随后模型才有机会编辑文件。数组写法 `[...event.messages].reverse().find(...)` 是先复制消息数组、翻转副本，再取首个满足条件的对象；原始会话的排列顺序不受影响。

## todo 为什么把同一项任务返回两次

另一个独立示例 `todo.ts` 给模型注册名为 `todo` 的工具，支持 `list`、`add`、`toggle`、`clear`。读新增待办的分支就能看见两种输出各有什么用。

@pi packages/coding-agent/examples/extensions/todo.ts#L157-L170 hl=164-169

假设是空清单，新增的文字是「定位测试入口」。`id: nextId++` 把当前编号 1 交给这项任务，再把下一个编号加到 2。`content` 里面是一句可以交给模型的文字；`details` 里是完整清单和下一个编号，供程序、界面和恢复逻辑使用。`[...todos]` 是复制数组这一层，行为接近 Python 的 `todos.copy()`。

@pi packages/coding-agent/examples/extensions/todo.ts#L114-L133 hl=118-126,132-133

恢复时，示例从当前会话分支依次读条目，只挑 `role === "toolResult"` 且 `toolName === "todo"` 的消息。每遇到一份 `details` 就用快照覆盖内存状态，因此最后留下的是**这个分支上最近的清单**。回到另一个分支再查看时，后来才加的待办可能消失，这正是按会话分支恢复状态的结果。

## 对话分叉时，文件会回到哪一版

@pi packages/coding-agent/examples/extensions/git-checkpoint.ts#L10-L31 hl=11-17,20-25,29-31

官方检查点示例维护 `Map<string, string>`，即从会话条目 ID 到 Git 快照引用的字典。要读清它的**写入时机**：`tool_result` 更新当前条目 ID，`turn_start` 调用 `git stash create`，只有拿到非空引用且已有条目 ID 才登记。因此即使进入新一轮，也可能没有对应快照。

@pi packages/coding-agent/examples/extensions/git-checkpoint.ts#L29-L52 hl=30-35,38-45,49-51

分叉前，示例按 `event.entryId` 查表，有 UI 且用户选择恢复才调用 `git stash apply`。这个命令把记下的已跟踪改动应用到现有工作区，可能遇到冲突；普通的 `stash create` 也不会替新建的未跟踪文件保存副本。映射存在内存里，`agent_settled` 会清空它。因而这段代码演示了**在哪里接入文件恢复**，不能从会话树上任意一条消息推断出一定存在一份完整的工作区备份。

### 为什么分叉后，原来的提问又回到了输入框？

在交互终端的用户消息选择器中，选中过去的一条提问，Pi 会调用 `fork(entryId)`。默认的 `position` 是 `"before"`。程序找到这条用户消息，把它的**父条目**设为新会话历史的末尾，并另行提取这条提问的文字。源码中还有一个 `"at"` 分支，显式选它才会把选中条目本身也纳入历史。

@pi packages/coding-agent/src/core/agent-session-runtime.ts#L274-L287 hl=279-286

例如，先问「测试怎么跑？」，得到答复，再说「把输出改成 JSON」。如果在第二句上使用默认分叉，新会话保留第一问和对应答复；第二句作为可编辑文本出现在输入框。界面调用的是 `editor.setText(...)`。你可以先将它改成「同时保留文本和 JSON 两种输出」，按回车后，新要求才进入这条分支。

@pi packages/coding-agent/src/modes/interactive/interactive-mode.ts#L5613-L5625 hl=5618-5625

读持久化记录时还能再核对一步。新会话头部有自己的 `id`，并在 `parentSession` 记录原会话文件路径。这个字段回答「这条对话从哪里分出」。工作区的变化要另查 Git 状态；是否应用过前面示例保存的文件快照，可以回看分叉时用户选择的操作。

@pi packages/coding-agent/src/core/session-manager.ts#L1683-L1693 hl=1684,1689-1692

## 常见问题

::: interview 模型在计划里写「已完成」，程序就知道文件真的改好了吗？
计划示例用文本标记更新步骤显示。要核实实际结果，需要观察工具结果、文件或测试。清单保存的是进度声明，文件状态由执行工具和工作区记录。
:::

::: interview 为什么恢复对话后，磁盘上的文件还在？
第 7 章的分支改变当前选中的会话条目。文件由操作系统管理。这里的检查点扩展专门监听分叉事件，找到对应的 Git 引用后才尝试恢复两者之间的对应关系。
:::
