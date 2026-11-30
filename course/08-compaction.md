---
motto: 会话文件保存发生过的事，压缩决定下一次请求还带哪些事。
learn:
  - 从上下文用量判断 Pi 何时发起压缩
  - 顺着 prepareCompaction 找到切点，读懂工具结果的边界
  - 区分模型生成的摘要、程序附加的路径与保留的原文
prereq: 第 6、7 章
time: 30 分钟
---

Pi 读过一个几千行的文件之后，你又问了一个新问题。这个文件的内容已经写进会话，但后续请求受模型上下文窗口限制。Pi 把较早的对话整理成一份交接摘要，把最近的原文接在后面。下面分别看它何时开始、从哪条消息切，以及下一次请求能看到什么。

## 两个额度各管什么

@pi packages/coding-agent/src/core/compaction/compaction.ts#L126-L130

@pi packages/coding-agent/src/core/compaction/compaction.ts#L267-L270

`settings.enabled` 开启时，条件是严格大于 `contextWindow - reserveTokens`。举个算术例子，假设窗口是 100000，默认预留 16384，估算用量 83616 还没有越线，83617 才满足条件。`keepRecentTokens` 的默认值 20000 在选切点时才用，表示想保留多少近期原文。它和判断是否开始压缩的阈值是两件事。

用量优先取最近一次有效模型回复报告的 token，再估算后续新增消息。会话后来可能发生过编辑或压缩，此前的数字已经对应另一份输入。`estimateProjectedContextTokens` 检查用量记录和这些变动的先后位置，必要时按当前可见消息重新估算。

@pi packages/coding-agent/src/core/compaction/compaction.ts#L243-L261

如果服务商已经返回上下文溢出错误，恢复还要检查产生错误的模型和当前会话状态。对需要重试的情况，Pi 将失败回复从可见上下文中略去，压缩后允许重试一次。`_overflowRecoveryAttempted` 记录这次机会是否已经用过，避免一直提交同一种失败请求。

@pi packages/coding-agent/src/core/agent-session.ts#L3092-L3106

## 从哪条消息开始保留

在 v1.5.0 的正常压缩路径上，`prepareCompaction` 先通过 `buildSessionProjection` 取得这条会话分支上实际可见的消息，再调用 `findProjectedCutPoint`。先做这一步可以避开被上下文编辑隐藏的旧回复。

@pi packages/coding-agent/src/core/compaction/compaction.ts#L876-L891

@pi packages/coding-agent/src/core/compaction/compaction.ts#L795-L816

先看两行 TS。`entries[i].messages.reduce((sum, message) => sum + estimateTokens(message), 0)` 类似 Python 的 `sum(estimate_tokens(m) for m in entries[i].messages)`。当累计达到额度时，`cutPoints.find((candidate) => candidate >= i)` 选出从这个位置往后遇到的第一个合法切点。`??` 后面给出找不到时的备用位置。

为什么不能从一条 `toolResult` 开始？因为它的 `toolCallId` 对应前面助手消息里的调用。如果只保留结果，模型收到一条“应答”，却找不到哪条请求问了这个问题。Pi 在枚举合法切点时显式排除了它。

@pi packages/coding-agent/src/core/compaction/compaction.ts#L351-L363

下图用十条示意消息演示这个循环。`call` 是含工具调用的助手消息，`result` 是工具响应，`asst` 是助手的文字回复。

::: steps findProjectedCutPoint 怎样从最新往回找到切点
--- `findProjectedCutPoint` 从**最新**的消息往回累加估算 token，攒够 `keepRecentTokens`（默认 20000）就停。先从最后一条 asst 开始数。
flowchart TB
  subgraph T1["第 1 轮"]
    direction LR
    M1["user"]:::dim --> M2["call"]:::dim --> M3["result"]:::dim --> M4["asst"]:::dim
  end
  subgraph T2["第 2 轮"]
    direction LR
    M5["user"]:::dim --> M6["call"]:::dim --> M7["result"]:::dim --> M8["asst"]:::dim
  end
  subgraph T3["第 3 轮"]
    direction LR
    M9["user"]:::dim --> M10["asst"]:::on
  end
  T1 --> T2 --> T3
