---
motto: 会话文件是一条条记录。恢复对话时，Pi 按父节点找出当前分支，再为模型构造请求。
learn:
  - 分清会话记录 ID、工具调用 ID 和当前叶子
  - 从 appendMessage 读到 JSONL 写盘与失败回滚
  - 追踪半行数据和缺少工具结果分别在哪一层恢复
prereq: 第 3、6 章
time: 40 分钟
---

## 第二天接着聊时，Pi 从哪里读回昨天的工作？

会话中一次“读 README”通常留下至少三类消息：用户的问题、助手的工具请求、对应的工具结果。Pi 允许回到过去某条消息再开一个分支。为了同时保留两次尝试，它按发生顺序往文件末尾写记录，用字段表明它们属于树上的哪条路径。

JSONL 指“一行一个 JSON 对象”。会话文件以 `type: "session"` 的头开始。普通记录有自己的 ID 和父节点，其中的 `message` 才是对话内容。一次模型切换或压缩也能作为独立记录进入同一文件。

@pi packages/coding-agent/src/core/session-manager.ts#L43-L67

| 看见哪个 ID | 它连接什么 |
| --- | --- |
| 会话头的 `id` | 标识整个会话 |
| 普通记录的 `id` 和 `parentId` | 定位一条记录，并找到它在该分支上的前一条记录 |
| 工具请求的 `id` 和工具结果的 `toolCallId` | 把助手的一次调用和执行结果配对，同一条助手消息可以含多个调用 |

## 同一段历史怎样长出两个分支

假设用户让 Pi 改写程序，之后既想保留 Python 版本，又想尝试给原来的 TypeScript 版本补类型。图里用 U、A 简写用户和助手记录，字母仅用于说明树的结构。

<figure class="diagram">
<svg viewBox="0 0 720 230" role="img" aria-label="会话树">
<defs><marker id="a7" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--faint)"/></marker></defs>
<g font-size="12.5" text-anchor="middle">
<rect x="20" y="88" width="92" height="40" rx="8" fill="var(--bg)" stroke="var(--line-2)"/><text x="66" y="113" fill="var(--ink)">U1 列文件</text>
<rect x="142" y="88" width="92" height="40" rx="8" fill="var(--bg)" stroke="var(--line-2)"/><text x="188" y="113" fill="var(--ink)">A1</text>
<rect x="290" y="28" width="150" height="40" rx="8" fill="var(--bg)" stroke="var(--line-2)"/><text x="365" y="53" fill="var(--faint)">U2 用 Python 重写</text>
<rect x="470" y="28" width="92" height="40" rx="8" fill="var(--bg)" stroke="var(--line-2)"/><text x="516" y="53" fill="var(--faint)">A2</text>
<rect x="290" y="148" width="150" height="40" rx="8" fill="var(--accent-soft)" stroke="var(--accent)"/><text x="365" y="173" fill="var(--ink)">U2' 给它加上类型</text>
<rect x="470" y="148" width="92" height="40" rx="8" fill="var(--accent-soft)" stroke="var(--accent)"/><text x="516" y="173" fill="var(--ink)">A2'</text>
</g>
<g stroke="var(--faint)" stroke-width="1.2" fill="none" marker-end="url(#a7)"><path d="M112 108H140"/><path d="M234 102C262 90 266 56 288 50"/><path d="M440 48H468"/><path d="M234 114C262 126 266 160 288 166"/><path d="M440 168H468"/></g>
<g font-size="11.5" fill="var(--muted)"><text x="580" y="53">旧分支：仍在文件里</text><text x="580" y="173" fill="var(--accent-ink)">← 叶子：当前分支</text><text x="140" y="80">分叉点：A1 有两个孩子</text></g>
<text x="20" y="216" font-size="11.5" fill="var(--faint)">发给模型的永远是“从根走到叶子”的那条路径：U1 → A1 → U2' → A2'</text>
</svg>
<figcaption>回退和分叉不删除任何记录，只移动叶子。</figcaption>
</figure>

Pi 里对应的代码非常短。追加一条消息时，父节点就是当前叶子：

@pi packages/coding-agent/src/core/session-manager.ts#appendMessage

分叉只是移动叶子：

@pi packages/coding-agent/src/core/session-manager.ts#L1590-L1595

而“当前分支”就是从叶子沿着 `parentId` 一路走回根，再反转：

