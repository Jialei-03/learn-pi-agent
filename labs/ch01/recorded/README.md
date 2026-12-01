# Pi CLI 1.5.0 与 MiniMax 的一次实际调用

`pi-minimax-read.json` 记录官方 Pi coding-agent CLI 1.5.0 对固定提交 `f9a26365568127461c47a07a37dcb42c140a3ac5` 根目录 README 的一次读取。工作目录只放入该文件，用的是 Pi 的内置 `read`，工具集设为 `--tools read`。模型接口通过已配置的 HTTPS 网关访问，实际响应的 model 字段为 `MiniMax-M3.1-Flash`。归档时间以 UTC 保存；书中的时间使用 UTC+8。

## 离线核查

在课程仓库根目录运行下面的命令。它们只读取已有数据。

```bash
node labs/ch01/pi-evidence.mjs check
node labs/ch01/pi-evidence.mjs summary
node labs/ch01/pi-evidence.mjs wire
```

`requests[].body` 是 Pi 官方适配器发至 HTTP 边界的 JSON 请求体，来自被动观察；没有复制请求头。每个 `response.chunks` 保留 SSE 数据记录的顺序，包含工具增量、可见正文、停止原因和接口报告的用量。它是解码后所选字段的投影，不是原始网络字节。结束标记单独存为 `doneMarker`。本地绝对路径统一替换，推理正文和签名省略。事件投影取自 Pi 自己的 JSON 标准输出，`message_end.message` 保存完整消息的公开字段，`turn_end` 和 `agent_end` 只留事件名以避免重复。

第一次响应的七个工具增量共用下标 0。第一个增量的 `id` 和 Pi 内部 `toolCall.id`、本地工具事件 `toolCallId`、结果消息 `toolCallId`、第二次请求的 `tool_call_id` 一致。离线 `check` 还比对拼回的参数、实际工具内容、停止原因和会话空闲事件。Web 回放用 `node labs/ch01/pi-evidence.mjs trace` 生成，在请求步骤直接展示保存的请求体。

## 用自己的凭证再采集一次

课程依赖已安装，且同级 `../pi-v1.5.0` 是上述固定提交时，可从课程仓库根目录执行。其他源码目录可通过 `PI_SRC` 指定。真实运行会消耗模型额度，结果 ID、文字和分片可随这次运行变化。示例把新记录写到指定文件，保留书中的录制。

```bash
# 在终端环境中设置自己的 MINIMAX_API_KEY
# 默认中国区接口；其他兼容 HTTPS 接口可通过 MINIMAX_BASE_URL 指定
node labs/ch01/pi-record.mjs /tmp/pi-minimax-read.json
node labs/ch01/pi-evidence.mjs check /tmp/pi-minimax-read.json
```

采集脚本启动 npm 安装的官方 CLI，为这次运行创建临时模型配置和独立目录。一个显式加载的观察扩展在会话启动后记录请求体和响应副本。原始请求照常交给 Pi 的 HTTP 实现，原始响应仍由 Pi 的模型适配器消费。模型循环、参数解析、文件读取和后续请求全部由 Pi 执行。

## 直接使用官方 pi 命令

下面是同一任务的普通用法，命令从课程仓库根目录开始，假定已完成 `npm ci`，并在同级目录检出了该提交的 Pi。终端环境中需要有自己的 `MINIMAX_API_KEY`。这里的 `course-minimax` 是临时 `models.json` 里选择的 provider 名称。示例默认给出公开的中国区兼容地址，`MINIMAX_BASE_URL` 可换成同意使用的兼容网关，地址和密钥都不会作为命令参数传给 Pi。

```bash
export PATH="$PWD/node_modules/.bin:$PATH"
PI_README_TREE="$(mktemp -d)"
export PI_CODING_AGENT_DIR="$PI_README_TREE/agent"
mkdir -p "$PI_CODING_AGENT_DIR" "$PI_README_TREE/project"
git -C ../pi-v1.5.0 show f9a26365568127461c47a07a37dcb42c140a3ac5:README.md > "$PI_README_TREE/project/README.md"

node --input-type=module <<'JS'
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const model = { id: 'MiniMax-M3.1-Flash', compat: { supportsStore: false, supportsDeveloperRole: false } };
const provider = { baseUrl: process.env.MINIMAX_BASE_URL ?? 'https://api.minimaxi.com/v1',
  api: 'openai-completions', apiKey: '$MINIMAX_API_KEY', models: [model] };
writeFileSync(join(process.env.PI_CODING_AGENT_DIR, 'models.json'),
  JSON.stringify({ providers: { 'course-minimax': provider } }), { mode: 0o600 });
JS

cd "$PI_README_TREE/project"
pi --mode json --print --no-session --no-extensions --no-skills --no-prompt-templates \
  --provider course-minimax --model MiniMax-M3.1-Flash --tools read --offline \
  '请先用 read 工具读取 README.md 从第 13 行起的 3 行，再根据这几行用一句中文说明 Pi 是什么。'
```

`$MINIMAX_API_KEY` 在 models.json 里保留为变量引用，Pi 在运行时读取密钥。`--offline` 在此版本关闭启动联网功能，显式提交提示仍会调用配置的模型接口。`--mode json` 输出的是 Pi 事件；普通用法无需旁路观察，自然也不额外导出 HTTP 流。

Pi v1.5.0 内置的 `minimax-cn` 选择 `anthropic-messages`，其凭证环境变量是 `MINIMAX_CN_API_KEY`；本次录制明确选择另一条 `openai-completions` 路径，才会出现 `choices[].delta.tool_calls` 和 `tool_call_id`。源码可见 [minimax-cn.ts](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/ai/src/providers/minimax-cn.ts#L6-L14)。
