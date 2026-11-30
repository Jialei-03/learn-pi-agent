---
motto: 新会话能记起一条约定，背后要有地方保存它，也要有人把它放回请求。
learn:
  - 分清会话记录、压缩摘要、项目说明与跨会话记忆
  - 沿着一条偏好读懂保存、审核、索引和再次加载
  - 跟踪 Pi 如何计算系统提示中发生变化的小节
prereq: 第 6、7、8、9 章
time: 30 分钟
---

假设你说“记住，这个项目用 pnpm”。关掉会话，一周后开一个新会话，这句话怎样再次出现在模型的输入里？Pi v1.5.0 提供会话持久化、项目说明加载和扩展事件。这里的 `save_memory`、`/memory` 和记忆目录则由**本课程仓库的 memory 扩展**实现。下面沿着同一条偏好的去向，把两层接起来读。

| 机制 | 什么时候重新出现 | 适合保存什么 |
| --- | --- | --- |
| Pi 会话历史 | 恢复同一会话分支时 | 这项任务的消息和工具结果 |
| Pi 压缩摘要 | 同一分支压缩后组装请求时 | 旧对话的进度和最近工作需要的背景 |
| 项目说明文件 | 在相应目录启动并加载项目上下文时 | 团队一起维护的项目约定 |
| 本课 memory 扩展 | 加载扩展、使用同一记忆目录的新会话中 | 用户希望跨会话保留的偏好或决定 |

## 第一次说“记住”，哪些地方会变

扩展启动时注册了 `before_agent_start`。用户输入触发运行时，处理函数把这次输入保存到 `lastPrompt`，并从磁盘读取索引。随后若模型请求 `save_memory`，其 `execute` 才决定是否写入。因此，仅凭用户发出了一句话，还不能断定记忆已经保存。

@code extensions/memory/index.ts#region:inject-section

@code extensions/memory/index.ts#region:save-gate

`const overwrites = memories.get(params.name)?.status === 'active'` 的读法是：按名字找旧记录，有结果就读它的状态，没结果时左边取 `undefined`。判断整个表达式，得到一个布尔值。`await ctx.ui.confirm(...)` 等待用户对屏幕上这份内容作选择。写入策略最终在 `saveFromModel` 里执行。

@code extensions/memory/store.ts#region:saveFromModel

| 本次请求 | 存储的行为 |
| --- | --- |
| 新条目，规则确认用户明确要求记住，或界面里得到确认 | 写成 `active`，重建索引 |
| 新条目，没有得到上述确认 | 写成 `pending`，留给用户审阅 |
| 已生效的同名条目，覆盖未经确认 | 拒绝覆盖，保留旧内容 |

这个实现把输入中的措辞作为授权线索。同一次运行里若处理多份文档，某句“记住”无法证明模型提议的每一项内容都出自用户；而只有 `messageType === 'user'` 的输入才更新 `lastPrompt`，其他启动方式还可能保留上一次的文字。阅读这段代码时，区分“匹配到关键词”和“用户确认了眼前这条具体内容”很重要。

## 磁盘上保存的是什么

@code extensions/memory/store.ts#L11-L25

把 `interface Memory` 当成一张有名字的字段清单。`description` 是一行摘要，`content` 是完整正文，`status` 表示是否生效。它与 Python 的 `TypedDict` 用途接近：给读代码的人和类型检查器说明对象应该有哪些字段。`Pick<Memory, ...>` 从这张清单中选出模型提交时所需的字段，时间和状态由程序补充。

每条记忆有独立的 Markdown 文件。`writeIndex()` 只列出 `active` 条目，按名字排序，每条留下一个文件链接和一句描述。`promptSection()` 读取这份 `MEMORY.md`，默认取前 100 行；模型需要完整细节时还要读取相应条目。

@code extensions/memory/store.ts#L110-L132

