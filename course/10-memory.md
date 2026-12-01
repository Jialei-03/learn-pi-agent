---
motto: 昨天的对话保存在会话里，今天新开的会话从项目文件重新得到团队约定。
learn:
  - 读懂项目说明、会话记录和压缩摘要各自的寿命
  - 跟踪上游自己的 AGENTS.md 如何进入 Pi 发给模型的系统提示
  - 根据实际的小节差异理解文字加入、保留和删除
prereq: 第 6、7、8 章
time: 25 分钟
---

## 为什么全新的会话也知道仓库的提交约定？

Pi 自己的仓库根目录有一份 `AGENTS.md`。其中一句是 `No emojis in commits, issues, PR comments, or code`，要求在提交、工单、PR 评论和代码里避免使用表情。打开过这个仓库的人不必先告诉模型这条约定。Pi 有一条从**磁盘上的项目说明**通往**当前系统提示**的路径。这条路径可以直接在本地核对。[固定版本的 AGENTS.md](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/AGENTS.md#L1-L9)

| 离开 Pi 再回来时，你希望保留什么 | 内容保存在何处 | 怎样重新出现 |
| --- | --- | --- |
| 仓库长期采用的工作约定 | 受版本控制的项目说明文件 | 新会话加载该仓库的上下文文件 |
| 昨天正在调试的问题和工具输出 | 该次会话的 JSONL 条目 | 用 `pi --continue` 继续最近的会话，或用 `pi --resume` 选择会话，重建所选分支 |
| 同一分支早期的目标和进度 | 该分支的 `compaction` 条目 | 组装压缩后的上下文时加入摘要，随后接上保留的消息 |

比如在聊天中告诉 Pi “下周还要遵守这个约定”，这句话首先成为当前会话的用户消息。要让同一个 Git 仓库的其他使用者也能看到它，一条可核对的路径是把约定写入项目的 `AGENTS.md` 并提交到仓库。写文件、写入 Git 历史、被下一次启动加载，各是独立的一步。

## 从 packages/coding-agent 启动，Pi 能找到哪份说明？

下面的观察基于 v1.5.0 的真实源码目录。给该版本的 `loadProjectContextFiles` 传入仓库的 `packages/coding-agent` 子目录作为 `cwd`，传入空的临时目录作为 `agentDir`。在这次运行中函数返回一项，路径是仓库根的 `AGENTS.md`，其正文以 `# Development Rules` 开头，包含上面那条提交约定。这个函数读取文件，整个检查不需要 API Key。

@pi packages/coding-agent/src/core/resource-loader.ts#loadContextFileFromDir

同一目录内，加载器依次尝试 `AGENTS.override.md`、`AGENTS.md`、其他大小写变体和 `CLAUDE.md` 系列，一旦成功读取就 `return`。因此同一层里有两份候选文件时，先命中的文件决定这一层的内容。

@pi packages/coding-agent/src/core/resource-loader.ts#L260-L302 collapse=true

跨目录的顺序则要读外层。它先检查 Pi 的用户配置目录，再从 `cwd` 向父目录查找。遇到文件时对列表调用 `unshift`，相当于 Python 的 `list.insert(0, item)`。查找从内向外，最终加入上下文的祖先文件从外向内。同一棵仓库里的工作树还有专门的去重判断。诊断时先查启动目录和 `--no-context-files`。Pi 的安全文档特别说明，拒绝项目信任后仍会加载这类上下文文件，除非明确关闭这个功能。[Pi 的项目信任规则](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/coding-agent/docs/security.md#L53-L58)

## 文件内容怎样出现在下一次请求里？

@pi packages/coding-agent/src/core/system-prompt.ts#L79-L86

`contextFiles.map(...)` 逐个取出 `{ path, content }`。模板字符串把路径放在 `<project_instructions>` 的属性里，把正文放在标签之间。Pi 将这些块收在 `project_context` 小节里。文件内容会作为指令文本交给模型；实际提交仍要检查是否遵守约定。

@pi packages/coding-agent/src/core/agent-session.ts#L1784-L1791

会话已经有过系统提示时，Pi 先把历史里有效的小节还原出来，再和当前加载的结果做差。用刚才实际读取的项目文件，分别调用 `buildSystemPromptSections` 生成“有该文件”和“文件列表为空”两组结果；保持 `cwd` 等其他选项一致，再直接运行下面的差异函数，得到三种情况。

| 传给差异函数的两个状态 | 函数实际返回什么 | 下一步的含义 |
| --- | --- | --- |
| 空列表 → 加载上游的 AGENTS.md | 只有 `project_context` 一个键，值含上述约定 | 要把这一小节加进系统上下文 |
| 同一份提示 → 同一份提示 | `undefined` | 没有变化，会话无需为此追加系统消息 |
| 已加载 → 空列表 | `{ project_context: null }` | 明确删除上一版的小节 |

@pi packages/coding-agent/src/core/system-prompt.ts#diffSystemPromptSections

这里的 `undefined` 表示整个函数没有补丁可交付；对象里某个键的 `null` 则是有效指令，告诉接收方删除那一节。历史重建时会按出现顺序应用这些补丁。阅读会话 JSONL 时只看最后一条系统消息，可能只看到一小段更新。

@pi packages/ai/src/utils/transcript.ts#L78-L89

## 常见问题

::: interview 我改了 AGENTS.md，可以从旧会话文件判断下一次请求一定拿到新文字吗？
旧文件记录的是当时的会话状态。要核对新文字，检查新启动或资源重载后加载了哪个路径，以及组装出的 project_context。模型是否真的遵守，还要看该次运行的工具行为与结果。
:::

::: interview 压缩摘要也写着同一条规则，新会话会自动继承这份摘要吗？
摘要保存在产生它的会话分支内。继续那个分支时会重建这份上下文；另开会话时，项目说明有独立的加载路径。如果一条规则需要长期供团队共用，可以直接在项目说明中查到、修改和评审它。
:::
