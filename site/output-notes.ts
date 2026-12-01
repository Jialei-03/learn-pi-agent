// 每份示例依原顺序对齐实际行和中文注释。空白行由读取器保留。
type ExplainedLine = readonly [expected: string | RegExp, note: string];
const examples: Record<string, ExplainedLine[][]> = {
  "lab node labs/ch00/read-package.ts": [
    [
      ["{", "开头是被读到的 package.json 的左花括号，表示整个包配置是一个 JSON 对象。"],
      ["\"name\": \"@earendil-works/pi-coding-agent\",", "name 给出被读取的 npm 包全名，开头的 @earendil-works 是它所属的命名空间。"],
      ["\"version\": \"1.5.0\",", "这份安装包声明的版本是 1.5.0，与课程选用的 Pi 版本对应。"],
      ["[95 more lines in file. Use offset=4 to continue.]", "工具取到第 3 行就达到了本次 limit；括号里的提示由 read 加入，再读可从第 4 行开始。"],
    ],
  ],
  "fence json": [
    [
      ["{", "这里开始一条 SSE 事件里单独摘出的 delta 对象，一条事件只贡献回复的一部分。"],
      ["\"role\": \"assistant\",", "这个增量属于 assistant 消息，表示内容正由模型 API 返回。"],
      ["\"tool_calls\": [", "tool_calls 是数组，一次回复可以要求执行多个工具。"],
      ["{", "数组的这一项保存某一次工具调用在当前事件里到达的字段。"],
      ["\"id\": \"call_01a1a9c8143f76dd8a8bfee9\",", "这是 API 在响应流里返回的调用 ID；客户端收集它，稍后会用同一 ID 回传结果。"],
      ["\"type\": \"function\",", "function 表明模型请求按函数工具的协议调用。"],
      ["\"function\": {", "这个内层对象携带函数名字和参数文本。"],
      ["\"name\": \"read_file\",", "API 指定的工具名是 read_file，客户端应按此名查找对应实现。"],
      ["\"arguments\": \"\"", "参数字段当前是空字符串；要把后续增量接起来才能知道读哪个文件。"],
      ["},", "结束这一片中的函数字段，下面的 index 属于工具调用项。"],
      ["\"index\": 0", "下标从零开始。后续带相同 index 的增量也要拼到这次调用。"],
      ["}", "结束数组中的第一个调用增量。"],
      ["]", "本事件的工具调用增量数组到这里结束。"],
      ["}", "这是单个 delta 的结尾，后续 SSE 事件还会继续补充参数。"],
    ],
    [
      ["{", "这是同一次流式回复的另一条增量记录。"],
      ["\"role\": \"assistant\",", "消息角色仍是 assistant，新事件继续补充同一条回复。"],
      ["\"tool_calls\": [", "下面是这个事件携带的工具调用增量。"],
      ["{", "进入一个调用项，本次仅需补充已有调用的信息。"],
      ["\"function\": {", "进入 function 字段，本片只提供参数的一部分。"],
      ["\"arguments\": \"{\"", "第一段参数只有左花括号，表示一个 JSON 对象刚开始；单独解析这一个字符会失败。"],
      ["},", "结束本片的函数字段，下面用下标定位应更新的调用。"],
      ["\"index\": 0", "index 为 0，客户端将这段参数追加到第一个工具调用的参数缓冲区。"],
      ["}", "这一项增量到此结束。"],
      ["]", "结束当前增量包含的调用数组。"],
      ["}", "结束当前事件中的 delta 对象。"],
    ],
    [
      ["{", "这是同一次流式回复的另一条增量记录。"],
      ["\"role\": \"assistant\",", "消息角色仍是 assistant，新事件继续补充同一条回复。"],
      ["\"tool_calls\": [", "下面是这个事件携带的工具调用增量。"],
      ["{", "进入一个调用项，本次仅需补充已有调用的信息。"],
      ["\"function\": {", "进入 function 字段，本片只提供参数的一部分。"],
      ["\"arguments\": \"\\\"path\\\":\\\"README.md\\\"\"", "这一段补上键 path 和值 README.md；反斜线是外层 JSON 对引号的转义，解码后得到普通引号。"],
      ["},", "结束本片的函数字段，下面用下标定位应更新的调用。"],
      ["\"index\": 0", "index 为 0，客户端将这段参数追加到第一个工具调用的参数缓冲区。"],
      ["}", "这一项增量到此结束。"],
      ["]", "结束当前增量包含的调用数组。"],
      ["}", "结束当前事件中的 delta 对象。"],
    ],
    [
      ["{", "这是同一次流式回复的另一条增量记录。"],
      ["\"role\": \"assistant\",", "消息角色仍是 assistant，新事件继续补充同一条回复。"],
      ["\"tool_calls\": [", "下面是这个事件携带的工具调用增量。"],
      ["{", "进入一个调用项，本次仅需补充已有调用的信息。"],
      ["\"function\": {", "进入 function 字段，本片只提供参数的一部分。"],
      ["\"arguments\": \"}\"", "最后一段参数只有右花括号；接到前两段后，参数文本才成为完整的 JSON 对象。"],
      ["},", "结束本片的函数字段，下面用下标定位应更新的调用。"],
      ["\"index\": 0", "index 为 0，客户端将这段参数追加到第一个工具调用的参数缓冲区。"],
      ["}", "这一项增量到此结束。"],
      ["]", "结束当前增量包含的调用数组。"],
      ["}", "结束当前事件中的 delta 对象。"],
    ],
    [
      ["{", "这是客户端将同一 index 的增量合并后得到的完整调用对象。"],
      ["\"id\": \"call_01a1a9c8143f76dd8a8bfee9\",", "沿用第一片中从 API 收到的编号，之后的工具消息还会引用它。"],
      ["\"type\": \"function\",", "类型为 function，客户端据此按函数工具的格式读取剩余字段。"],
      ["\"function\": {", "下面是已经组装好的函数名及参数。"],
      ["\"name\": \"read_file\",", "函数名 read_file 决定调用哪一个本地工具。"],
      ["\"arguments\": \"{\\\"path\\\":\\\"README.md\\\"}\"", "参数现在是完整的 JSON 字符串。再解析一次便得到 path 指向 README.md 的对象。"],
      ["}", "结束已经组装完的函数描述。"],
      ["}", "整个调用对象已经收齐，接下来才由客户端执行工具。"],
    ],
    [
      ["{", "这里开始的是本地工具执行后准备送回 API 的消息。"],
      ["\"role\": \"tool\",", "tool 角色说明消息正文来自工具执行结果。"],
      ["\"tool_call_id\": \"call_01a1a9c8143f76dd8a8bfee9\",", "这个 ID 和上面请求 read_file 的 ID 一致，服务端可将结果配回原调用。"],
      ["\"content\": \"# Demo\\nThis project counts apples.\\n\"", "content 包含读到的文件文字；JSON 中的反斜线 n 代表换行，正文第一行是 Markdown 标题。"],
      ["}", "到这里工具消息完整，客户端可把它加入历史并发送下一轮请求。"],
    ],
  ],
  "lab node labs/ch05/pi-truncate.ts": [
    [
      ["read big.log（5000 行，每行很短）", "先对 5000 行短文本调用 Pi 的 read，用它观察行数上限。"],
      ["2002 行，18954 字节；第一行 \"line 1\"，最后一行 \"[Showing lin…ntinue.]\"", "read 保留文件前 2000 行。统计中的 2002 行还包含空行和续读提示，字节数也包含提示。"],
      ["提示：[Showing lines 1-2000 of 5000. Use offset=2001 to continue.]", "第 1 至第 2000 行已显示，下一次把 offset 设为 2001 即可顺着往下读。"],
      ["read big.log，offset=1990", "再次读取同一文件，但起始行由 1 改成了 1990。"],
      ["2002 行，20064 字节；第一行 \"line 1990\"，最后一行 \"[Showing lin…ntinue.]\"", "输出从 line 1990 开始，仍只取 2000 行文件正文；整块输出为 20064 字节。"],
      ["提示：[Showing lines 1990-3989 of 5000. Use offset=3990 to continue.]", "1990 到 3989 首尾都包含在内，接下来的起点是 3990。"],
      ["read wide.txt（100 行，每行 1000 个字符）", "换成每行包含 1000 个 x 的宽文件，观察先碰到哪一种限制。"],
      ["53 行，51266 字节；第一行 \"1:xxxxxxxxxx…xxxxxxxx\"，最后一行 \"[Showing lin…ntinue.]\"", "这里仅保留了 51 行正文，加提示共 53 行。返回值的字节数还计算了工具附加的提示。"],
      ["提示：[Showing lines 1-51 of 100 (50.0KB limit). Use offset=52 to continue.]", "超过 50 KiB 的内容留待续读；第 51 行是这次最后一个完整行。"],
      ["read zh.txt（100 行，每行 1000 个汉字）", "换成每行 1000 个汉字，输入的行数和每行字符数与上例相同。"],
      ["19 行，51130 字节；第一行 \"1:汉汉汉汉汉汉汉汉汉汉…汉汉汉汉汉汉汉汉\"，最后一行 \"[Showing lin…ntinue.]\"", "汉字的 UTF-8 编码占更多字节，这次只容纳 17 行正文；19 行包含空行和提示。"],
      ["提示：[Showing lines 1-17 of 100 (50.0KB limit). Use offset=18 to continue.]", "下一次从第 18 行继续，可以看到这里先用完的是字节额度。"],
      ["bash: seq 1 20000", "bash 运行 seq，依次输出从 1 到 20000 的整数，借此辨认保留输出的哪一端。"],
      [/^2002 行，\d+ 字节；第一行 "18001"，最后一行 "\[Showing lin…[0-9a-f]{3}\.log\]"$/, "首个返回数字是 18001，说明 bash 保留尾部 2000 行；输出末行是指向临时日志的提示。"],
      ["提示：[Showing lines 18001-20000 of 20000. Full output: <临时文件>]", "被截去的是前面的输出。完整的 20000 行保存在日志里，实验将实际路径显示成占位文字。"],
    ],
  ],
  "lab node labs/ch05/pi-edit.ts": [
    [
      ["## 精确匹配", "先观察旧文本在原文件中精确命中一次时的普通替换。"],
      ["原文件 \"let a = 1;\\nlet b = 2;\\n\"", "编辑前两行分别给 a 和 b 赋值；显示中的反斜线 n 标记文件换行。"],
      ["Pi     ✓ \"let a = 1;\\nlet b = 3;\\n\"", "成功后只有 b 的值从 2 改成 3，磁盘上重新读出的第一行未变。"],
      ["## 两处修改，对照原文件匹配", "这一例在同一个请求中对同一文件的两处分别替换。"],
      ["原文件 \"a = 1\\nb = 2\\nc = 3\\n\"", "原文依次是 a、b、c 三行，两处查找都以这份原文为依据。"],
      ["Pi     ✓ \"a = 10\\nb = 2\\nc = 30\\n\"", "最终 a 和 c 同时改动，b 保持原值；结果来自工具完成后重新读取文件。"],
      ["## 模型写了直引号，文件里是弯引号", "这里传入的搜索文字用直引号，目标文件对应文字用了弯引号。"],
      ["原文件 \"title = “Mox”\\nnote = ‘保留’\\n\"", "原文件里两行都使用弯引号，可以同时观察被改行和未改行。"],
      ["Pi     ✓ \"title = \\\"Mox Notes\\\"\\nnote = ‘保留’\\n\"", "匹配成功并按新文字重写标题；第二行的弯单引号仍保持原样。"],
      ["## 行尾多了空格", "这一例让模型给的旧文本和文件在行尾空格上有差别。"],
      ["原文件 \"function f() {   \\n  return 1;\\n}\\n\"", "函数左花括号到换行符之间有三个空格，肉眼浏览时容易忽略。"],
      ["Pi     ✓ \"function f() {\\n  return 2;\\n}\\n\"", "工具找到了目标，把返回值改为 2，替换覆盖的首行也改用新文本的空白格式。"],
      ["## oldText 出现两次", "下面测试同一段旧文本在一个文件内命中两次。"],
      ["原文件 \"x();\\nx();\\n\"", "两个独立的 x(); 完全相同，只凭这段旧文本无法知道想改哪一个。"],
      ["Pi     ✗ Found 2 occurrences of the text in notes.txt. The text must be unique. Please provide more context to make it unique.", "错误报告明确给出两个命中位置的数量，并要求扩大上下文以唯一定位。"],
      ["## 两段修改重叠", "本例的两个替换目标发生交叠。"],
      ["原文件 \"abcdef\\n\"", "在 abcdef 中，请求指向 abc 和 cde，两段都包含位置上的同一个 c。"],
      ["Pi     ✗ edits[0] and edits[1] overlap in notes.txt. Merge them into one edit or target disjoint regions.", "错误中的 0、1 是请求数组的两个下标。需要合并这两处修改，或选互不重叠的范围。"],
      ["## 找不到 oldText", "这一例给出的旧文本在目标文件中不存在。"],
      ["原文件 \"hello\\n\"", "原文件只有 hello 与换行，待找的 world 没有出现。"],
      ["Pi     ✗ Could not find the exact text in notes.txt. The old text must match exactly including all whitespace and newlines.", "工具报告找不到目标，可先核对实际文件里的字符、空白和换行。"],
      ["## Windows 换行 + BOM", "测试带字节顺序标记及 Windows 换行的文件。"],
      ["原文件 \"<BOM>line1\\r\\nline2\\r\\n\"", "<BOM> 是显示脚本为文件头标记加的可见标签；反斜线 r 加反斜线 n 表示 CRLF。"],
      ["Pi     ✓ \"<BOM>LINE1\\r\\nLINE2\\r\\n\"", "两行内容成功转为大写，重新读出的文件仍有原来的 BOM 与 CRLF。"],
      ["## oldText 和 newText 一样", "最后一例的替换前后文字完全相同。"],
      ["原文件 \"same\\n\"", "文件已有 same，这次请求又把 same 替换成 same。"],
      ["Pi     ✗ No changes made to notes.txt. The replacement produced identical content. This might indicate an issue with special characters or the text not existing as expected.", "Pi 将这种没有产生变化的编辑报告为错误，消息中指出文件内容完全相同。"],
    ],
  ],
  "lab node labs/ch06/context-files.ts": [
    [
      ["当前目录：repo/packages/web/src", "调用上下文加载器时站在仓库的三级子目录，因此可以观察它如何查找上级的项目说明。"],
      ["Pi（loadProjectContextFiles）：", "下面是实际调用 Pi 的 loadProjectContextFiles 后，按返回顺序列出的文件和内容。"],
      ["1. home/.agent/AGENTS.md          回答用中文。", "编号 1 是实验提供的用户级配置，其中的偏好是用中文回答。"],
      ["2. repo/AGENTS.md                 用 pnpm，不要用 npm。提交前运行 pnpm test。", "编号 2 来自仓库根目录，规定包管理器与提交前的测试命令。"],
      ["3. repo/packages/web/CLAUDE.md    这个包是 React 前端，组件放在 src/components。", "编号 3 来自更靠近当前目录的 web 包，补充 React 组件的位置约定。"],
    ],
  ],
  "lab node labs/ch06/prompt.ts": [
    [
      ["You are a coding assistant running inside pi, a coding agent harness. Help users inspect files, run commands, and modify code.", "这句英文告诉模型它在 Pi 中扮演编码助手，可以协助检查文件、运行命令和修改代码。"],
      ["<tools>", "开始列举这次写入系统提示的工具及其用途。"],
      ["- read: Read file contents", "read 用来取得文件正文，这是模型获取项目内容的入口之一。"],
      ["- bash: Execute bash commands (ls, grep, find, etc.)", "bash 用来执行 shell 命令，括号给出列目录和检索一类用途。"],
      ["- edit: Make precise file edits with exact text replacement, including multiple disjoint edits in one call", "edit 适合按原文精确替换；同一文件中互不重叠的目标可以合在一次请求。"],
      ["- write: Create or overwrite files", "write 用于新建文件或覆盖已有文件的完整内容。"],
      ["Additional tools may be available.", "提示保留了扩展空间，此处列的几项之外还可能有其他工具。"],
      ["</tools>", "到这里结束工具说明，接下来是使用约定。"],
      ["<rules>", "开始逐条给出模型调用工具、表述结果时应遵循的规则。"],
      ["- Use bash for file operations like ls, rg, find", "列目录、运行 rg 搜索或查找文件等任务，可通过 bash 调用对应命令。"],
      ["- Use read to examine files instead of cat or sed.", "需要查看文件正文时，提示指引模型使用专用 read 工具。"],
      ["- You can inspect PI_* environment variables for current model and session details.", "PI_ 开头的环境变量可以提供当前模型、会话等运行信息。"],
      ["- Use edit for targeted changes. Batch changes to one file in a single call.", "局部修改优先使用 edit，同一文件的改动尽量放入一个调用。"],
      ["- Each edits[].oldText must exactly and uniquely match the original file. Keep matches short and non-overlapping; merge nearby changes without including large unchanged regions.", "oldText 要能在原文件里唯一定位；相邻的修改应整合，避免多个替换区间互相交叠。"],
      ["- Use write only for new files or complete rewrites.", "write 保留给新文件或整份重写，减小局部编辑意外覆盖其他内容的机会。"],
      ["- Be concise in your responses", "对最终回复提出简洁要求。"],
      ["- Show file paths clearly when working with files", "涉及项目文件时须写清路径，方便用户定位和核对。"],
      ["</rules>", "结束这段通用行为规则。"],
      ["<docs>", "接下来给出 Pi 自己的文档入口。"],
      ["Pi documentation (read only when the user asks about the harness itself, its SDK, extensions, themes, skills, or TUI):", "只有问题涉及 Pi 自身、SDK、扩展或界面等内容时，提示才引导模型查这些资料。"],
      ["- Main documentation: <pi 安装目录>/README.md", "主入口是安装包里的 README.md；显示脚本统一替换了本机具体安装路径。"],
      ["- Additional docs: <pi 安装目录>/docs", "更细的参考文档放在安装包的 docs 目录。"],
      ["- Examples: <pi 安装目录>/examples (extensions, custom tools, SDK)", "扩展、自定义工具和 SDK 用法的示例位于安装包的 examples 目录。"],
      ["- When reading pi docs or examples, resolve docs/... under Additional docs and examples/... under Examples, not the current working directory", "遇到文档中的 docs/、examples/ 相对路径，应从上面列出的包目录开始找。"],
      ["- When asked about: extensions (docs/extensions.md, examples/extensions/), themes (docs/themes.md), skills (docs/skills.md), prompt templates (docs/prompt-templates.md), TUI components (docs/tui.md), keybindings (docs/keybindings.md), SDK integrations (docs/sdk.md), custom providers (docs/custom-provider.md), adding models (docs/models.md), packages (docs/packages.md), environment variables (docs/environment-variables.md), MCP servers (docs/mcp.md), codemode scripts and non-LLM models such as classifiers and image models (docs/codemode.md)", "这里按话题给出具体文档，例如扩展查 extensions.md、MCP 查 mcp.md，用于缩小搜索范围。"],
      ["- Before implementing harness changes, read the relevant docs and examples in full, following related cross-references.", "改动 Pi 本身前要读相关文档和示例，并沿引用核对相关约定。"],
      ["</docs>", "Pi 自身文档的导航说明到此结束。"],
      ["<project_context>", "下面开始放入当前工作项目特有的材料。"],
      ["Project-specific instructions and guidelines:", "这句提示让模型按项目规则来理解随后的文字。"],
      ["<project_instructions path=\"/work/mox-notes/AGENTS.md\">", "path 属性标出了紧随其后这段说明的来源文件。"],
      ["用 pnpm，不要用 npm。提交前运行 pnpm test。", "实验提供的 AGENTS.md 要求使用 pnpm，并在提交前运行测试。"],
      ["</project_instructions>", "闭合这一个文件提供的项目规则块。"],
      ["</project_context>", "结束全部项目上下文；下面单独给出工作目录。"],
      ["<cwd>", "开始标注本次会话的工作目录。"],
      ["/work/mox-notes", "这个绝对路径是实验传给提示构建器的项目目录。"],
      ["</cwd>", "工作目录字段在此结束。"],
      ["长度：43 行 / 2302 字符", "这是脚本在提示生成后另行统计的行数与字符串长度；包含空行和标签，不是 API 统计的 token 数。"],
    ],
  ],
  "lab node labs/ch08/pi-replay.ts": [
    [
      ["录制于 2026-11-05，模型 minimax-cn/MiniMax-M3.1-Flash，保留额度 60 tokens。这段对话有三轮：先看项目结构；再修搜索的大小写 bug，测试还剩一个失败；最后用户选了方案，并要求以后改完都跑 lint。", "这是压缩记录的条件。60 tokens 是为近期历史设置的保留额度；记录另注明模型和原对话的三轮任务。"],
      ["Pi 的切点落在第二轮的末尾附近（isSplitTurn = true）：第一轮 4 条消息交给第一次摘要，第二轮被切开的前 7 条交给第二次摘要，两份合并成下面这份。", "切点位于一轮内部。Pi 分别处理较早的完整消息和这一轮切点前的消息，再合并两份摘要。"],
      ["## Goal", "第一份摘要的目标栏开始，说明较早那段对话想完成什么。"],
      ["- 先查看项目结构，了解顶层目录布局。", "这段早期任务是弄清顶层布局，还没有要求修改源码。"],
      ["## Constraints & Preferences", "下面保留早期对话已经提出的约束和偏好。"],
      ["- (none)", "此处的 none 表示这份早期摘要没有列出约束；稍后的修复请求另有自己的约束。"],
      ["## Progress", "进度区将旧工作拆成已完成、正在做和被阻塞三类。"],
      ["### Done", "以下是当时已经完成且有观察依据的事情。"],
      ["- [x] 执行 `ls` 查看项目根目录，确认包含 `README.md`、`src/`、`test/`。", "勾选项记录了执行 ls 以及实际看到的三个顶层入口。"],
      ["### In Progress", "以下转到当时还在推进的事项。"],
      ["- [ ] 继续检查 `README.md`、`src/` 和 `test/` 的具体内容。", "空方框代表目录虽已列出，其中的具体内容仍待查看。"],
      ["### Blocked", "下面列出曾妨碍当时任务继续的障碍。"],
      ["- (none)", "这一处 none 表示早期目录检查没有登记阻塞项。"],
      ["## Key Decisions", "接下来保存当时采用了哪种做法及其理由。"],
      ["- **先从项目根目录开始检查**：通过 `ls` 快速确认整体目录结构。", "先检查项目根目录的决定被保留，便于后续模型理解为何先执行 ls。"],
      ["## Next Steps", "以下三步是早期摘要里拟定的后续工作。"],
      ["1. 阅读 `README.md`，了解项目用途及运行方式。", "第一步从 README 查找项目用途与启动说明。"],
      ["2. 列出并检查 `src/` 与 `test/` 的目录结构。", "第二步进入源码与测试目录查看布局。"],
      ["3. 根据需要进一步阅读关键源码和测试文件。", "第三步才根据前两步的发现挑选具体文件。"],
      ["## Critical Context", "这里开始列出继续任务所需的关键事实。"],
      ["- 项目根目录当前包含：`README.md`、`src`、`test`。", "压缩后仍保留 README、src、test 三个入口，后续无需重新猜测目录结构。"],
      ["---", "横线把较早完整轮次的摘要与被切开的那一轮补充信息隔开。"],
      ["**Turn Context (split turn):**", "下面单独补齐被切开的轮次，确保该轮的用户要求和已有操作仍能接上。"],
      ["## Original Request", "以下恢复第二轮的原始任务，供模型继续工作。"],
      ["- 修复 Mox 搜索大小写敏感的问题：搜索 `\"Todo\"` 时应能找到 `\"todo\"` 笔记。", "这条具体的验收例要求大小写有差异时仍能搜到对应笔记。"],
      ["- 不引入任何新依赖。", "修复必须满足用户指定的依赖限制。"],
      ["## Progress So Far", "接下来列出切点之前这一轮实际推进到的位置。"],
      ["- 已读取 `src/search.ts`，原搜索逻辑为 `n.includes(q)`。", "已读取的源码位置和原表达式一起保留，便于理解问题起因。"],
      ["- 已将匹配逻辑改为 `n.toLowerCase().includes(q.toLowerCase())`，实现基础大小写不敏感搜索。", "这里保存已经实施的初步修复，后续工作可以接着它查剩余问题。"],
      ["- 已运行 `npm test`：共 7 项测试，6 项通过，1 项失败。", "已有测试结果是七项中一项失败，压缩后的模型不应把任务当作已经完成。"],
      ["## Context Needed to Continue", "这里开始集中说明下一轮接手仍缺哪些判断和工作。"],
      ["- 失败测试位于 `test/search-unicode.test.ts`。", "给出了直接定位剩余失败的测试文件。"],
      ["- 失败原因：土耳其语大写 `İ` 被 `toLowerCase()` 转换为 `i̇`，测试期望结果为 `\"istanbul\"`，实际为 `\"i̇stanbul\"`。", "记录比较了期望字符串与实际含组合点的字符串，指出具体 Unicode 差异。"],
      ["- 后续需要在不引入新依赖的前提下修正 Unicode 大小写处理，并确保全部测试通过。", "剩余任务是在依赖限制下修正这个边界情况，并重新确认测试结果。"],
      ["<modified-files>", "下面是压缩时记录的已修改文件列表。"],
      ["src/search.ts", "src/search.ts 是这段历史中记录的修改目标。"],
      ["</modified-files>", "结束修改文件列表，前面的文件名供后续定位工作区。"],
    ],
  ],
  "lab node labs/ch12/wire.ts": [
    [
      ["━━ 1. 握手 ━━", "第一组通信是 MCP 初始化，让双方协商版本并交换能力。"],
      ["客户端 → 服务器  请求 #1 initialize", "客户端发起编号 1 的 initialize 请求，后面的同号回执属于这次握手。"],
      ["{\"protocolVersion\":\"2025-11-25\",\"capabilities\":{},\"clientInfo\":{\"name\":\"lab\",\"version\":\"1.0.0\"}}", "客户端报出支持的协议版本和自身名称、版本；这里没有声明额外能力。"],
      ["服务器 → 客户端  响应 #1", "服务器对编号 1 作出响应。"],
      ["{\"protocolVersion\":\"2025-11-25\",\"capabilities\":{\"tools\":{\"listChanged\":true}},\"serverInfo\":{\"name\":\"issues\",\"version\":\"0.1.0\"},\"in…", "服务器选定协议版本，声明工具列表可能变化，并报出自身标识。尾部省略号来自实验的显示长度限制。"],
      ["客户端 → 服务器  通知 notifications/initialized", "客户端发出初始化已完成的通知；通知无需像请求一样等待一个编号回执。"],
      ["{}", "该通知没有额外参数，显示脚本用空对象呈现。"],
      ["━━ 2. 列出工具 ━━", "第二组通信查看这个服务当前提供哪些工具。"],
      ["客户端 → 服务器  请求 #2 tools/list", "编号 2 调用 tools/list，请服务器枚举工具及其输入说明。"],
      ["{}", "这里是列工具请求的空参数，首次枚举没有附加分页游标。"],
      ["服务器 → 客户端  响应 #2", "服务端用编号 2 回应这次枚举。"],
      ["{\"tools\":[{\"name\":\"search_issues\",\"title\":\"搜索 issue\",\"description\":\"按关键词搜索 issue。返回编号、标题和状态。\",\"inputSchema\":{\"type\":\"object\",\"prop…", "数组里每个工具含名字、描述和参数 schema；此处展示的是首项开头。"],
      ["→ 共 8 个工具：search_issues、create-issue、slow_count、dump_log、fail、crash、spawn_worker、enable_admin_tools", "脚本在客户端收到完整数组后数出了八项，并把它们的名字全部列出。"],
      ["━━ 3. 调用工具 ━━", "第三组通信从发现工具进入实际调用。"],
      ["客户端 → 服务器  请求 #3 tools/call", "客户端为此次 tools/call 分配编号 3，稍后按编号取回结果。"],
      ["{\"name\":\"search_issues\",\"arguments\":{\"query\":\"压缩\"}}", "请求选择 search_issues，并将「压缩」作为 query 参数。"],
      ["服务器 → 客户端  响应 #3", "这是与搜索请求配对的编号 3 回执。"],
      ["{\"content\":[{\"type\":\"text\",\"text\":\"#42 [open] 压缩后丢失文件列表\"}],\"structuredContent\":{\"issues\":[{\"id\":42,\"title\":\"压缩后丢失文件列表\",\"state\":\"op…", "content 提供可读文字，structuredContent 包含 issue 字段；显示脚本只打印前一部分。"],
      ["→ 模型会看到：#42 [open] 压缩后丢失文件列表", "客户端从工具内容块取出的文字给出编号 42、open 状态和标题。"],
      ["⋯ 进度回调：数到 1", "这是下一次 slow_count 的本地进度回调第一次被触发；线路消息会在下一组集中打印。"],
      ["⋯ 进度回调：数到 2", "本地回调又接到第二次进度，稍后的通知记录可按令牌与同一请求对上。"],
      ["━━ 4. 带进度的调用 ━━", "第四组把刚才观察到的进度回调对应到具体的线路消息。"],
      ["客户端 → 服务器  请求 #4 tools/call", "这是编号 4 的工具调用请求。"],
      ["{\"name\":\"slow_count\",\"arguments\":{\"to\":2,\"delayMs\":50},\"_meta\":{\"progressToken\":4}}", "slow_count 数到 2，每步延迟 50 毫秒；_meta 里的令牌用来关联后续异步进度。"],
      ["服务器 → 客户端  通知 notifications/progress", "服务端主动推送一次 progress 通知，此时还没发最终回执。"],
      ["{\"progressToken\":4,\"progress\":1,\"total\":2,\"message\":\"数到 1\"}", "令牌 4 指向当前请求，进度从总数 2 里完成了第 1 步。"],
      ["服务器 → 客户端  通知 notifications/progress", "服务器再次发来进度通知。"],
      ["{\"progressToken\":4,\"progress\":2,\"total\":2,\"message\":\"数到 2\"}", "相同令牌下的进度已经到 2/2，说明两步都执行到。"],
      ["服务器 → 客户端  响应 #4", "随后到来的这条才是对编号 4 的最终回执。"],
      ["{\"content\":[{\"type\":\"text\",\"text\":\"数完了：2\"}]}", "最终工具结果是文本块「数完了：2」，与前面的两次进度通知分开交付。"],
    ],
  ],
  "fence jsonl": [
    [
      ["{\"type\":\"get_state\",\"id\":\"state-1\"}", "这是 Python 客户端写给 Pi 的一行 JSON。get_state 查询状态，state-1 是客户端自行选的请求编号。"],
      ["{\"id\":\"state-1\",\"type\":\"response\",\"command\":\"get_state\",\"success\":true,\"data\":{\"isStreaming\":false,\"messageCount\":0}}", "Pi 在回执中带回同一编号。查询成功，此刻没有流式运行，当前会话的消息数是零。"],
    ],
    [
      ["{\"id\":\"r1\",\"type\":\"response\",\"command\":\"get_message\",\"success\":false,\"error\":\"Unknown command: get_message\"}", "回执带回 r1，success 为 false，错误明确指向未识别的单数命令名 get_message。"],
      ["{\"id\":\"r2\",\"type\":\"response\",\"command\":\"get_messages\",\"success\":true,\"data\":{\"messages\":[]}}", "回执带回 r2，复数 get_messages 执行成功；messages 为空，因为新会话还没有聊天消息。"],
    ],
  ],
  "fence python": [
    [
      ["import json", "导入 Python 标准库 json，用 dumps 写出请求、用 loads 解析 Pi 返回的一行。"],
      ["import subprocess", "导入 subprocess，用于在本机启动并控制 Pi 子进程。"],
      ["command = [\"pi\", \"--mode\", \"rpc\", \"--offline\", \"--no-session\", \"--no-extensions\"]", "把命令按参数拆成列表；选择 RPC，禁用启动时网络操作、会话持久化和扩展。"],
      ["with subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE,", "在 with 块中启动 Pi，打开通向它的 stdin 以及读回消息的 stdout 两条管道。"],
      ["text=True, encoding=\"utf-8\") as pi:", "启用 UTF-8 文本模式，因此后面可以直接写字符串；变量 pi 表示子进程对象。"],
      ["for request_id, name in [(\"r1\", \"get_message\"), (\"r2\", \"get_messages\")]:", "依次准备两个请求。r1 故意拼错命令名，r2 随后向同一进程查询正确的 get_messages。"],
      ["pi.stdin.write(json.dumps({\"type\": name, \"id\": request_id}) + \"\\n\")", "把命令及自行分配的 ID 编成 JSON，结尾的换行告诉 Pi 这一条请求已经完整。"],
      ["pi.stdin.flush()", "flush 立即把 Python 写缓冲交给管道，避免自己等响应、对方却还没收到命令。"],
      ["for line in pi.stdout:", "逐行读取 Pi 的标准输出，这其中既可能有回执，也可能有其他事件。"],
      ["packet = json.loads(line)", "把一整行从 JSON 文字解析成 Python 字典后，才能读取 type 和 id。"],
      ["if packet.get(\"type\") == \"response\" and packet.get(\"id\") == request_id:", "只有是 response 并且编号等于这次请求时才处理，防止把其他事件当成答案。"],
      ["print(packet)", "打印与本次请求匹配的完整回执，标准输出是给读者看的结果。"],
      ["break", "结束当前请求的内层读循环，外层循环仍然可以继续发第二个请求。"],
      ["pi.stdin.close()", "所有命令已发出，关闭输入管道，让 Pi 收到文件结束并开始退出。"],
      ["pi.stdout.read()  # 等 Pi 写完退出时的事件并关闭管道", "继续读到 Pi 关闭输出管道，使它能完整写出退出时的事件。"],
    ],
    [
      ["import json", "导入 json。这里既要解析整份归档，也要再次解析工具参数字段内嵌的 JSON 字符串。"],
      ["from pathlib import Path", "Path 用于从课程仓库根目录定位录制文件。"],
      ["run = json.loads(Path(\"labs/ch01/recorded/first-run.json\").read_text(encoding=\"utf-8\"))", "按 UTF-8 读取第 1 章的真实调用记录，再从 JSON 还原为 Python 对象。"],
      ["calls = {}", "新建字典，把调用编号映射到那次请求的函数名和参数。"],
      ["for msg in run[\"messages\"]:", "按历史顺序依次取出一条消息，先遇到工具请求，再遇到对应结果。"],
      ["for call in msg.get(\"tool_calls\", []):", "从当前消息取工具调用列表；没有 tool_calls 字段时默认空列表，因此这一层循环会自动跳过。"],
      ["calls[call[\"id\"]] = call[\"function\"]", "以 API 返回的调用 ID 为键，记下本次函数描述，供后面拿结果来反查。"],
      ["if msg[\"role\"] == \"tool\":", "只有 role 等于 tool 的消息才是在回传执行结果。"],
      ["request = calls[msg[\"tool_call_id\"]]", "用工具消息携带的 tool_call_id 找回前面收到的那次函数请求。"],
      ["if request[\"name\"] == \"read\":", "同一份历史还可能调用别的工具，此处只展示名为 read 的读取操作。"],
      ["path = json.loads(request[\"arguments\"])[\"path\"]", "函数参数仍是字符串，再执行一次 json.loads 才能取出 path 字段。"],
      ["print(path, \"→\", msg[\"content\"].splitlines()[0])", "把读到的路径与返回内容的第一行并排打印，从而核对每次读取实际上打开了什么。"],
    ],
  ],
  "lab node labs/ch20/live.ts models": [
    [
      ["录制于 2026-11-05：8 个任务 × 2 个变体 × 3 轮 = 48 次运行，并发 3，用时 14 分钟", "这次录制为八道任务各运行两种配置、分别重复三次；并发三项，总耗时是整批的墙钟时间。"],
      ["$ node labs/ch20/live-eval.ts models 3", "这是当时发起录制的命令，末尾 3 指每组重复次数；当前页面的展示命令只读归档。"],
      ["变体：A Flash = MiniMax-M3.1-Flash；B M3 = MiniMax-M3", "把后面表格中的简称 A、B 对应到各自使用的 MiniMax 模型。"],
      ["有效观测 48 次；其中有 2 次是运行出错（限流等）之后重跑的", "48 是最终有效的观测数，包含运行出错后重跑成功的两项。"],
    ],
    [
      ["成对比较（24 对）：只有 A Flash 通过 0 对，只有 B M3 通过 0 对，其余两者结果相同。", "同一道题、同一重复编号的 A 和 B 配成一对。24 对中没有任何一对仅由一方通过。"],
    ],
    [
      ["成本对比（B M3 是 A Flash 的）：估算输入 token 1.4 倍，耗时 0.8 倍，工具调用 0.9 倍", "三个比值都以 Flash 为分母：M3 的累计估算输入较高，平均耗时和工具调用数较低。"],
      ["改动了文件的运行中，最后一次修改之后又运行了命令验证的比例：A Flash 20/21；B M3 18/21", "只统计实际改过文件的运行；20/21、18/21 分别表示最后一次修改之后还有命令验证的次数与分母。"],
    ],
  ],
  "fence text": [
    [
      ["# Pi", "井号是 README 的 Markdown 标题语法，Pi 读取到了这个标题本身。"],
      ["Pi is a minimal, extensible agent harness that you can make your own.", "README 正文把 Pi 描述为可扩展的 Agent 框架；这是文件里的原句。"],
      ["[192 more lines in file. Use offset=16 to continue.]", "方括号内是 read 工具附加的续读信息。尚有 192 行，从第 16 行继续就能接上。"],
    ],
    [
      ["README.md → # Mox Notes", "第一条记录对应 README.md；工具返回的第一行是项目文档标题 Mox Notes。"],
      ["src/cli.ts → const [command, ...rest] = process.argv.slice(2);", "第二条记录对应 src/cli.ts；返回的第一行拆出命令行动词和余下参数，说明读到了程序入口。"],
    ],
  ],
};

