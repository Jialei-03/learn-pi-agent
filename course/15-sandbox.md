---
motto: 同一句「读取 README」，真正读到哪个文件，由执行工具的进程和它能访问的目录决定。
learn:
  - 顺着一次 bash 调用找到工作目录、环境变量和实际启动进程的代码
  - 分清替换工具的执行后端、把整个 Pi 放进容器、运行 QuickJS 脚本的作用范围
  - 从官方 SSH 和 Gondolin 示例判断哪些动作发生在宿主机，哪些发生在隔离环境
prereq: 第 5、14 章
time: 25 分钟
---

## 一个命令究竟在哪里运行

假设模型通过 `bash` 工具请求执行 `pwd`，想知道当前工作目录。模型提交的是命令字符串。谁启动 shell、进程在哪个目录起步，以及它能访问哪些文件，都由运行 Pi 的程序决定。第 14 章的审批发生在执行前。本章沿着**已经获准的调用**往下看。

@pi packages/coding-agent/src/core/tools/bash.ts#L260-L275 hl=267-274

`execute` 从工具参数取出 `command` 和可选的 `timeout`。它把命令、当前工作目录和配置交给 `resolveSpawnContext`。表达式 `ctx?.cwd || cwd` 可以用 Python 的思路读：如果这次调用的上下文给了可用工作目录，就用它，否则用创建工具时的目录。

@pi packages/coding-agent/src/core/tools/bash.ts#L96-L116 hl=98-102,110-115

默认本地后端先确认工作目录存在，再用 Node 的 `spawn` 启动 shell，作用类似 Python 的 `subprocess.Popen(..., cwd=..., env=...)`。这里的 `cwd` 决定相对路径从哪里开始找；进程实际能访问的范围取决于操作系统给它的权限。把工作目录设为项目根，本身不会创建文件系统隔离。

### 上一次 bash 刚刚 cd 过，为什么下一次又在项目根目录？

在终端里连续输入两条命令，通常是同一个 shell 接着执行。Pi 默认本地后端每次执行 `bash` 工具都会用 `spawn(..., { cwd, ... })` 启动一个子进程。`cd` 改的是这个子进程的工作目录。在同一条调用里，`&&` 后面的命令会看到变化；发起下一次工具调用时，Pi 会重新选择起始目录。

在固定版本的 Pi 仓库根目录创建其官方 `createBashTool` 和 `createReadTool`。对现成的根目录 README 和评测包 README 连续执行以下只读调用，得到表中结果。没有启动模型，也没有新建测试文件。

| 调用 | 传入的命令或参数 | 实际结果 |
| --- | --- | --- |
| 第一次 bash | `cd packages/evals && head -n 1 README.md` | `# Pi evals` |
| 第二次 bash | `sed -n '13p' README.md` | `# Pi`，根目录 README 的第 13 行 |
| read | `path: "packages/evals/README.md", limit: 1` | 第一行是 `# Pi evals`，随后提示余下 129 行、可用 `offset=2` 接着读 |

第 3 行还揭示了另一个容易忽略的细节。`read` 自己调用 `resolveReadPathAsync(path, ctx?.cwd || cwd)` 解析路径。其起点取决于本次调用上下文或创建工具时传入的目录。排查「读到了另一份同名文件」时，可以把工具请求里的相对路径和这个起点配在一起看。

@pi packages/coding-agent/src/core/tools/read.ts#L121-L128 hl=123,126

## 工具提供两个可替换的位置

| 想改变的行为 | Pi 的接口 | 系统中发生的事 |
| --- | --- | --- |
| 进程启动前调整命令、目录、环境 | `spawnHook` | 调用方返回一个新的启动上下文，后端继续用它执行 |
| 把执行交给另一台机器或虚拟机 | `BashOperations.exec` | 提供新的执行函数，按同一接口汇报输出和退出码 |

@pi packages/coding-agent/src/core/tools/bash.ts#L177-L210 hl=177-185,192-199,209-210

`type BashSpawnHook = (context: BashSpawnContext) => BashSpawnContext` 定义了**函数的形状**。括号左边是它接收的对象，箭头右边是它必须返回的对象。最后一行才调用这个函数。没有配置 hook 时直接返回现有对象。

注意 `env` 的来源。Pi 先复制环境并清掉继承来的几个 `PI_*` 字段，在开启暴露且存在会话上下文时重新填入本次会话的数据。工具创建代码默认开启这个开关。这里清理的是 Pi 自己的会话信息；宿主程序传给子进程的其他变量需要按部署方式另行管理。

