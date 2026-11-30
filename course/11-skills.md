---
motto: Pi 先告诉模型有哪些说明书。需要哪一本，再把那一本的内容放进对话。
learn:
  - 在 Pi 仓库里辨认一个实际使用的 Skill 和它引用的文件
  - 分清磁盘扫描、提示里的目录与正文明文进入对话三个时机
  - 看懂 /skill:名字 和提示模板的两个展开函数
prereq: 第 5、6 章
time: 25 分钟
---

Pi 自己的仓库里有一份 `github-work`，告诉 Agent 如何处理这个仓库的 issue 和 PR。假设你请它看一个 PR，即使仓库里有多份工作流程，也没必要让每次请求都附上它们的全文。这一章用这份真实文件看 Pi 如何找到说明、列出说明，以及何时读取正文。

## 先看一份上游自己用的 Skill

@pi .pi/skills/github-work.md#L1-L15

顶部两个 `---` 之间是元信息（frontmatter）。`name` 用于标识这份 Skill，`description` 告诉模型它适用于哪类任务。正文给出的对应关系很具体：如果任务是审阅 PR，就去读仓库里的 `.pi/prompts/pr.md`。那份文件的开头也确实存在。

@pi .pi/prompts/pr.md#L1-L7

这里有两个不同的“读”：Pi 启动时在本机打开 Skill 文件，提取名字和描述；模型能从一次请求里看到多少内容，则取决于 Pi 放入了什么。磁盘上整个文件被程序读过，完全不意味着这些字已经发给模型。

## 怎样从磁盘得到目录

常见的组织方式是一个目录内放 `SKILL.md` 和相关文件。Pi 的扫描器还支持指定技能根目录下的独立 Markdown 文件，这就是 `.pi/skills/github-work.md` 能被识别的原因。进入子目录时，`includeRootFiles` 变成 `false`，其他普通笔记不会沿途全部被当成 Skill。找到有效的 `SKILL.md` 时，当前技能目录的扫描在这里收束。

@pi packages/coding-agent/src/core/skills.ts#L210-L222

@pi packages/coding-agent/src/core/skills.ts#L255-L268

`loadSkillFromFile` 解析文件头、检查描述和名字。没有非空描述就不会加入列表；部分名字格式问题只产生诊断记录。多个文件提供相同名字时，Pi 在 `Map` 中保留先收录的项，并保存冲突的两个路径。调试“看到了另一个同名 Skill”时，找到这两个路径比反复更改模型提示有效。项目级 Skill 的加载还受项目信任控制。

@pi packages/coding-agent/src/core/skills.ts#L437-L453

## 模型第一次看到的只有目录

@pi packages/coding-agent/src/core/skills.ts#formatSkillsForPrompt

`skills.filter((s) => !s.disableModelInvocation)` 可以按 Python 的列表推导来读：取出所有没有关闭自动展示的项。随后每项写入名字、描述和文件位置。正文、附带脚本和参考资料都没有写进这段字符串。目录把 `github-work` 介绍给模型，模型还需要请求一次文件读取才能看到上面的步骤；若继续读其中的 PR 模板，才会再获得模板正文。这种按需展开称为“渐进式披露”。

Pi 会根据可用工具调整目录开头的提示：可以直接调 `read` 时推荐它，只能直接调 `bash` 时推荐后者；文件读取工具已被选择、但只能通过其他工具间接访问时，给出不点名工具的提示。若连间接读取的入口也没有，就不放这个小节。

@pi packages/coding-agent/src/core/system-prompt.ts#L173-L181

这也解释了为什么 `description` 值得写得具体。模型选择要不要打开说明书时，看到的是目录里的描述。“处理 GitHub 工作”可能包含许多事情，Pi 这份文件明确写了 issue 调查和 PR 审阅。描述提供线索，模型是否在某次具体对话里采用它，不能仅从加载成功推出。

<figure class="diagram">
<svg viewBox="0 0 720 190" role="img" aria-label="渐进式披露的三层">
<g font-size="12">
<text x="20" y="22" font-weight="700" fill="var(--muted)">内容</text>
<text x="470" y="22" font-weight="700" fill="var(--muted)">什么时候进入上下文</text>
<rect x="20" y="34" width="120" height="40" rx="6" fill="var(--accent-soft)" stroke="var(--accent)"/>
<text x="32" y="52" font-weight="700" fill="var(--accent-ink)">① 目录</text>
<text x="32" y="67" font-size="11" fill="var(--accent-ink)">名字 + 描述 + 位置</text>
<text x="470" y="52" fill="var(--ink)">可见的 Skill 列进系统提示</text>
<text x="470" y="67" font-size="11" fill="var(--faint)">github-work 的名字、描述和位置</text>
<rect x="20" y="84" width="260" height="40" rx="6" fill="var(--bg)" stroke="var(--line-2)"/>
<text x="32" y="102" font-weight="700" fill="var(--ink)">② Skill 正文</text>
<text x="32" y="117" font-size="11" fill="var(--muted)">步骤、约定、注意事项</text>
<text x="470" y="102" fill="var(--ink)">按任务读取，或用 /skill:名字 展开</text>
<text x="470" y="117" font-size="11" fill="var(--faint)">例如 github-work.md 的流程</text>
<rect x="20" y="134" width="430" height="40" rx="6" fill="var(--bg-soft)" stroke="var(--line-2)" stroke-dasharray="4 3"/>
<text x="32" y="152" font-weight="700" fill="var(--ink)">③ 附带文件</text>
<text x="32" y="167" font-size="11" fill="var(--muted)">references/ 参考资料 · scripts/ 脚本 · assets/ 模板</text>
<text x="470" y="152" fill="var(--ink)">正文指向它们、任务需要时才读</text>
<text x="470" y="167" font-size="11" fill="var(--faint)">例如按正文指引读取 pr.md</text>
</g>
</svg>
<figcaption>系统提示先给位置，后续按任务需要获取正文和参考资料。</figcaption>
</figure>