--- 再往回：第 3 轮的 user、第 2 轮的 asst 也算进来，累计还没攒够。绿色是已经计入保留额度的消息。
flowchart TB
  subgraph T1["第 1 轮"]
    direction LR
    M1["user"]:::dim --> M2["call"]:::dim --> M3["result"]:::dim --> M4["asst"]:::dim
  end
  subgraph T2["第 2 轮"]
    direction LR
    M5["user"]:::dim --> M6["call"]:::dim --> M7["result"]:::dim --> M8["asst"]:::on
  end
  subgraph T3["第 3 轮"]
    direction LR
    M9["user"]:::done --> M10["asst"]:::done
  end
  T1 --> T2 --> T3
--- 加上第 2 轮的 `result`，累计终于 ≥ 额度，这就是“候选切点” `i`。
flowchart TB
  subgraph T1["第 1 轮"]
    direction LR
    M1["user"]:::dim --> M2["call"]:::dim --> M3["result"]:::dim --> M4["asst"]:::dim
  end
  subgraph T2["第 2 轮"]
    direction LR
    M5["user"]:::dim --> M6["call"]:::dim --> M7["result"]:::on --> M8["asst"]:::done
  end
  subgraph T3["第 3 轮"]
    direction LR
    M9["user"]:::done --> M10["asst"]:::done
  end
  T1 --> T2 --> T3
--- 但 `result` **不是合法切点**：`cutPoints` 里排除了所有工具结果。`cutPoints.find(c => c >= i)` 向后顺延到第一条合法消息，也就是它后面的 asst。
flowchart TB
  subgraph T1["第 1 轮"]
    direction LR
    M1["user"]:::dim --> M2["call"]:::dim --> M3["result"]:::dim --> M4["asst"]:::dim
  end
  subgraph T2["第 2 轮"]
    direction LR
    M5["user"]:::dim --> M6["call"]:::dim --> M7["result"]:::dim --> M8["asst"]:::on
  end
  subgraph T3["第 3 轮"]
    direction LR
    M9["user"]:::done --> M10["asst"]:::done
  end
  T1 --> T2 --> T3
--- 切点定在这条 asst：它和后面的 M9、M10 原样保留；M1～M7 交给模型总结（灰色）。保留部分里没有任何一条是“没有调用的结果”。
flowchart TB
  subgraph T1["第 1 轮"]
    direction LR
    M1["user"]:::dim --> M2["call"]:::dim --> M3["result"]:::dim --> M4["asst"]:::dim
  end
  subgraph T2["第 2 轮"]
    direction LR
    M5["user"]:::dim --> M6["call"]:::dim --> M7["result"]:::dim --> M8["asst"]:::done
  end
  subgraph T3["第 3 轮"]
    direction LR
    M9["user"]:::done --> M10["asst"]:::done
  end
  T1 --> T2 --> T3
--- 切点不是 user 消息，说明第 2 轮被切成了两半（split turn）：这一轮从 M5 开始，M5～M7 是被切开那一轮的前半段（橙色）。Pi 为它单独写一份摘要，再和历史的摘要合并。
flowchart TB
  subgraph T1["第 1 轮"]
    direction LR
    M1["user"]:::dim --> M2["call"]:::dim --> M3["result"]:::dim --> M4["asst"]:::dim
  end
  subgraph T2["第 2 轮"]
    direction LR
    M5["user"]:::on --> M6["call"]:::on --> M7["result"]:::on --> M8["asst"]:::done
  end
  subgraph T3["第 3 轮"]
    direction LR
    M9["user"]:::done --> M10["asst"]:::done
  end
  T1 --> T2 --> T3
:::

## 摘要怎样接住被切开的半轮

假设用户先提出问题，助手读取文件，然后才回答。切点落在最后的回答上时，近端保留了回答，提出问题的那一半被划到了前面。Pi 分出 `turnPrefixMessages` 专门总结这一轮的前半段。如果还存在更早的待总结历史，先生成历史摘要，再把两部分合成一个文本。

@pi packages/coding-agent/src/core/compaction/compaction.ts#L975-L989

@pi packages/coding-agent/src/core/compaction/compaction.ts#L1016-L1024

