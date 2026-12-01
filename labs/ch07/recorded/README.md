# 一次独立的 Pi 会话写入与 RPC 恢复

`pi-session-rpc.json` 是第二次独立录制。2026 年 12 月 2 日 01:51:58（UTC+8），一个没有加载扩展的官方 Pi 1.5.0 CLI 进程获准使用内置 `read`，请求通过已配置的 HTTPS 网关访问 MiniMax-M3.1-Flash。01:52:01，另一个官方 CLI 进程用 `--mode rpc --session <同一文件>` 打开会话，只执行 `get_state` 和 `get_messages`。这两次状态查询没有发起新的模型提示。这份 ID 与第 1 章的独立录制不同。

## 核对哪些数据

`entries` 保留原生 JSONL 文件的行序和条目类型、时间、ID、parentId；消息选取 role、工具 ID、参数、工具正文和最终助手正文等公开字段。系统提示和推理块的正文省略，本地目录统一替换。`rpcRequests` 是真实发出的两条查询。`rpcResponses` 保留真实回执的请求 ID，并对恢复的消息应用相同的公开字段选择。完整的原始会话文件含本地环境信息，不随课程发布。

```bash
node labs/ch07/pi-session-evidence.mjs check
node labs/ch07/pi-session-evidence.mjs
node labs/ch07/pi-session-evidence.mjs rpc
```

## 用两个官方 Pi 进程重现

先按[第 1 章录制说明](../../ch01/recorded/README.md#直接使用官方-pi-命令)的配置部分准备固定版本的 CLI、临时 `models.json`、环境中的 `MINIMAX_API_KEY` 和包含同一份 README 的临时工作目录。这组命令沿用该配置，在 `$PI_README_TREE/project` 中执行；可直接从下面的第一条开始发起模型请求。临时 provider 名称为 `course-minimax`，对应 `openai-completions`。内置 `minimax-cn` 使用 `anthropic-messages`。

```bash
cd "$PI_README_TREE/project"
PI_READ_SESSION="$PI_README_TREE/session.jsonl"
pi --mode json --print --session "$PI_READ_SESSION" --no-extensions --no-skills --no-prompt-templates \
  --provider course-minimax --model MiniMax-M3.1-Flash --tools read --offline \
  '请先用 read 工具读取 README.md 从第 13 行起的 3 行，再根据这几行用一句中文说明 Pi 是什么。'

pi --mode rpc --session "$PI_READ_SESSION" --no-extensions --no-skills --no-prompt-templates --tools read --offline
```

第二个命令启动后，逐行输入以下两条 JSON。每条写完按回车。看完两条回执后，用 Ctrl+D 关闭输入即可退出。下面的录制脚本通过管道完成同样的查询，并按请求 ID 收集回执。

```json
{"id":"state-1","type":"get_state"}
{"id":"messages-1","type":"get_messages"}
```

从课程仓库重新运行并导出公开投影（首次回答需要真实模型用量）：

```bash
node labs/ch07/pi-session-record.mjs /tmp/pi-session-rpc.json
node labs/ch07/pi-session-evidence.mjs check /tmp/pi-session-rpc.json
```