## 用户直接输入 /skill:github-work 时

@pi packages/coding-agent/src/core/agent-session.ts#L2232-L2246

这条路径无需等待模型自行挑选。依次读这几行：

1. `text.startsWith("/skill:")` 检查输入开头。`spaceIndex` 把名字和后面的参数分开，`slice(7)` 跳过七个字符的前缀。
2. `.find((s) => s.name === skillName)` 在已加载列表里找第一个同名 Skill。没有找到时，函数把用户原文送回原有输入流程。
3. `readFileSync` 从磁盘读正文，`stripFrontmatter` 去掉元信息；Pi 用带名字、文件位置和基准目录说明的 `<skill>` 包住正文。
4. 返回的字符串把用户的附加参数接在正文之后。它进入这次用户消息；在工具执行阶段之前，Pi 已经完成展开。

`disable-model-invocation` 控制的是目录可见性。已加载的条目仍可由 `/skill:名字` 通过名称查找。这个设置不会修改进程的文件访问权限。

## 提示模板如何处理参数

`github-work` 指向的 `pr.md` 同时是一份提示模板。它写着 `You are given one or more GitHub PR URLs: $@`。当用户直接输入 `/pr` 并附上参数，`expandPromptTemplate` 按命令名找模板，解析参数，再用 `substituteArgs` 生成提示文字。

@pi packages/coding-agent/src/core/prompt-templates.ts#L309-L323

@pi packages/coding-agent/src/core/prompt-templates.ts#L88-L106

`$1` 表示第一个参数，`$@` 表示把所有参数用空格连接；模板里也可写 `${1:-默认值}`。从第二个参数起取两个时，写 `${@:2:2}`。实现先把 2 转成从零开始的下标 1，再执行 `args.slice(1, 3)`，相当于 Python 的 `args[1:3]`。这里只展开一遍，来自参数的普通文字保留原样。直接读取 `pr.md` 文件则只是读取原文，只有进入模板的展开路径才会替换占位符。

### 带空格的参数为什么要加引号？

Pi 仓库里的另一个真实模板 `dup.md` 用 `$1` 接收第一个参数，正常用途是查找某个 issue 的重复报告。取它的正文交给 Pi 1.5.0 的模板展开函数，用含空格的短语来观察分词，只检查结果字符串即可。这里没有访问 GitHub。

@pi .pi/prompts/dup.md#L1-L8

| 输入给 Pi 的文本 | 本地解析出的 `args` | 模板第一句末尾 `$1` 所在位置 |
| --- | --- | --- |
| `/dup empty panel` | `["empty", "panel"]` | `empty` |
| `/dup "empty panel"` | `["empty panel"]` | `empty panel` |
| `/dup "" second` | `["", "second"]` | 空字符串 |
| `/dup "$1"` | `["$1"]` | 字面文字 `$1` |

第三行能解释源码为什么要用 `hasToken`。遇到引号时，即使 `current` 还没有一个字符，参数也已经开始；下一次遇到引号外的空白，`args.push(current)` 就把这个空字符串放到第一个位置。否则 `second` 会错误地挪到第一位。第四行说明匹配占位符只扫描一次模板原文，填进去的 `$1` 按照普通参数文字保留。

@pi packages/coding-agent/src/core/prompt-templates.ts#L32-L53

## 常见问题

::: interview Skill 提到一个脚本，Pi 会自动执行吗？
加载 Skill 时，Pi 收集目录；显式展开时，Pi 读取 Markdown。脚本真正运行还需要一次工具调用，并依赖环境中可用的执行能力。看会话时，把“看到了步骤”和“出现了相应工具结果”分开。
:::

::: interview 一份 Skill 和一个新的工具应该怎么区分？
Skill 提供做某件事的说明，可以调动已经存在的工具。新工具则提供可以被运行的实现、参数描述和结果。例如 PR 审阅 Skill 可以说明哪些文件值得读，真正读取文件的仍是 read 等工具。
:::