这里用当前工作目录生成记忆目录名。即使属于同一个 Git 仓库，从根目录和某个子目录分别启动，也可能用到不同的记忆目录。排查“上周明明记住了”时，这一层和条目状态都比猜测模型是否忘记更容易核实。

## 下一次运行怎样收到新索引

这一步由 Pi 和扩展配合完成。扩展只更新 `event.systemPromptOptions.sections.memory`，Pi 负责决定这次需要传哪些变化。

1. Pi 从历史里的系统消息重建上一次可见的小节。后到的同名小节更新旧值，值为 `null` 代表删除。
2. 扩展提供当前索引文字。Pi 把本轮需要的小节与上一次的逐项比较，得到改动。
3. 某个小节变化时，Pi 生成一条 `role: "system"` 的更新消息，将它放在本轮起始消息之前。所有小节都相同时，函数返回 `undefined`，这一轮无需追加补丁。

@pi packages/ai/src/utils/transcript.ts#L78-L89

@pi packages/coding-agent/src/core/system-prompt.ts#diffSystemPromptSections

@pi packages/coding-agent/src/core/agent-session.ts#L1784-L1791

@pi packages/coding-agent/src/core/agent-session.ts#L1994-L1997

`getCurrentSystemMessage(messages)?.sections ?? {}` 在还没有旧系统消息时用空对象起步。可类比 Python 中“如果没有旧值，就用一个空字典”。之后只把变动的小节放进 `patch`。例如首次激活 `package-manager` 时，只要其他小节相同，`patch` 的键就只有 `memory`。

以下分步图只追踪一次 memory 小节确实发生变化的请求。

::: steps 记忆变化怎样变成一条补丁进入请求
--- `before_agent_start` 的处理函数为本次提示填写小节：把 `promptSection()` 的文字赋给 `event.systemPromptOptions.sections.memory`，**不返回任何东西**。
%%{init: {"sequence":{"width":110,"actorMargin":10,"messageFontSize":14,"noteFontSize":13,"actorFontSize":13,"mirrorActors":false,"boxMargin":6,"messageMargin":28,"noteMargin":6}}}%%
sequenceDiagram
  participant E as 记忆扩展
  participant X as emitBeforeAgentStart
  participant S as AgentSession
  participant R as 历史与请求
  rect rgb(255, 230, 213)
    E->>X: sections.memory = promptSection()
  end
--- `emitBeforeAgentStart` 让所有扩展改的是**同一份** `currentOptions`。没有处理函数返回 `systemPrompt`，所以不会走“强制替换整个提示”的那条路。
%%{init: {"sequence":{"width":110,"actorMargin":10,"messageFontSize":14,"noteFontSize":13,"actorFontSize":13,"mirrorActors":false,"boxMargin":6,"messageMargin":28,"noteMargin":6}}}%%
sequenceDiagram
  participant E as 记忆扩展
  participant X as emitBeforeAgentStart
  participant S as AgentSession
  participant R as 历史与请求
  E->>X: sections.memory = promptSection()
  rect rgb(255, 230, 213)
    Note over X: 所有扩展改同一个对象<br/>无人返回 systemPrompt
  end
--- `buildSystemPromptSections` 把 Pi 自己的小节和扩展的 `sections` 渲染成有序小节，本例中自定义的 `memory` 出现在内置小节之后，并套上同名标签 `<memory>`。
%%{init: {"sequence":{"width":110,"actorMargin":10,"messageFontSize":14,"noteFontSize":13,"actorFontSize":13,"mirrorActors":false,"boxMargin":6,"messageMargin":28,"noteMargin":6}}}%%
sequenceDiagram
  participant E as 记忆扩展
  participant X as emitBeforeAgentStart
  participant S as AgentSession
  participant R as 历史与请求
  E->>X: sections.memory = promptSection()
  Note over X: 所有扩展改同一个对象<br/>无人返回 systemPrompt
  rect rgb(255, 230, 213)
    X->>S: 新的小节（含 memory）
  end
