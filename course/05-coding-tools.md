---
motto: 知道工具读的是什么、返回的是什么，才能解释模型下一步为什么这样做。
learn:
  - 区分工具注册表与当前启用的工具
  - 理解 read 的行号、返回上限与文件读取成本
  - 从精确匹配、冲突检查读到 edit 写回磁盘
  - 找出 bash 如何选 shell、处理超时与保留输出
prereq: 第 3、4 章
time: 50 分钟
---

## 默认工具与可选工具

未覆盖配置的新会话，默认名称列在 `DEFAULT_TOOL_NAMES`。会话创建时还会考虑配置、显式指定的工具以及排除选项。读源码时先区分“Pi 实现了这个名字”和“这次模型能看到它”。

@pi packages/coding-agent/src/core/settings-manager.ts#L84-L90

@pi packages/coding-agent/src/core/sdk.ts#L282-L295

| 想让 Pi 做什么 | 工具 | 回给模型的内容 |
| --- | --- | --- |
| 阅读已知文件 | `read` | 文本的一段或图片内容 |
| 替换文件中的特定内容 | `edit` | 操作结果，另有供界面的 diff |
| 创建或整文件写入 | `write` | 写入结果 |
| 运行命令 | `bash` | 标准输出和标准错误，经长度控制 |
| 找到某段文字、某种文件名或目录里的条目 | 可选的 `grep`、`find`、`ls` | 三者分别返回匹配行、匹配路径和目录清单 |

此版本工具名称的联合类型里还有 `powershell`。TypeScript 的 `"read" | "bash" | …` 表示允许的值可以是其中任何一个，在默认工具列表里只选了其中四个。

@pi packages/coding-agent/src/core/tools/index.ts#L93-L105

## 从 read.ts 顶部认出三种导入

@pi packages/coding-agent/src/core/tools/read.ts#L1-L11

- `import { access as fsAccess, readFile as fsReadFile } from "fs/promises"` 来自 Node 的内建文件系统模块。`as` 给名字起本地别名，像 Python 的 `from os import access as fs_access`。这行先取到函数，等后面出现 `fsReadFile(path)` 才真正读文件。
- `import { resolveReadPathAsync } from "./path-utils.ts"` 来自 Pi 当前源码目录。`./` 以导入它的文件为基准；这个函数稍后把工具参数中的文件名和会话工作目录结合起来。两种路径的基准要分清。
- `import type { ExtensionContext, ToolDefinition } from "../extensions/types.ts"` 只提供类型，`../` 表示上级目录。TypeScript 用它检查代码，这条类型导入在生成的 JavaScript 中会被移除。

@pi packages/coding-agent/src/core/tools/read.ts#L47-L60

`ReadOperations` 规定“需要哪些函数”。`readFile: (absolutePath: string) => Promise<Buffer>` 表示输入路径，异步得到文件字节。紧随其后的 `defaultReadOperations` 才把具体函数放进对象。`readFile: (path) => fsReadFile(path)` 可以按 Python 的 `lambda path: fs_read_file(path)` 理解。默认实现委托 Node 读取本地文件，工具也允许宿主注入另一套读取实现。

## read 如何读取 README 的第 10 到 12 行

示意参数是 `{ path: "README.md", offset: 10, limit: 3 }`。对文本文件，Pi 先从工作目录解析相对路径、检查能否访问，随后读入文件字节、按 UTF-8 转成文本，再按换行符分割。`offset` 从 1 数，数组下标从 0 数，所以取第 10 行要用下标 9。

@pi packages/coding-agent/src/core/tools/read.ts#L151-L174

`allLines.slice(startLine, endLine)` 含起点、不含终点，这里相当于 Python 的 `all_lines[9:12]`。它返回第 10、11、12 行。由此也能看出：这版 `read` 的分页限制的是**交给模型的输出**，文本分支仍先把整个文件读入内存。

@pi packages/coding-agent/src/core/tools/read.ts#L175-L198

超出返回上限时，文末提示模型下一次该用哪个 `offset`。单行本身就超出字节上限时，源码走另一个分支，返回提取部分字节的建议。

Pi 的维护者把这个边界写进了上游工具测试。测试在磁盘创建 2500 行文本，然后直接调用发行版源码的 `readTool.execute`。这里的 `"test-call-3"` 由**测试代码**传给本地工具；它在这个单元测试中用来标识调用。第 1 章看到的线上调用 ID 则来自模型 API 响应。

