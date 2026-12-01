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

- **Pi 源码**固定在 [v1.5.0 · f9a2636](https://github.com/earendil-works/pi/tree/f9a26365568127461c47a07a37dcb42c140a3ac5)。网页中的代码框链接到原文件和行号。Pi 自带的扩展示例单独标注。
- **课程扩展**放在 [extensions/](extensions/)。例如笔记如何跨会话保存，取决于具体扩展；可从章内摘录追到它订阅的 Pi 事件。
- **已有 API 记录**包括[第 1 章的 MiniMax 运行](labs/ch01/recorded/first-run.json)和[第 2 章的两次请求及独立 SSE 样本](labs/ch02/recorded/README.md)。第 1 章使用的客户端是 [mox](https://github.com/Jialei-03/Mox-agent/tree/87bba0978d9dd63f87081ee20a6f689732f5d9ad)。它与 Pi 的源码分别标明。网页读取已保存的记录，不需要模型密钥。
- [labs/](labs/) 保存生成器用到的数据、记录展示脚本，以及开发时使用的测试程序。命令在本地运行、读取已保存的 API 回复、现场请求远端服务，是三种不同的数据来源；各章就近说明。

## 本地生成网页

如果只是看已打开的教程，可以直接点目录。维护本站时使用 Node.js 22.19 或更高版本，在同一个父目录下准备课程仓库和固定版本的 Pi。

```bash
git clone --recurse-submodules https://github.com/Jialei-03/learn-pi-agent.git
git clone --branch v1.5.0 https://github.com/earendil-works/pi.git pi-v1.5.0
cd learn-pi-agent
npm ci
npm run build
npm run serve
```

打开[本地首页](http://127.0.0.1:4321/)。若已有 Pi 源码，可用 `PI_SRC` 指向自己的检出目录。`npm run check` 检查正文引用并运行页面使用的本地脚本。`npm run build` 同时生成课程网页、全文检索、常见问题、源码索引和可下载的源码导图。

代码框按源文件原有的换行和缩进显示，长行可横向滚动。点一行代码，框下方会高亮对应的中文注释。点注释这一行的任意位置，代码框就会滚动到对应的源码行并高亮显示。“逐行注释”可以切换阅读模式，“复制”会取出原文。维护源码注释时，在 [course/annotations/](course/annotations/) 中按源文件和行号定位，每条依次保存行号、原文和解释，用制表符分隔。构建会对照实际引用的源码检查每个非空行。

课程目录在 [course/syllabus.ts](course/syllabus.ts)，网页生成器在 [site/build.ts](site/build.ts)。课程及 Pi 源码摘录采用 MIT 许可。
