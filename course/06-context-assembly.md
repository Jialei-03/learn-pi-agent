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

这份本地输出来自临时目录中的真实文件。课程脚本创建文件并调用 Pi 的资源加载器，没有请求模型。同一目录同时有 AGENTS.md 和 CLAUDE.md 时，可以直接从输出核对留下了哪一个。

@lab node labs/ch06/context-files.ts

## 一份系统提示具体有哪些内容

`buildSystemPromptSections` 为不同来源建立有名字的小节。默认开头交代 Pi 的身份；`tools` 放人能读懂的工具清单；`rules` 合并当前工具提供的规则；`docs` 告诉模型到哪里找 Pi 自身的文档；`project_context` 包含上一步读到的项目说明；`cwd` 是工作目录。项目若定义了定制提示，源码会走对应的组装分支。

@pi packages/coding-agent/src/core/system-prompt.ts#L151-L184

下框调用 Pi 的提示构造函数生成文本。输入是四个默认工具、一份示例项目说明和指定的工作目录。它展示这一组输入拼出的提示，具体会话的提示随实际配置变化。

@lab node labs/ch06/prompt.ts

注意 `read` 在这里出现两次的原因。提示里的一句话让模型知道何时用它，工具 schema 则告诉模型调用时 `path` 和 `offset` 必须怎么填。后者由模型适配器整理成供应商需要的结构。

### 换掉默认提示后，项目说明还在吗？

假设工作目录是 `/demo`，加载器已经读到 `/demo/AGENTS.md` 中的一句“用 pnpm test 运行测试。”。扩展作者想把开头改成“你是代码审阅助手”。用这组输入在本地调用 Pi 1.5.0 的 `buildSystemPromptState`，可以直接检查返回的 `content` 和 `sections`。

| 调用时额外传入的字段 | `content` 的值 | `sections` 中实际出现的键 |
| --- | --- | --- |
| 无 | 空字符串 | `preamble`、`tools`、`rules`、`docs`、`project_context`、`cwd` |
| `customPrompt: "你是代码审阅助手。"` | 空字符串 | `preamble`、`project_context`、`cwd` |
| `forceSystemPrompt: "只报告测试结果。"` | `只报告测试结果。` | 没有 `sections` 字段 |

读第二行时，注意源码里的右花括号。`if (customPrompt)` 只决定开头怎么写。添加 `project_context` 和 `cwd` 的语句在这组 `if/else` 之后，所以项目说明还在。`content` 为空字符串时，组装器会从 `sections` 得到最终文本。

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

下面是课程仓库 `labs/ch06/recorded/live.json` 的真实用量记录，来自 2026-11-05 对 MiniMax-M3.1-Flash 的请求。第一轮包含 1199 个输入 token，其中报告命中 128；第二轮输入增至 1236，其中命中 1152。命中部分是本次输入的一部分，可以用来核对“这次发了多少”和“其中复用了多少”。

@record node labs/ch06/live.ts cache | md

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