const commands: Record<string, string> = {
  'node labs/ch00/read-package.ts': '调用已安装的 Pi read 工具，读取 coding-agent 的 package.json 前三行。下方展示包名、版本和从哪一行续读。',
  'node labs/ch01/show-real.ts': '读取已保存的 first-run.json。表格每行是一次真实模型请求，依次列出发送的消息数、结束原因、回复片段和随后的工具调用。',
  'node labs/ch02/inspect-recorded.ts': '读取已归档的 MiniMax SSE 原文，按增量字段统计每类数据块的个数，再列出实际调用的工具及其参数、流的结束原因和用量字段情况。',
  'node labs/ch02/show-minimax-record.mjs --markdown': '读取一份脱敏的 MiniMax 实际响应，对照四个 SSE 增量、拼好的调用对象、回传的文件正文及第二轮回答。可用同一调用 ID 核对往返。',
  'node labs/ch05/pi-truncate.ts': '用 Pi 的 read 读取三种临时文件，再用 bash 输出两万个数字。每组给出返回行数、UTF-8 字节数、首尾行和截断提示。',
  'node labs/ch05/pi-edit.ts': '逐个建立临时文件并调用 Pi 的 edit。每组先显示原文，成功时重新读出磁盘内容，失败时显示工具抛出的具体错误。',
  'node labs/ch06/context-files.ts': '在临时项目中调用 Pi 的 loadProjectContextFiles。编号表示说明文件被收集的顺序，后面是文件路径和它提供的项目规则。',
  'node labs/ch06/prompt.ts': '把工作目录、项目规则和四个内置工具的说明传给 Pi 的系统提示构建器，打印实际得到的提示文本与长度。',
  'node labs/ch06/live.ts cache': '从已录制的 MiniMax 用量记录读取提示缓存数据。表格按请求显示未命中与命中的输入 token，命中比例等于命中量除以本次输入总量。',
  'node labs/ch08/pi-replay.ts': '读取已经保存的 Pi 压缩记录。先给出模型、保留额度和消息切分点，随后展示较早消息的摘要及被切开一轮的上下文。',
  'node labs/ch12/wire.ts': '让 MCP 客户端经本地子进程连接课程的 issue 服务，打印转发的请求、通知和回执。方向表示收发方，编号用于配对请求和响应。',
  'node labs/ch20/live.ts models': '读取两种 MiniMax 模型的有效观测。按任务与模型看通过次数，再按变体汇总模型请求、工具调用、输入 token 和耗时；成对比较使用同一任务和重复编号。',
};