输入摘要模型前，`serializeConversation` 把消息标成用户文字、助手文字、工具调用或工具结果。工具输出有长度预算，思考块不进入转写。摘要提示要求保留目标、约束、已完成事项、下一步及关键路径。后续压缩还能把旧摘要放入 `<previous-summary>`，帮助更新已有记录；任何摘要都有可能漏掉细节。

@pi packages/coding-agent/src/core/compaction/utils.ts#serializeConversation collapse=true

### 摘要模型能看到长文件的最后一行吗？

用 Pi 1.5.0 的 `read` 读取同一版本仓库的 `.pi/prompts/pr.md`，可以把这个问题拆成两次测量。先看 `read.execute` 真正从磁盘返回的文本，再把这份内容作为一条 `toolResult` 传给 `serializeConversation`。这里只运行本地的读文件和转写函数。

| 检查位置 | 本次观察到的内容 |
| --- | --- |
| 工具返回的 `result.content[0].text` | 长度为 2187，末行是 `If no issues are found, say so under Bad and Ugly.` |
| 发给摘要模型前的转写文本 | 以 `[Tool result]: ` 开头，保留原文的前 2000 个长度单位，末尾加上 `[... 187 more characters truncated]` |

@pi packages/coding-agent/src/core/compaction/utils.ts#L93-L104

`text.slice(0, maxChars)` 相当于 Python 切片 `text[:max_chars]` 取前缀的写法。这里的计数单位是 JavaScript 字符串的 UTF-16 码元，跟 token 数和磁盘字节数各有区别。随后 `parts.push(...)` 把截短后的文字放进发给摘要模型的输入。原来的工具结果还在当前会话记录中。碰到“摘要怎么漏了命令最后一行的错误”时，可以先查那句话是否出现在这份转写里：如果它排在截断处之后，这一条工具消息就没把它提供给摘要模型。

@pi packages/coding-agent/src/core/compaction/utils.ts#L146-L154

### 一份保存下来的真实模型摘要

课程在 2026-11-05 保存了一份 MiniMax-M3.1-Flash 的摘要回复。录制器先构造三轮示例对话，交给 Pi 的 `prepareCompaction` 和 `compact`，再让真实 API 总结选中的内容。下面回放已保存的结果。录制里的“读文件、改代码、跑测试”属于示例输入；真实调用发生在**生成摘要**这一步。

@record node labs/ch08/pi-replay.ts

从记录里能读到三个有用的数值：保留预算为 60，历史摘要对应 4 条消息，单独总结的半轮有 7 条消息。摘要里的“继续检查 README”是模型根据较早历史写出的计划，后文的任务已经转向搜索问题。末尾的 `<modified-files>` 有不同的来源：Pi 按工具调用的名称和路径参数追踪文件，再将清单附加到摘要。它能说明记录里出现过相应操作，文件的当前内容仍需以磁盘为准。

@pi packages/coding-agent/src/core/compaction/compaction.ts#L1042-L1055

## 下一次请求带什么

会话写入 `compaction` 记录，其中的 `firstKeptEntryId` 指向第一条保留的条目。重建时，`buildContextEntries` 沿当前分支找到最近一次压缩，放入摘要，接上旧区间中需要保留的条目，再追加压缩之后的新条目。旧区间中的系统消息有专门的过滤逻辑。发模型前，内部的 `compactionSummary` 再被翻译成带说明文字的用户消息。

@pi packages/coding-agent/src/core/session-manager.ts#L494-L511

@pi packages/coding-agent/src/core/messages.ts#L176-L183

::: steps 压缩记录怎样改变发给模型的上下文
--- 压缩之前，发给模型的就是整条路径。文件里是 M1～M10；下面一行是压缩之后才会出现的上下文，现在还是灰色。
flowchart TB
  subgraph FILE["会话文件（只追加）"]
    direction LR
    Fold["M1–M7<br/>已被总结"]:::done --> K["M8–M10<br/>保留"]:::done --> C["compaction<br/>摘要 + firstKeptEntryId"]:::dim --> N1["新消息 N1"]:::dim
  end
  subgraph CTX["发给模型的上下文"]
    direction LR
    SYS["system"]:::dim --> SUM["摘要<br/>（user 消息）"]:::dim --> X1["M8–M10"]:::dim --> X2["N1"]:::dim
  end
  FILE --> CTX
