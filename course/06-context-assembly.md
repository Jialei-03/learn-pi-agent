---
motto: 系统提示是 Pi 按当前工具、项目说明与工作目录装配出来的文本。
learn:
  - 分清系统提示、工具 schema、历史消息和本轮新增内容
  - 从文件发现追到实际生成的系统提示
  - 区分提示缓存用量、上下文估算和持久化历史
prereq: 第 1、2、5 章
time: 40 分钟
---

## 用户提问之前，Pi 给模型准备了什么？

同一句“这个项目怎么跑测试”，在不同仓库里应该得到不同的答案。项目约定可能写在 `AGENTS.md`，当前允许的工具可能只有 `read`。这些信息由 Pi 收集并组装进请求。先按来源读这张图：工具的简短使用规则可进入系统提示，可以调用的参数结构另外进入 API 的工具声明。

<figure class="diagram">
<svg viewBox="0 0 720 300" role="img" aria-label="上下文的四层">
<g font-size="12.5">
<rect x="20" y="16" width="470" height="118" rx="10" fill="var(--bg-soft)"/>
<text x="36" y="38" font-weight="700" fill="var(--ink)">① 系统提示</text>
<g fill="var(--ink-2)"><text x="52" y="62">身份与规则 · 工具清单 · 文档指引</text><text x="52" y="84">项目说明（AGENTS.md / CLAUDE.md）</text><text x="52" y="106">Skills 目录（第 11 章）</text><text x="52" y="126">工作目录</text></g>
<rect x="20" y="144" width="470" height="36" rx="10" fill="var(--bg-soft)"/>
<text x="36" y="167" font-weight="700" fill="var(--ink)">② 工具声明</text><text x="140" y="167" fill="var(--ink-2)">每个工具的名字、描述、参数 JSON Schema</text>
<rect x="20" y="190" width="470" height="54" rx="10" fill="var(--bg-soft)"/>
<text x="36" y="213" font-weight="700" fill="var(--ink)">③ 对话历史</text><text x="140" y="213" fill="var(--ink-2)">user · assistant · toolResult · …</text>
<text x="140" y="233" font-size="11.5" fill="var(--faint)">占比最大，也增长最快（第 7、8 章）</text>
<rect x="20" y="254" width="470" height="36" rx="10" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="1"/>
<text x="36" y="277" font-weight="700" fill="var(--accent-ink)">④ 本轮的新内容</text><text x="160" y="277" fill="var(--ink-2)">用户新输入，或刚执行完的工具结果</text>
<g fill="var(--muted)" font-size="12"><text x="512" y="60">几乎不变</text><text x="512" y="84">偶尔变</text><text x="512" y="167">工具集变时才变</text><text x="512" y="213">只在末尾追加</text><text x="512" y="277">每次都是新的</text></g>
<path d="M690 20 V286" stroke="var(--line-2)" stroke-width="1"/><path d="M684 30 L690 20 L696 30" fill="none" stroke="var(--line-2)"/>
<text x="680" y="150" font-size="11.5" fill="var(--faint)" text-anchor="end" transform="rotate(-90 680 150)">越往上越稳定</text>
</g>
</svg>
<figcaption>越稳定的内容越靠前。这里按信息来源排列；各家 API 的具体字段位置见第 2 章。</figcaption>
</figure>

## Pi 会读取哪一份项目说明

同一目录依次尝试 `AGENTS.override.md`、`AGENTS.md`、`AGENTS.MD`、`CLAUDE.md`、`CLAUDE.MD`。成功读到第一个符合条件的文件，就把路径和正文一起返回。

@pi packages/coding-agent/src/core/resource-loader.ts#loadContextFileFromDir

`for (const filename of candidates)` 类似 Python 的 `for filename in candidates:`。目录存在但文件不可读时，函数可以继续尝试下一个候选文件名；如果都没有，就返回 `null`。

不同目录的说明可以同时生效。`loadProjectContextFiles` 先处理用户级目录，然后从工作目录逐级向文件系统根走。每发现一份就 `unshift` 到列表头，近似 Python 的 `insert(0, file)`。因此遍历方向由近到远，最终顺序却是祖先在前、当前目录在后。嵌套 Git worktree 和重复路径另有去重处理。

@pi packages/coding-agent/src/core/resource-loader.ts#L260-L302

