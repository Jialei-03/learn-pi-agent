// 课程目录：网站导航、首页路线图和章节编号都来自这里。
// status: 'ready' 表示正文已完成；'planned' 会在路线图上显示为“编写中”。

export const PI = {
  version: 'v1.5.0',
  commit: 'f9a26365568127461c47a07a37dcb42c140a3ac5',
  repo: 'https://github.com/earendil-works/pi',
};

export interface ChapterInfo { n: number; slug: string; title: string; summary: string; status: 'ready' | 'planned'; extend?: boolean }
export interface PartInfo { id: string; title: string; subtitle: string; chapters: ChapterInfo[] }

export const parts: PartInfo[] = [
  {
    id: 'p0', title: '开始之前', subtitle: '一条请求与源码地图',
    chapters: [
      { n: 0, slug: '00-course-map', title: '课程地图：一个 Coding Agent 由什么组成', summary: '从终端里一句“README 讲了什么”出发，沿着会话、循环、模型和文件读取四个环节认识 Pi。', status: 'ready' },
    ],
  },
  {
    id: 'p1', title: '内核', subtitle: '一个能干活的 Agent',
    chapters: [
      { n: 1, slug: '01-from-api-to-agent', title: '从一次 API 调用到 Agent', summary: '模型返回 read 请求后，谁打开文件，谁把结果放回对话？沿 Pi 源码读一次完整调用，核对同一次运行的 HTTP 请求、返回值和本地执行事件。', status: 'ready' },
      { n: 2, slug: '02-model-protocol', title: '模型协议：消息、流式与 Provider 适配', summary: '沿官方 Pi CLI 的一次 MiniMax 兼容接口调用辨认 SSE 分片、工具参数和结束原因，再看 Pi 怎样把不同服务商的回复转成同一种消息。', status: 'ready' },
      { n: 3, slug: '03-agent-loop', title: 'Agent Loop：停止、截断与插话', summary: '跟踪一次 turn 的开始与结束，看工具调用、截断、取消和运行中的新消息分别触发哪条分支。', status: 'ready' },
      { n: 4, slug: '04-tool-system', title: '工具系统：契约、校验、拦截与并行', summary: '从助手消息里的工具名追到 execute，沿途看参数校验、扩展拦截和并行结果的顺序。', status: 'ready' },
      { n: 5, slug: '05-coding-tools', title: 'Coding 工具：read、edit、bash 的设计细节', summary: '跟着工具的实际实现读文件、定位待改文本、收集命令输出，理解为什么工具需要限制返回的内容。', status: 'ready' },
    ],
  },
  {
    id: 'p2', title: '上下文', subtitle: '让模型看到对的东西',
    chapters: [
      { n: 6, slug: '06-context-assembly', title: '上下文装配：System Prompt、AGENTS.md 与 Token 预算', summary: '从项目说明、可用工具和系统提示出发，追踪它们如何进入下一次模型请求。', status: 'ready' },
      { n: 7, slug: '07-sessions', title: '会话：JSONL 树、分支与恢复', summary: '磁盘上一行行的 JSONL 怎样表示一棵会话树？看 Pi 根据当前节点还原发给模型的那条分支。', status: 'ready' },
      { n: 8, slug: '08-compaction', title: 'Compaction：在有限窗口里继续工作', summary: '窗口快满时，Pi 怎样选切点、生成摘要，并让下一轮还能接着最近的工作。', status: 'ready' },
    ],
  },
  {
    id: 'p3', title: '扩展', subtitle: '把 Agent 变成平台',
    chapters: [
      { n: 9, slug: '09-extensions', title: '扩展系统：事件、注册与信任', summary: '沿着注册与事件分发看一项扩展何时生效，它能观察、修改或阻止什么。', status: 'ready', extend: true },
      { n: 10, slug: '10-memory', title: '长期记忆：跨会话的知识', summary: '在新会话和已有分支之间比较项目约定与对话历史，追踪 Pi 再次读取一条事实的条件。', status: 'ready', extend: true },
      { n: 11, slug: '11-skills', title: 'Skills 与 Prompt Templates：按需加载的能力', summary: '系统提示中的技能目录、磁盘上的 SKILL.md 和输入框里的提示模板各在什么时候被读取。', status: 'ready' },
      { n: 12, slug: '12-mcp', title: 'MCP：把外部工具接进循环', summary: '从内置 MCP 扩展追到外部服务器的一次工具调用，看工具发现、参数传送和结果回传。', status: 'ready' },
      { n: 13, slug: '13-hooks', title: 'Hooks：Pi 扩展怎样接收和处理事件', summary: '沿上游扩展示例看 tool_call 在执行前怎样拦截，tool_result 在执行后怎样修改返回给模型的结果。', status: 'ready', extend: true },
    ],
  },
  {
    id: 'p4', title: '控制与安全', subtitle: '谁来决定能做什么',
    chapters: [
      { n: 14, slug: '14-permissions', title: '权限：项目信任、工具范围与执行确认', summary: '沿着一次工具请求看项目受信、工具可见、用户确认与执行许可分别由谁负责。', status: 'ready', extend: true },
      { n: 15, slug: '15-sandbox', title: '执行环境与沙箱：审批与隔离的边界', summary: '从 bash 工具的执行接口追到宿主进程，分清一次命令的批准、工作目录与操作系统提供的隔离。', status: 'ready', extend: true },
      { n: 16, slug: '16-plan-todo-checkpoint', title: 'Plan Mode、Todo 与 Checkpoint', summary: '把计划模式、待办列表和 Git 检查点放在同一个会话里看，分清工具范围、任务状态和文件快照。', status: 'ready', extend: true },
    ],
  },
  {
    id: 'p5', title: '多 Agent 与长任务', subtitle: '一个循环不够的时候',
    chapters: [
      { n: 17, slug: '17-subagents', title: 'Subagent：上下文隔离与并行委派', summary: '追踪上游子 Agent 示例怎样启动独立的 Pi 进程、传递任务，以及把结果交还主会话。', status: 'ready', extend: true },
      { n: 18, slug: '18-long-running', title: '长任务：会话收尾、中断与持久执行', summary: '读 Pi 会话收尾事件、进程生命周期和 durable 包，判断中断后有哪些状态可以恢复。', status: 'ready', extend: true },
    ],
  },
  {
    id: 'p6', title: '工程化', subtitle: '把 Agent 交付出去',
    chapters: [
      { n: 19, slug: '19-sdk-rpc', title: '嵌入你的应用：SDK、RPC 与事件流', summary: '同一条提问怎样经由 TypeScript SDK 或独立进程进入 Pi？读命令回执、流式事件和会话生命周期。', status: 'ready' },
      { n: 20, slug: '20-evals', title: '可观测与评测：证明 Agent 变好了', summary: '一条轨迹能解释一次运行，评测能比较一组结果。看 Pi 怎样记录操作、安排对照和计算结果。', status: 'ready' },
      { n: 21, slug: '21-capstone', title: '全程回看：从一条提问到会话记录', summary: '把会话入口、模型适配、工具执行、历史和事件串成一条路径，再按出现的问题定位负责的源码。', status: 'ready' },
    ],
  },
];

export const chapters = parts.flatMap(p => p.chapters.map(c => ({ ...c, part: p })));