@pi packages/coding-agent/test/tools.test.ts#L101-L113 hl=103-106,109-112

读最后四个断言就能知道上游承诺的边界。输出应含第 1 行和第 2000 行，不能含第 2001 行的正文；同时应告诉调用者从 `offset=2001` 继续。再看相邻的字节测试，输入只有 500 行，但每行都很长；断言检查续读提示中带有字节限制。50 KiB 等于 51,200 **字节**，同样数量的中文字符和 ASCII 字符可能占用不同空间。[上游的字节上限测试](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/coding-agent/test/tools.test.ts#L115-L127)

### 读文件时的取消

第 3 章说过，取消是协作式的：工具必须自己在可能阻塞的地方检查信号。`read` 是一个很好的范例。它开始前先看一眼 `signal.aborted`；然后注册 `abort` 监听，一触发就立即让整个调用失败；之后每一个 `await`（解析路径、检查文件是否可读、检测图片类型、读内容）回来时，都先检查 `aborted` 标记，已经取消就不再往下做：

@pi packages/coding-agent/src/core/tools/read.ts#L110-L128 hl=110,119,124,127

这样即使一次读文件卡在慢速的网络磁盘上，用户按下 Esc 之后工具也会提前结束等待；已经提交给操作系统的那一次磁盘读取仍可能完成。

### 模型写路径的各种习惯

路径解析看起来平淡无奇，但 Pi 在这里处理了不少真实世界的怪事：

@pi packages/coding-agent/src/core/tools/path-utils.ts#L40-L84

`stripAtPrefix`：模型常把对话里的 `@src/cli.ts`（很多界面用 @ 引用文件）原样当成路径。`tryMacOSScreenshotPath`：macOS 截图文件名里 AM/PM 前面是一个窄的不换行空格，用户在对话里复制粘贴时它变成了普通空格，文件就“找不到”了。`tryNFDVariant`：macOS 的文件系统用另一种 Unicode 规范形式（NFD）保存带重音或部分组合字符的文件名，和模型输出的形式（NFC）字节不同。

## write 和 edit 如何避免覆盖错误的内容

`write` 接收路径和完整新内容，创建所需的父目录，随后写入整个文件。它适合新文件或明确的整体替换。`edit` 还要求给出 `oldText`，在准备写回前先验证预期的旧内容是否能定位。两种工具都对同一路径使用修改队列。

@pi packages/coding-agent/src/core/tools/write.ts#L63-L89

@pi packages/coding-agent/src/core/tools/edit.ts#L20-L48

`edit` 允许一次请求提交多处替换。所有位置都在原文上判断：旧文本为空、有多个匹配、替换区间互相重叠，均可能让期望修改不唯一，因此要提前报告。

@pi packages/coding-agent/src/core/tools/edit-diff.ts#applyEditsToNormalizedContent collapse=true

遇到直引号与弯引号、行尾空白等差异时，Pi 可以在归一化字符串中再找一次。定位之后还要保留其他行的原样。下图用两行示例文本说明这个细节。

::: steps 一次 edit 怎样把直引号匹配到弯引号
--- 文件里是 `title = “Demo”` 和 `note = ‘保留’`（弯引号），模型给的 `oldText` 是 `title = "Demo"`（直引号）。第一关：每段 `oldText` 都不能为空。
flowchart TB
  subgraph P1["找到位置"]
    direction LR
    V1["① oldText<br/>非空"]:::on --> V2["② 精确<br/>匹配"]:::dim --> V3["③ 归一化<br/>后匹配"]:::dim --> V4["④ 唯一"]:::dim
  end
  subgraph P2["应用并写回"]
    direction LR
    V5["⑤ 不重叠"]:::dim --> V6["⑥ 覆盖<br/>涉及的行"]:::dim --> V7["⑦ 内容<br/>有变化"]:::dim --> W["写回磁盘"]:::dim
  end
  P1 --> P2
--- 第二关：`fuzzyFindText` 里的 `indexOf` 精确匹配失败，字节不一样。`applyEditsToNormalizedContent` 不是报错：只要有一段 edit 用了模糊匹配（`usedFuzzyMatch`），整体改用**归一化后的文本**去匹配。
flowchart TB
  subgraph P1["找到位置"]
    direction LR
    V1["① oldText<br/>非空"]:::done --> V2["② 精确<br/>匹配"]:::on --> V3["③ 归一化<br/>后匹配"]:::dim --> V4["④ 唯一"]:::dim
  end
  subgraph P2["应用并写回"]
    direction LR
    V5["⑤ 不重叠"]:::dim --> V6["⑥ 覆盖<br/>涉及的行"]:::dim --> V7["⑦ 内容<br/>有变化"]:::dim --> W["写回磁盘"]:::dim
  end
  P1 --> P2
--- 第三关：弯引号归一化成直引号后，`indexOf` 命中第 1 行，记下位置和长度。
flowchart TB
  subgraph P1["找到位置"]
    direction LR
    V1["① oldText<br/>非空"]:::done --> V2["② 精确<br/>匹配"]:::done --> V3["③ 归一化<br/>后匹配"]:::on --> V4["④ 唯一"]:::dim
  end
  subgraph P2["应用并写回"]
    direction LR
    V5["⑤ 不重叠"]:::dim --> V6["⑥ 覆盖<br/>涉及的行"]:::dim --> V7["⑦ 内容<br/>有变化"]:::dim --> W["写回磁盘"]:::dim
  end
  P1 --> P2
--- 第四、五关：归一化文本里 `oldText` 恰好出现一次，才算唯一；多段修改按位置排序后，前一段的结尾不能越过后一段的开头。这里只有一段，都通过。
flowchart TB
  subgraph P1["找到位置"]
    direction LR
    V1["① oldText<br/>非空"]:::done --> V2["② 精确<br/>匹配"]:::done --> V3["③ 归一化<br/>后匹配"]:::done --> V4["④ 唯一"]:::on
  end
  subgraph P2["应用并写回"]
    direction LR
    V5["⑤ 不重叠"]:::on --> V6["⑥ 覆盖<br/>涉及的行"]:::dim --> V7["⑦ 内容<br/>有变化"]:::dim --> W["写回磁盘"]:::dim
  end
  P1 --> P2
--- 第六关：`applyReplacementsPreservingUnchangedLines` 按行覆盖回原文：只替换命中的第 1 行，第 2 行的 `‘保留’` 仍是原始字节，不会被顺手改成直引号。
flowchart TB
  subgraph P1["找到位置"]
    direction LR
    V1["① oldText<br/>非空"]:::done --> V2["② 精确<br/>匹配"]:::done --> V3["③ 归一化<br/>后匹配"]:::done --> V4["④ 唯一"]:::done
  end
  subgraph P2["应用并写回"]
    direction LR
    V5["⑤ 不重叠"]:::done --> V6["⑥ 覆盖<br/>涉及的行"]:::on --> V7["⑦ 内容<br/>有变化"]:::dim --> W["写回磁盘"]:::dim
  end
  P1 --> P2
--- 最后一关：替换后的内容和原文相同就抛错，否则写回磁盘（BOM 和 Windows 换行在这之后还原）。
flowchart TB
  subgraph P1["找到位置"]
    direction LR
    V1["① oldText<br/>非空"]:::done --> V2["② 精确<br/>匹配"]:::done --> V3["③ 归一化<br/>后匹配"]:::done --> V4["④ 唯一"]:::done
  end
  subgraph P2["应用并写回"]
    direction LR
    V5["⑤ 不重叠"]:::done --> V6["⑥ 覆盖<br/>涉及的行"]:::done --> V7["⑦ 内容<br/>有变化"]:::on --> W["写回磁盘"]:::on
  end
  P1 --> P2
:::

上游工具测试把 `foo foo foo` 写进实际文件，要求把 `foo` 改为 `bar`。对文件中的三个位置而言，这个请求都成立。Pi 报出的错误明确说有 3 处匹配；测试断言检查的是 `execute()` 返回的 Promise 拒绝并给出这个错误。

@pi packages/coding-agent/test/tools.test.ts#L329-L340 hl=331-332,335-339

同一文件中值得对照的是紧接着的成功用例。输入文件有 alpha、beta、gamma、delta 四行，单次调用指定两处不重叠替换。测试最后用 Node 的 `readFileSync` 再读磁盘，比对包含换行符的完整字符串。工具返回“替换了 2 块”和磁盘上的确只有两行改变，是两个分别检查的事实。[上游对返回值和文件正文的断言](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/coding-agent/test/tools.test.ts#L342-L357)

取消写操作时，Pi 会等正在进行的文件操作结束，再检查信号并释放队列。否则对同一文件的下一次修改可能和上一次尚未结束的写入交错。

@pi packages/coding-agent/src/core/tools/edit.ts#L156-L170

## bash 为什么和你终端里的 zsh 可以不同

调用 `bash` 工具时，Pi 为这条命令单独启动子进程。macOS 上你打开终端时用 zsh，与 Pi 在新进程里选择哪个可执行文件是两次独立的决定。`getShellConfig` 先看用户指定的路径；在 Unix 系统按顺序尝试 `/bin/bash`、PATH 中的 bash，最后回退到 `sh -c`。Windows 分支会查 Git Bash 和 PATH 里的 bash.exe。

@pi packages/coding-agent/src/utils/shell.ts#getShellConfig collapse=true

`spawn` 接收命令、工作目录和环境；Unix 分支还设置独立的进程组。取消或超时会调用 `killProcessTree` 处理该进程及其子进程。输出超长时 `bash` 保留尾部，便于查看测试失败摘要，并给出完整输出的位置。若命令以非零状态退出，工具把可用输出和退出码一起报告为失败。

@pi packages/coding-agent/src/core/tools/bash.ts#L109-L141

@pi packages/coding-agent/src/core/tools/bash.ts#L383-L407

## grep 已经读了文件，为什么还需要 read？

`grep` 的任务是**按内容定位**。例如在仓库里找 `createReadToolDefinition`，它会返回命中的文件、行号和相应文字。接下来已经知道路径，`read` 才能连续读取函数附近几十行，包括没有命中关键词的条件分支。找文件名则用 `find`，查看单个目录的直接子项用 `ls`。

@pi packages/coding-agent/src/core/tools/grep.ts#L160-L170

`rg --json --line-number` 让 Pi 可以稳定解析匹配和行号；`--no-config` 避免用户个人的 ripgrep 配置改变工具含义。

### 同一个文件，两次工具各拿回什么

假设你想知道“读到文件末尾以外时，Pi 会怎样处理”。在本地把工具的工作目录设为 Pi v1.5.0 源码目录，先后调用它提供的 `createGrepTool` 和 `createReadTool`。两次都把 `path` 指向 `packages/coding-agent/src/core/tools/read.ts`，只用本地文件就能看到区别。

| 实际传入的其余参数 | 本地工具返回的内容 |
| --- | --- |
| `grep` 收到 `pattern: "const startLine ="`、`literal: true` | 一个命中项，位置是 `read.ts:159`。这一行把读者给的行号换成数组下标。 |
| `read` 收到 `offset: 155`、`limit: 12` | 第 155–166 行的连续源码，末尾提示还有 58 行，可以用 `offset=167` 继续。 |

第 159 行足以回答“行号在哪里换算”。越界时会发生什么，要接着读第 162–164 行。假设文件有 20 行，请求从第 21 行读，换算后的下标是 20，满足 `startLine >= allLines.length`，于是 `throw new Error(...)` 抛出异常。用 Python 理解，就是在切片之前显式写了一个 `raise`；单独取 `lines[20:]` 只会得到空列表。循环怎样把这条异常送回模型，见[第 4 章的工具系统](04-tool-system.md)。

@pi packages/coding-agent/src/core/tools/read.ts#L155-L164 hl=159,162-164

## 常见问题

::: interview read 返回的行数少于 limit，一定是到文件末尾了吗？
还可能触及每次返回的字节或行数上限。看结果尾部的续读提示，必要时按给出的 offset 读取下一段。
:::

::: interview edit 收到两项修改，第二项可以匹配第一项刚写出来的新文本吗？
同一批修改先对照同一份原文定位并检查重叠，然后才应用替换。依赖第一次修改结果的下一次匹配，需要放在后续调用里。
:::

::: interview 当前工作目录能限制 bash 只能访问这个目录吗？
cwd 指定从哪里启动命令、从哪里解析相对路径。进程还能访问哪些位置取决于操作系统权限和额外隔离。一个工作目录本身不提供文件系统沙箱。
:::