function describeLines(key: string, code: string): string[] {
  const alternatives = examples[key] ?? [];
  const lines = code.split('\n');
  const visible = lines.map(line => line.trim()).filter(Boolean);
  let matchedPrefix = 0;
  for (const candidate of alternatives) {
    let index = 0;
    while (index < candidate.length && index < visible.length) {
      const [expected] = candidate[index];
      const matches = typeof expected === 'string' ? visible[index] === expected : expected.test(visible[index]);
      if (!matches) break;
      index++;
    }
    if (index === candidate.length && index === visible.length) {
      let position = 0;
      return lines.map(line => line.trim() ? candidate[position++][1] : '');
    }
    matchedPrefix = Math.max(matchedPrefix, index);
  }
  const context = visible[matchedPrefix] ?? '（输出提前结束）';
  throw new Error(`缺少逐行解读：${key}，第 ${matchedPrefix + 1} 个非空行：${context}`);
}

export function fenceNotes(code: string, lang: string): string[] {
  return describeLines('fence ' + lang, code);
}

export function labCommandNote(command: string): string {
  const note = commands[command.trim()];
  if (!note) throw new Error(`缺少命令解读：${command}`);
  return note;
}

export function labOutputNotes(command: string, code: string): string[] {
  return describeLines('lab ' + command.trim(), code);
}