--- 摘要生成成功后，**只追加一条 `compaction` 记录**：里面有摘要正文和 `firstKeptEntryId`（M8 的 id）。M1～M10 一条都没少。
flowchart TB
  subgraph FILE["会话文件（只追加）"]
    direction LR
    Fold["M1–M7<br/>已被总结"]:::done --> K["M8–M10<br/>保留"]:::done --> C["compaction<br/>摘要 + firstKeptEntryId"]:::on --> N1["新消息 N1"]:::dim
  end
  subgraph CTX["发给模型的上下文"]
    direction LR
    SYS["system"]:::dim --> SUM["摘要<br/>（user 消息）"]:::dim --> X1["M8–M10"]:::dim --> X2["N1"]:::dim
  end
  FILE --> CTX
--- 压缩之后用户又发来新消息 N1，同样追加在 compaction 记录后面。
flowchart TB
  subgraph FILE["会话文件（只追加）"]
    direction LR
    Fold["M1–M7<br/>已被总结"]:::done --> K["M8–M10<br/>保留"]:::done --> C["compaction<br/>摘要 + firstKeptEntryId"]:::done --> N1["新消息 N1"]:::on
  end
  subgraph CTX["发给模型的上下文"]
    direction LR
    SYS["system"]:::dim --> SUM["摘要<br/>（user 消息）"]:::dim --> X1["M8–M10"]:::dim --> X2["N1"]:::dim
  end
  FILE --> CTX
--- 构建上下文时先在路径上找**最后一条** `compaction`：它的摘要变成一条 user 消息，放在开头，前面加说明“之前的对话已被压缩”。
flowchart TB
  subgraph FILE["会话文件（只追加）"]
    direction LR
    Fold["M1–M7<br/>已被总结"]:::done --> K["M8–M10<br/>保留"]:::done --> C["compaction<br/>摘要 + firstKeptEntryId"]:::on --> N1["新消息 N1"]:::done
  end
  subgraph CTX["发给模型的上下文"]
    direction LR
    SYS["system"]:::done --> SUM["摘要<br/>（user 消息）"]:::on --> X1["M8–M10"]:::dim --> X2["N1"]:::dim
  end
  FILE --> CTX
--- 接着是从 `firstKeptEntryId` 开始、到 compaction 之前的消息，也就是 M8～M10，原样保留。M1～M7 不再发送，但仍在文件里。
flowchart TB
  subgraph FILE["会话文件（只追加）"]
    direction LR
    Fold["M1–M7<br/>已被总结"]:::done --> K["M8–M10<br/>保留"]:::on --> C["compaction<br/>摘要 + firstKeptEntryId"]:::done --> N1["新消息 N1"]:::done
  end
  subgraph CTX["发给模型的上下文"]
    direction LR
    SYS["system"]:::done --> SUM["摘要<br/>（user 消息）"]:::done --> X1["M8–M10"]:::on --> X2["N1"]:::dim
  end
  FILE --> CTX
--- 最后接上 compaction 之后的 N1。旧对话被替换的部分会改变请求前缀。实际缓存命中还取决于服务商和保留下来的相同前缀。
flowchart TB
  subgraph FILE["会话文件（只追加）"]
    direction LR
    Fold["M1–M7<br/>已被总结"]:::done --> K["M8–M10<br/>保留"]:::done --> C["compaction<br/>摘要 + firstKeptEntryId"]:::done --> N1["新消息 N1"]:::on
  end
  subgraph CTX["发给模型的上下文"]
    direction LR
    SYS["system"]:::done --> SUM["摘要<br/>（user 消息）"]:::done --> X1["M8–M10"]:::done --> X2["N1"]:::on
  end
  FILE --> CTX
:::

## 常见问题

::: interview 手动压缩之后，还能找回之前读过的文件原文吗？
原先的工具结果如果已写入会话，仍保存在原分支的历史中。当前请求只发送重建后的可见内容。若要知道文件此刻的内容，重新读取磁盘可以避开原始输出截断和后来修改文件带来的差异。
:::

::: interview 为什么不让模型每次都猜还剩下多少空间？
窗口上限、服务商用量和会话里新增的消息对宿主程序可见。Pi 能计算触发条件、选择有效切点、写入可恢复的记录。需要模型参与的是概括旧内容并保留工作进度。
:::
