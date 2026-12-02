# Learn Pi Agent

从一句「README 讲了什么？」出发，沿着 Pi v1.5.0 的源码，追到模型请求、文件读取、工具结果、会话落盘和下一轮上下文。全课共 22 章。学过 Python 的读者可以从第 0 章的 TypeScript 对照开始，直接阅读页面和已有记录。

**[打开在线教程](https://learn-pi-agent-course.leslie102303.chatgpt.site/)** · [第 1 章的真实工具调用](https://learn-pi-agent-course.leslie102303.chatgpt.site/chapters/01-from-api-to-agent.html) · [按源码目录找章节](https://learn-pi-agent-course.leslie102303.chatgpt.site/map.html)

## 阅读入口

| 想弄清的问题 | 章节 |
| --- | --- |
| 谁发请求，谁从磁盘读文件，工具 ID 由哪一层收到？ | [课程地图](course/00-course-map.md) · [第一次工具调用](course/01-from-api-to-agent.md) · [模型协议](course/02-model-protocol.md) |
| 工具返回后还要不要再问模型，执行出错怎么办？ | [Agent Loop](course/03-agent-loop.md) · [工具系统](course/04-tool-system.md) · [Coding 工具](course/05-coding-tools.md) |
| 系统提示、会话分支、摘要各自存在哪里？ | [上下文装配](course/06-context-assembly.md) · [会话](course/07-sessions.md) · [上下文压缩](course/08-compaction.md) |
| 扩展怎样注册，技能和外部工具什么时候进入上下文？ | [扩展系统](course/09-extensions.md) · [长期记忆](course/10-memory.md) · [Skills](course/11-skills.md) · [MCP](course/12-mcp.md) |
| 谁能拦截工具，谁能限制进程，文件怎样恢复？ | [Hooks](course/13-hooks.md) · [权限](course/14-permissions.md) · [沙箱](course/15-sandbox.md) · [计划与检查点](course/16-plan-todo-checkpoint.md) |
| 怎样委派工作、恢复长任务、从另一个进程接入和评测？ | [子 Agent](course/17-subagents.md) · [长任务](course/18-long-running.md) · [SDK 和 RPC](course/19-sdk-rpc.md) · [评测](course/20-evals.md) · [全程回看](course/21-capstone.md) |

## 源码与运行记录

- **Pi 源码**固定在 [v1.5.0 · f9a2636](https://github.com/earendil-works/pi/tree/f9a26365568127461c47a07a37dcb42c140a3ac5)。网页中的代码框链接到上游固定提交的原文件和行号。Pi 自带的扩展示例单独标注。
- **真实运行**使用上述版本的官方 Pi 命令行、内置 `read` 和支持 Chat Completions 的 MiniMax-M3.1-Flash 接口。网页回放读取[脱敏后的同一场运行](labs/ch01/recorded/pi-minimax-read.json)。第 1 章看 Pi 在本地做了什么，第 2 章核对线上响应与下一次请求之间的调用 ID。重新访问网页和构建课程都无需模型密钥。
- **会话恢复**另外启动没有加载扩展的官方 Pi，保存原生会话文件，再用第二个 Pi 进程通过 RPC 读回。第 7、19、21 章使用[会话和 RPC 的公开记录](labs/ch07/recorded/pi-session-rpc.json)。想直接运行 `pi`，可查看[请求录制说明](labs/ch01/recorded/README.md)和[恢复命令](labs/ch07/recorded/README.md)。
- **手动压缩**的[独立记录](labs/ch08/recorded/pi-manual-compact.json)同时保留 Pi 的压缩事件、会话条目和压缩后的出站消息。第 8 章据此核对哪一条原消息保留了下来，哪些内容改由摘要承接。
- 官方的扩展示例随章节注明上游路径。需要区分示例和默认行为时，可以从代码框直接跳到对应的核心实现、扩展或测试。

## 本地生成网页

如果只是看已打开的教程，可以直接点目录。维护本站时使用 Node.js 22.19 或更高版本，在同一个父目录下准备课程仓库和固定版本的 Pi。

```bash
git clone https://github.com/Jialei-03/learn-pi-agent.git
git clone --branch v1.5.0 https://github.com/earendil-works/pi.git pi-v1.5.0
cd learn-pi-agent
npm ci
npm run build
npm run serve
```

打开[本地首页](http://127.0.0.1:4321/)。若已有 Pi 源码，可用 `PI_SRC` 指向自己的检出目录。`npm run check` 检查正文引用并运行页面使用的本地脚本。`npm run build` 同时生成课程网页、全文检索、常见问题、源码索引和可下载的源码导图。

源码保留 Pi 的原始行号、英文注释和缩进。“分段讲解”按一个判断、一次状态变化或一组配合使用的操作来解释。有作者注释时，“原注译文”给出中文翻译，“代码解读”说明它为什么写在这里。点段内任意一行可以找到讲解，点讲解能回到整段源码；“复制”取出完整原文。

讲解保存在 [course/annotations/](course/annotations/) 的 `.guide` 文件中。用 `@ 上游文件路径` 开始一组，每条记录用制表符分隔起止行号（如 `119-124`）、中文解读和可选的原文译文。行号来自课程固定的 Pi 版本。同一文件内的范围应有序且互不重叠。若两个章节摘录同一文件时起止位置不同，按共有边界划分讲解，页面只展示当前摘录中完整可见的段落。简单的收尾行可以留空。

课程目录在 [course/syllabus.ts](course/syllabus.ts)，网页生成器在 [site/build.ts](site/build.ts)。课程及 Pi 源码摘录采用 MIT 许可。