可以直接在本课固定的 Pi 仓库里对照这条规则。仓库根目录有一份 `AGENTS.md`，其中有 `Commands` 和 `Git` 等协作约定。在固定版本的 `packages/coding-agent` 目录启动会话时，向上扫描会经过仓库根目录；用户级或其他祖先目录的说明是否参与，取决于启动环境。看源码里的 `contextFile.path`，才能知道每段文字来自哪个目录。[Pi 仓库的项目说明原文](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/AGENTS.md#L44-L75)

## 一份系统提示具体有哪些内容

`buildSystemPromptSections` 为不同来源建立有名字的小节。默认开头交代 Pi 的身份；`tools` 放人能读懂的工具清单；`rules` 合并当前工具提供的规则；`docs` 告诉模型到哪里找 Pi 自身的文档；`project_context` 包含上一步读到的项目说明；`cwd` 是工作目录。项目若定义了定制提示，源码会走对应的组装分支。

@pi packages/coding-agent/src/core/system-prompt.ts#L151-L184

源码里可以直接找到默认身份句的开头 `You are a coding assistant running inside pi`。再看 `visibleTools.map(...).join("\n")`：Pi 先从本次公开声明的工具里挑出有说明文字的项，把它们拼成每行一个工具的清单。如果本次只启用了 `read`，不能把其他会话默认启用的工具都照抄进这一份清单。

提示里的清单回答“什么时候可以用 read”；HTTP 请求的工具声明还要给出“参数怎样填”。例如 `path` 是必填字符串，`offset`、`limit` 是可选数值。第 2 章可以沿着一个真实请求核对这两种信息各自出现在哪里。

在第 1 章同一次实录里，可以检查这些名字是什么时候变成实际请求的。Pi 最早的 `system` 消息事件中，`content` 是空字符串，真正的内容分开放在 `sections.preamble`、`tools`、`rules`、`docs`、`cwd` 五项里，`toolsAdded` 另带工具声明。然后看 `requests[0].body.messages[0].content`：身份句已成为第一段，后面能直接读到 `<tools>`、`<rules>`、`<docs>` 和 `<cwd>`，其中一条规则写着 `Use read to examine files instead of cat or sed.`。同一次运行里，内部拆成多段的提示和网络上发出的一个长字符串都可以查到。[核对 Pi 事件和出站系统提示](https://github.com/Jialei-03/learn-pi-agent/blob/main/labs/ch01/recorded/pi-minimax-read.json)

### 换掉默认提示后，项目说明还在吗？

传给 `buildSystemPromptState` 的不同选项会落在不同的返回分支。下面是按上游源码整理的读取顺序。

| 调用方给了什么 | 最终提示从哪里得到 | 项目说明会怎样 |
| --- | --- | --- |
| 使用默认提示 | `content` 为空，具名的 `sections` 提供身份、工具、规则等内容 | 有上下文文件时加入 `project_context` |
| `customPrompt` | `sections.preamble` 采用自定义文字 | `if (customPrompt)` 后仍统一处理项目说明和工作目录 |
| `forceSystemPrompt` | 提前返回，`content` 直接使用所给的字符串 | 这条路径不会再构造具名的 `sections` |

第二行容易读错。结束 `if/else` 的右括号只划定默认开头和自定义开头的选择，后面的 `if (contextFiles.length > 0)` 仍可以执行。第三行则在外层函数里 `return`，控制流已经离开。

@pi packages/coding-agent/src/core/system-prompt.ts#L194-L209

第三行走了另一条代码路径。`return { content: input.forceSystemPrompt }` 立即结束函数，后面的 `buildSystemPromptSections(input)` 没有机会运行。这个选项实际来自扩展的 `before_agent_start` 钩子。若一个扩展返回了 `systemPrompt`，调试时就该先看它交回的完整文本里是否保留了项目说明。

@pi packages/coding-agent/src/core/extensions/runner.ts#L1454-L1462

## 会话中途改变工具或项目说明

Pi 在重新准备提示时拿到“当前应该有的小节”，再从对话中重建“已经告诉模型的小节”。`diffSystemPromptSections` 只收集变化的键。一个小节消失时用 `null` 表示移除，所有小节都相同时不产生补丁。

@pi packages/coding-agent/src/core/system-prompt.ts#diffSystemPromptSections

@pi packages/coding-agent/src/core/agent-session.ts#L1779-L1791

举例：重新加载项目资源后，测试命令从 npm 改成 pnpm。原来的历史能说明前几轮为什么用了 npm。新生成的系统消息更新 `project_context`，后面的请求才带着新要求。这里追踪的是资源刷新后的组装逻辑；磁盘上刚被编辑的说明是否已进入这次请求，要看资源加载器何时重新读取。

@pi packages/ai/src/utils/text.ts#renderSystemMessageUpdate

## 提示缓存命中和“模型记住了”有什么区别？

客户端仍然提交这次请求需要的上下文。服务商若能复用相同前缀的计算结果，就可能报告部分输入命中缓存。服务商的分块、有效期和计费规则都会影响实测数字。

回看[第 2 章的 Pi CLI 协议记录](02-model-protocol.md)。先找服务商的 `prompt_tokens`，再看其中是否报告 `prompt_tokens_details.cached_tokens`。同一个 token 可以同时属于“输入总量”和“其中命中缓存的部分”。Pi 适配器把普通输入、缓存读取和缓存写入分开计数，才能把三个栏目相加还原输入总量。新工具结果在第二次请求的后部追加，前面的系统指令和较早消息仍作为输入发给服务商。前缀相同提供了复用的可能；命中了多少，要由该次响应的用量字段说明。这次第二轮服务端报告 1109 个输入 token，其中 1009 个命中缓存，Pi 将剩余的 100 个记为普通输入。

## 没发请求时，界面怎样估算用量？

@pi packages/ai/src/utils/estimate.ts#estimateContextTokens

这段代码先找最近一条仍然适用于当前前缀、带有效用量的成功助手回复。把它的用量当基数，再估算之后新增的消息。举例：刚读回一大段文件，此刻模型还没有报告包含它的新用量，只能先估算增量。如果压缩等操作使旧用量不再适用，Pi 会退回逐条估算。服务商随后报告的 token 数和本地估计可以不同。

## 常见问题

::: interview 模型能从第一次用户消息直接知道工作目录吗？
当前目录来自 Pi 的运行环境，由提示构造函数放进 cwd 小节。项目说明和工具结果也需要 Pi 显式读取并装配。单独一条用户问题不会自动暴露本地目录。
:::

::: interview 为什么项目说明正文和它的路径要一起保留？
多个目录可以各有一份说明。保存路径能告诉模型每段约定来自哪里，也有助于人检查哪个同名文件优先、某个子项目的约定是否被加载。
:::

::: interview 改完一份 AGENTS.md，之前那条系统消息要重写吗？
Pi 可把已经声明的小节与重新生成的小节比较，追加只含变化项的更新消息。发送到具体服务商时，适配器再决定怎样表达这些消息。
:::