@pi packages/coding-agent/src/core/tools/bash.ts#L242-L251 hl=249

@pi packages/coding-agent/src/core/tools/bash.ts#L74-L93 hl=83-92

`onData` 是接收一块输出的回调。执行后端可以多次调用它，最终用一个 Promise 交回退出码。因此当执行地点改变时，上层仍然可以边跑边显示输出，并在结束时报告结果。

## 官方 SSH 示例怎样让 read 改读远端文件

@pi packages/coding-agent/examples/extensions/ssh.ts#L128-L140 hl=131-139

示例注册了一个同名的 `read` 工具。已配置 SSH 时，它用远端操作创建 `read`，把这次请求交给它；否则沿用本地工具。于是同样的参数 `README.md` 可以读取两个不同工作区里的文件。区分这两种情况，要看传给 `createReadTool` 的 `operations`。

@pi packages/coding-agent/examples/extensions/ssh.ts#L47-L58 hl=48-51

远端版本先把本地坐标系中的路径转换成远端路径，然后通过 SSH 获取字节。工具名、输入结构和上层调用没有改变。示例也分别替换了 `write`、`edit`、`bash`，并处理人直接输入的 `!` 命令。**委派某个工具只覆盖该工具经过的路径。** 例如，一个在宿主进程里自行打开文件的扩展仍有自己的执行位置。

## 在虚拟机里看到的 /workspace 到底是谁的目录？

Gondolin 是上游提供的可选扩展示例。先看 `VM.create` 的 `vfs.mounts`。键 `[GUEST_WORKSPACE]` 是 JavaScript 的计算属性名，把常量值 `"/workspace"` 用作映射的键。值 `new RealFSProvider(localCwd)` 指向宿主机工作目录。由此可以顺着上面那份真实文件推演：以 Pi 仓库根目录启动这个扩展，访客机中的 `/workspace/packages/evals/README.md` 对应宿主项目的 `packages/evals/README.md`。这是依据挂载源码推导的路径；上表的输出来自本地后端。

@pi packages/coding-agent/examples/extensions/gondolin/index.ts#L379-L396

创建 VM 后，示例先在访客机运行 `command -v bash || true`。探测到 Bash 路径便保存它，探测输出为空则用 `/bin/sh`。据此排查命令行为时，有两件独立的事可查：`cwd` 映射决定看到哪套文件，`shellPath` 决定哪一个程序解释命令。

## 容器、虚拟机和 QuickJS 分别包住什么

@pi packages/coding-agent/docs/containerization.md#L7-L26 hl=11-16,20-26

```mermaid
flowchart TD
    A["Pi 收到工具请求"] --> B["默认本地工具"]
    A --> C["宿主 Pi 加载 Gondolin 扩展"]
    A --> D["将整个 Pi 部署在容器内"]
    B --> E["宿主进程操作文件"]
    C --> F["示例委派的工具在虚拟机中执行"]
    D --> G["Pi、扩展和工具都在容器内执行"]
```

以修改工作区文件为例，普通 Docker 部署把 Pi、它加载的扩展和 shell 放进容器。若项目目录以可写方式挂载，容器内的修改仍会落到宿主文件。Gondolin 示例让 Pi 留在宿主机，再把内置工具和 `!` 命令交给微型虚拟机。选择隔离边界时，最好先画出实际执行文件操作的进程，再看暴露给它的挂载与凭证。

还有一个名字相近的功能叫 **codemode**。模型提交一段 JavaScript，让它在 QuickJS 里调用已开放的工具、处理结果。脚本本身没有 Node 文件系统、网络或定时器。它通过 `tools` 或 `models` 接触外部能力。例如可在脚本里筛选工具返回的一份长日志，只把有关的一行输出给模型。已完成的工具副作用在脚本后续出错时仍然保留。

@pi packages/coding-agent/docs/codemode.md#L3-L17

## 常见问题

::: interview 给工具指定 cwd，就能保证它只读写这个目录吗？
`cwd` 给相对路径选起点。读写边界来自操作系统、容器挂载、远端身份或具体工具实施的访问控制。Pi 默认本地 shell 的调用可以在本章第一段源码中直接找到。
:::

::: interview 为什么有时工具在虚拟机里运行，Pi 的扩展仍能看到宿主文件？
Gondolin 示例把特定工具的底层操作交给虚拟机，扩展代码所在的 Pi 进程仍在宿主机。整进程容器化才会连同这些扩展一起移动执行位置。
:::