--- `_preparePromptAndToolLoadout` 用 `getCurrentSystemMessage(messages)` 从**历史里重放**出模型此刻看到的小节作“旧的”，再交给 `diffSystemPromptSections`。只有 `memory` 变了，补丁里只有这一项。
%%{init: {"sequence":{"width":110,"actorMargin":10,"messageFontSize":14,"noteFontSize":13,"actorFontSize":13,"mirrorActors":false,"boxMargin":6,"messageMargin":28,"noteMargin":6}}}%%
sequenceDiagram
  participant E as 记忆扩展
  participant X as emitBeforeAgentStart
  participant S as AgentSession
  participant R as 历史与请求
  E->>X: sections.memory = promptSection()
  Note over X: 所有扩展改同一个对象<br/>无人返回 systemPrompt
  X->>S: 新的小节（含 memory）
  rect rgb(255, 230, 213)
    S->>R: 重放历史里的系统消息（旧小节）
    Note over S: diff：补丁只含 memory
  end
--- `_prepareRun` 把补丁插在这次运行起始消息的**最前面**：请求变成“旧历史（原样）、补丁、新的用户输入”。这保留了发送前的历史前缀，服务商实际缓存用量另由 API 报告。
%%{init: {"sequence":{"width":110,"actorMargin":10,"messageFontSize":14,"noteFontSize":13,"actorFontSize":13,"mirrorActors":false,"boxMargin":6,"messageMargin":28,"noteMargin":6}}}%%
sequenceDiagram
  participant E as 记忆扩展
  participant X as emitBeforeAgentStart
  participant S as AgentSession
  participant R as 历史与请求
  E->>X: sections.memory = promptSection()
  Note over X: 所有扩展改同一个对象<br/>无人返回 systemPrompt
  X->>S: 新的小节（含 memory）
  S->>R: 重放历史里的系统消息（旧小节）
  Note over S: diff：补丁只含 memory
  rect rgb(255, 230, 213)
    S->>R: 补丁插在新用户输入之前
    Note over R: 旧历史一个字节都没动
  end
:::

### 为什么区分小节更新与完整替换

如果扩展返回整段 `systemPrompt`，Pi 会在发送请求前构造带强制文字的新开头，并过滤旧系统消息；会话仍保存结构化小节。在长对话里，频繁替换开头可能减少重复前缀。小节补丁允许保留历史前缀；最终请求的形状和缓存命中量还取决于服务商适配器与实际用量数据。

@pi packages/coding-agent/src/core/agent-session.ts#L1828-L1843

## 查找、批准和删除各影响哪一层

`/memory` 是给用户的命令。它可以列出条目，用 `approve` 将待确认条目设为生效，或用 `forget` 删除条目并重写索引。模型使用的 `forget_memory` 走的是另一个入口，会检查用户授权。删除索引中的一项会改变后续提示，已经发生过的工具调用和历史消息仍是那次会话的记录。

@code extensions/memory/index.ts#L75-L90

若条目增多，按名字截取前 100 条会遗漏排序靠后的偏好；两条不同名的记忆也可能互相矛盾。这里没有按任务做语义检索，索引被列入提示也不能证明条目仍然正确。记忆记录提供的是待核实的背景，仓库的锁文件、配置和当前用户要求仍是判断“今天该用哪个包管理器”的直接依据。

## 常见问题

::: interview 为什么压缩摘要不能代替这里的长期记忆？
摘要挂在当前会话分支上。另开一个会话通常没有这段分支的压缩记录。这个扩展在新会话中重新读取磁盘上的同一份索引，两次运行才有了共享信息来源。
:::

::: interview 磁盘上看得到记忆，为什么模型可能看不到？
先区分条目文件和发给模型的索引。待确认条目有文件但不进索引；只加载前 100 行时也可能没有列出它。改变目录、未加载扩展或正在查看旧请求同样会改变观察结果。
:::