@pi packages/coding-agent/src/core/session-manager.ts#buildSessionPath

例如 `appendMessage` 把当前 `leafId` 填进新记录的 `parentId`，然后把新记录交给 `_appendEntry`。源码里的 `return entry.id` 返回的是这条会话记录的 ID。它和前面协议章节里由模型服务端返回的工具调用 ID 属于不同层。

`branch(id)` 校验目标存在并更新内存中的叶子。假如先从 A 回到先前的 B，再追加 C，C 的父节点就是 B。A 仍在文件里。若只移动指针、没有追加任何记录便关闭，重新打开时会按最后写入的记录重建叶子。

@pi packages/coding-agent/src/core/session-manager.ts#L1104-L1114

### 一个真实的 read，在会话文件里占几条记录？

这次采集先启动 Pi 1.5.0 CLI，用 `--session` 指定会话文件，通过已配置的 HTTPS 网关访问 MiniMax-M3.1-Flash。模型要求读取 Pi 上游 README 第 13 至 15 行，Pi 内置 `read` 执行并返回结果，模型再回答。退出后，启动第二个官方 Pi 进程，用 `--mode rpc --session` 打开刚才的同一文件，只读状态和历史。此处指向独立的持久化采集；第 1 章的 HTTP 采集使用 `--no-session`，来自另一次独立运行。[查看会话和 RPC 回执的公开字段](https://github.com/Jialei-03/learn-pi-agent/blob/main/labs/ch07/recorded/pi-session-rpc.json) · [直接用 Pi 复现](https://github.com/Jialei-03/learn-pi-agent/blob/main/labs/ch07/recorded/README.md)

@record node labs/ch07/pi-session-evidence.mjs

| JSONL 中的记录 | 这次实际的值 | 怎样与其他记录对应 |
| --- | --- | --- |
| 第 1 行 `session` | `version: 3` | 描述整份会话文件 |
| 第 2–3 行 `model_change`、`thinking_level_change` | 两条配置记录 | 状态变化本身不产生一条助手回答 |
| 第 4–5 行 `message` | `system`、`user` | 用户明确要求读取 README |
| 第 6 行 `message` | 助手条目 ID 为 `231eb290`，停止原因是 `toolUse` | 其内容里有工具名 `read`、参数和 API 返回的调用 ID |
| 第 7 行 `message` | 工具结果条目 ID 为 `0ab08236`，`parentId: "231eb290"` | 这一对短 ID 表示会话树上的位置；两条消息同时保存同一个 `call_01a232bc209874ed93ffbbbd`，用于关联工具调用 |
| 第 8 行 `message` | `assistant`，停止原因为 `stop` | 最后的回答接在工具结果之后 |

第二个进程的 `get_state` 返回 `messageCount: 5`，`get_messages` 依次返回 `system → user → assistant → toolResult → assistant`。磁盘有八行，因为会话头和两次配置变动各占一行。要确认“读取结果是否写入本地历史并在重启后恢复”，可以从第 7 行按 `toolCallId` 找到工具请求，用 `parentId` 核实所在分支，再和第二个进程的 `get_messages` 回执对照。要看服务商实际收到哪些字段，可查[第 1 章另一次独立运行的 HTTP 观测](01-from-api-to-agent.md)。[RPC 如何读这五条消息](19-sdk-rpc.md)

## 写文件失败时，为什么还要撤销内存变化？

@pi packages/coding-agent/src/core/session-manager.ts#L1160-L1207

新会话的一些初始化记录可以先留在内存。当有了用户或助手消息，Pi 才第一次创建文件，用 `wx` 避免覆盖已有文件，写完缓冲的记录。此后新记录用 `appendFileSync` 追加。

`_appendEntry` 会先保存旧叶子、更新内存列表和按 ID 查询的索引，再尝试落盘。`catch` 里依次撤掉列表末项、索引项、叶子指针。原因很具体：假如 B 没写成功，却允许下一条 C 把 B 当父节点，下次从磁盘就找不到 C 的前一条记录。这个回滚保障的是内存不会继续引用未写成功的父节点。

## 恢复会话时有两种“缺了一截”

**第一种缺的是文件字节。** 进程在写 JSON 的一半时退出，最后一行可能无法解析。Pi 实际打开文件走的是 `loadEntriesFromFile`。它分块解码 UTF-8，完整行交给 `parseSessionEntryLine`，空行或无法解析的行被跳过。若已有合法会话头且文件尾少了换行，还会补一个换行，让后续记录拥有独立的一行。

@pi packages/coding-agent/src/core/session-manager.ts#L617-L649

@pi packages/coding-agent/src/core/session-manager.ts#L652-L674

**第二种缺的是工具结果。** 文件里的 JSON 可以每行都完整，但最后只记到助手请求读文件。比如工具执行过程中进程退出，就没有可核实的执行结果。恢复时 Pi 不会因此断言工具成功或自动重做一个可能有副作用的操作。适配器准备发送历史时会检查未配对的调用，为缺失结果的 ID 生成带 `isError: true` 的消息，文字是 `No result provided`。

@pi packages/ai/src/api/transform-messages.ts#L179-L208

`Set` 像 Python 的集合，用来记录已经出现过结果的 ID。对于一条带多个调用的助手回复，已经有真实结果的调用可以保留，缺哪一项才补哪一项。原始日志和整理后的请求因此各有用途。

## 从磁盘记录到下一次请求，中间有两层整理

1. **会话层选路径。** `buildSessionProjection` 取当前叶子的祖先路径，处理压缩和上下文编辑，恢复适用的模型与思考级别。用 `flatMap` 把各个条目贡献的零条或多条消息合成一个列表。
2. **协议层整理消息。** 各适配器在构造请求时还可能跳过失败或取消的回复，给未完成的工具调用配结果，或者转换跨服务商不兼容的 ID。服务商接到的是可以处理的消息序列。

@pi packages/coding-agent/src/core/session-manager.ts#buildSessionProjection collapse=true

磁盘可以保留失败的调用、离开的分支以及压缩前的内容。某段历史还在文件里，与下一轮模型能否看到它，分别由上述两层决定。

### 为什么界面隐藏的消息，模型仍然能看到？

Pi 仓库里的 `plan-mode` 扩展有两件不同的事要记。它要保存开关和待办列表，供下次加载扩展时恢复。它还要把“当前处于规划模式”告诉模型，以免助手直接开始改文件。第一件事调用 `pi.appendEntry` 保存结构化状态；第二件事交回一条带 `display: false` 的消息，让界面省去一大段内部说明。

@pi packages/coding-agent/examples/extensions/plan-mode/index.ts#L116-L123

可以直接比较同一份上游示例里的两条路径。

| 调用来源 | 保存了什么 | 下次会被谁消费 |
| --- | --- | --- |
| `persistState()` 调用 `pi.appendEntry("plan-mode", ...)` | 结构化的模式状态和待办数据 | 扩展可以读取条目，恢复自己的状态 |
| `before_agent_start` 返回 `customType: "plan-mode-context"` 的消息 | 规划模式要遵守的说明，并设置 `display: false` | 界面不显示这段正文；发模型时按下方转换逻辑变成用户角色的消息 |

`display` 是界面呈现选择，`content` 是发送给模型的文字。两者在消息里单独保存。转换器取走 `content` 和时间戳，产出的协议角色是 `user`。如果你想确定这段文字是谁添加的，应回看原会话条目的 `customType`。模型协议里的 `user` 这个值本身无法区分“人输入”与“扩展注入”。[上游 plan-mode 生成的实际说明](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/coding-agent/examples/extensions/plan-mode/index.ts#L201-L231)

@pi packages/coding-agent/src/core/messages.ts#L162-L169

## 常见问题

::: interview 恢复会话会把所有分支一起发给模型吗？
普通情况下只取当前叶子到根之间的祖先，再按从根到叶子的顺序重建。另一个分支虽然也在同一文件里，除非显式引入它的摘要等内容，否则不会一并进入当前请求。
:::

::: interview 为什么补的是错误结果，而不再执行一次工具？
缺少结果只说明日志没有记录到结果。工具可能尚未开始，也可能已经改完文件才崩溃。盲目重做会重复副作用，补上说明缺失的结果则能恢复协议配对，保留不确定性。
:::

::: interview 会话恢复能把磁盘文件也恢复到旧版本吗？
会话树记录的是对话与会话状态。回到旧节点可以改变此后模型看到的历史，已经写入工作目录的文件仍是当前磁盘上的版本。还原工作区属于另一项机制。
:::
