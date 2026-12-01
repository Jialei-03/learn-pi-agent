---
motto: 一次运行可以有多轮请求。能否进入下一轮，取决于回复、工具结果、宿主决定和待处理消息。
learn:
  - 读懂 runAgentLoop 与 runLoop 的分工
  - 定位输出截断、模型失败和工具失败的三条路径
  - 区分插话、追加任务和取消
prereq: 第 1、2 章
time: 45 分钟
---

## 一次运行里，谁决定还要不要再问模型？

第 1 章录到的执行先请求 `read`，再用一次请求把 README 第 13–15 行交给模型。接着读源码中的另一条分支：如果工具还在读时，用户又输入“把文件路径也列出来”，这条新要求应该进入哪一次请求？理解这件事要分清三层：

| 源码名字 | 这层负责什么 |
| --- | --- |
| `runAgentLoop` | 一次运行的入口，准备上下文，向订阅者报告开始，最后返回本次新增消息 |
| `runLoop` 的内层 `while` | 产生一条助手回复，处理这轮工具请求或插话，再决定下一轮 |
| `runLoop` 的外层 `while` | 当这件事本可结束时，再检查追加的任务或宿主要求的额外一轮 |

@pi packages/agent/src/agent-loop.ts#L181-L194

`while (hasMoreToolCalls || pendingMessages.length > 0)` 按 Python 读就是 `while has_more_tool_calls or len(pending_messages) > 0`。进入外层时布尔值先设为 `true`，这样即使第一次还没有任何工具结果，循环也会去请求首条回复。后续则由当前轮的实际处理结果更新它。

```mermaid
flowchart TD
  Q["请求模型，收齐一条助手回复"] --> R{"响应失败或已取消？"}
  R -->|是| E["结束运行"]
  R -->|否| C{"回复中有工具调用？"}
  C -->|有| T["完整调用执行工具；截断调用生成错误结果"]
  C -->|无| H{"宿主要求结束？"}
  T --> H
  H -->|是| E
  H -->|否| S{"普通工具结果或插话需要发送？"}
  S -->|是| Q
  S -->|否| F{"追加任务或宿主要求继续？"}
  F -->|是| Q
  F -->|否| E
```

## 同一项工具请求，有三条不同的失败路径

### ① 响应本身失败：直接结束

第 2 章里的模型适配器用流事件报告完成状态。网络错误、服务端错误、用户取消都编码在 `stopReason` 里。循环看到 `error` 或 `aborted` 就结束，**不执行这条回复里的任何工具调用**——一条失败的回复里的工具请求是不可信的。它仍然调用 `finishTurn` 通知宿主（让宿主有机会记录和清理），但不采纳它的返回值，直接结束：

@pi packages/agent/src/agent-loop.ts#L254-L265

### ② 输出被截断：一个都不执行

`stopReason` 是 `length` 时，回复里的每一个工具调用都被替换成一条错误结果，告诉模型“参数可能不完整，请重新发起”。工具函数根本不会被调用，磁盘上什么都不会发生。这个替换由一个专门的函数完成，它对每个调用都发出“开始执行”和“执行结束”事件，所以界面上能看到这个工具“执行失败了”，而不是悄悄消失：

@pi packages/agent/src/agent-loop.ts#failToolCallsFromTruncatedMessage

Pi 其实有两道关。第一道在提供商层：一个工具调用结束时，Pi 用 `parseToolCallArguments` **严格**解析完整的参数文本（只修复字符串里的非法转义，不补全缺失的括号），解析不了就把参数置为空对象，并把原因记在 `argumentsError` 里，工具校验时报错交还给模型：

@pi packages/ai/src/utils/json-parse.ts#parseToolCallArguments

所以在 Pi 里，被截断的 JSON 通常过不了第一道关。循环里的 `length` 检查是第二道：它不依赖任何一家适配器的解析细节，哪怕参数“碰巧”是合法的（比如截断恰好发生在两个调用之间，或者某个适配器用了宽松解析），也不会执行。

为什么是**所有**调用都不执行，而不是只跳过最后一个？截断发生在整条回复的末尾，看起来只有最后一个调用受影响。但你没有办法可靠地判断前面的调用是不是模型本来想要的完整计划的一部分：模型可能本打算“先删除旧文件，再写入新文件”，截断让第二步消失了，只执行第一步反而更糟。Pi 的注释说得很直接：

@pi packages/agent/src/agent-loop.ts#L272-L281

截断后循环**继续**，因为错误结果也是结果（`hasMoreToolCalls` 为真），在通常的继续路径上，模型会看到它，并有机会重新发起调用。

### ③ 工具失败：变成一条结果

工具执行放在 `executePreparedToolCall` 里（第 4 章细读）。任何异常——文件不存在、参数不对——都被转换成一条 `isError: true` 的结果；工具名是模型“幻觉”出来的、参数过不了校验，则在更早的 `prepareToolCall` 里就变成错误结果：

@pi packages/agent/src/agent-loop.ts#L841-L867

这是 Agent 设计里最基本的原则之一：**能变成消息的失败，就交回给模型。** 模型看到错误后通常能自己纠正：换个路径、修正参数、或者向用户说明情况。只有模型无法处理的失败（比如请求本身失败）才应该终止运行。

## 每轮结束时先问宿主

普通响应完成这一轮后，循环用 `config.finishTurn?.(...)` 查询宿主。问号表示钩子可选。对于已经标为 error 或 aborted 的回复，Pi 也会通知钩子收尾，但不采用它的返回决定。

- 返回 `{ action: 'end' }`：在该决策点结束当前运行，跳过后面的队列检查。宿主可以据此实现轮数或预算策略。
- 返回 `{ action: 'continue' }`：在正常调度路径上，请求再继续一轮。例如宿主刚检查到测试失败，希望让模型读到新的诊断。
- 不返回：按正常规则调度。

注意 `continue` 的一个细节：如果这一轮本来就会有下一轮（有工具结果或插话），这个“额外继续”的标记会被清除，避免多发一次请求。

例如宿主可在每轮结束时数本次运行的模型请求，达到预算时返回 `{ action: "end" }`。这是设置预算的一处入口。单次 HTTP 请求或长时间运行的工具若需要中途停止，还需要自己的超时或取消信号。

## 插话和追加任务分别进哪个队列

用户在 Agent 运行时输入的内容有两种意图：

- **插话（steering）**：“只用一句话回答”“别改那个文件”——纠正正在进行的工作，越早让模型看到越好。
- **追加任务（follow-up）**：“做完之后再帮我写个测试”——不应该打断当前工作，等它告一段落再处理。

所以它们进两个不同的队列，在不同的位置被取出：插话在**每一轮结束后**取，下一次请求就能看到；追加任务在**内层循环退出后**才取。

用一个执行顺序示意排队行为。第一轮请求读取 README；工具运行期间，用户发来“只用一句话回答”（插话）和“之后再列出测试命令”（追加任务）。普通工具结果回到历史后，循环先取插话，所以第二次请求可以同时看到文件内容和字数要求。等模型给出简短解释、内层本可结束时，外层才取追加任务。若模型需要继续查其他文件，追加任务可能在更晚的一轮才出现。

@pi packages/agent/src/agent-loop.ts#L295-L327

`decision?.action` 是可选链，理解成“有决定对象才读取它的 action”。宿主明确要求 `end` 时，函数在取队列之前就返回。

### 请求发出前，还能在哪一步改变上下文？

**两个准备钩子。** `prepareNextTurn` 在两轮之间运行，可以替换上下文、切换模型——上下文压缩（第 8 章）就在这里发生。因为它可能很耗时，结束后会再查一次插话队列，让准备期间输入的消息赶上这一轮。`prepareRequest` 在请求发出前做最后的调整，它不再查队列：

@pi packages/agent/src/agent-loop.ts#L193-L216

**细粒度的事件。** Pi 区分消息的开始、增量更新和结束，工具执行也有开始、进度和结束。终端界面就是靠这些事件实时刷新的，会话文件则在 `message_end` 时写入（第 0 章看过）：

@pi packages/agent/src/types.ts#L528-L551

**队列的投递模式。** Pi 的 `Agent` 类默认**每次只取一条**插话（`one-at-a-time`），也可以配置成一次取全部（`all`）：

@pi packages/agent/src/agent.ts#L149-L176

两种模式的区别在于模型对每条插话是否有单独回应的机会。用户连续说了“改成英文”和“标题也改一下”：逐条投递时，模型先处理第一条，第二条在下一轮出现；一次投递时，模型在同一次回复里同时处理两条。前者更可控，后者省一次请求。

**从已有会话继续。** 恢复一个会话时，如果最后一条消息是模型的回答，直接重发同样的历史没有意义——模型没有新的输入。Pi 的 `continue()` 会先看队列里有没有插话或追加任务，有就以它们作为新输入开始运行，没有就拒绝：

@pi packages/agent/src/agent.ts#L395-L420

## 取消为什么要由工具配合

`AbortController` 是运行的取消控制器。`controller.abort()` 改变信号状态，订阅这个 signal 的模型请求或工具可以开始收尾。插话会排到下一轮，取消则可能发生在当前工具或 HTTP 请求进行中。

@pi packages/agent/src/agent.ts#L517-L537

以 Pi 的本地 bash 工具为例，一个命令可能再启动测试进程。Pi 把取消和超时连接到进程树清理逻辑，避免只结束直接启动的 shell 却让测试继续在后台跑。

@pi packages/coding-agent/src/core/tools/bash.ts#L124-L143

等待 JavaScript Promise 自身并不会强行停止正在进行的磁盘、网络或进程操作。读懂工具是否支持取消，要找到实际消费 signal 的地方。第 5 章还会看 `read` 和 `edit` 在这件事上的差异。

## 已经收到 agent_end，为什么 waitForIdle() 还要等？

假设你给 Agent 注册了一个异步监听函数，想在最后一个事件到达时保存这次对话。此时有两个不同的时刻：监听函数**收到了** `agent_end`，以及它**保存完毕并返回了**。要在保存完成后使用结果，调用方可以在本次运行期间取出 `agent.waitForIdle()` 并等待它。沿着这个 Promise 看一遍，就能知道 Pi 如何兑现这个约定。

@pi packages/agent/src/agent.ts#L354-L361

1. **本次运行开始时创建一个等待对象。** 前一节的 `new Promise<void>((resolve) => { resolvePromise = resolve; })` 会立即执行括号里的箭头函数。JavaScript 把专属于这个新 Promise 的完成函数作为第一个参数传进去，Pi 把它存进 `activeRun.resolve`。这里的赋值只是保存函数；等到有人写出 `resolve()`，这个 Promise 才完成。`void` 表示等待者只关心时机，无需拿到一个返回值。
2. **运行中的调用者拿到同一个 Promise。** `this.activeRun?.promise` 取出本次运行的等待对象。如果调用时已经空闲，右边的 `Promise.resolve()` 直接给出一个已完成的 Promise。用 Python 的 `asyncio` 对照，一方可以 `await future`，另一方在工作完成时调用 `future.set_result(None)`。这里 `activeRun.resolve()` 承担的就是后一个动作。
3. **最后一个监听函数返回以后才收尾。** `processEvents` 按顺序 `await listener(event, signal)`。监听函数把保存操作的 Promise 返回给 Pi，或者在函数里 `await` 它，Pi 才能等到保存完成。如果监听函数自己启动一个后台任务就立刻返回，Pi 只能看到监听函数已经返回。

@pi packages/agent/src/agent.ts#L615-L621

@pi packages/agent/src/agent.ts#L560-L566

`finishRun()` 把 `isStreaming` 设为 `false`、清空尚未完成的工具调用集合，再调用先前保存的 `resolve()`。因此 `await agent.waitForIdle()` 之后可以检查本次运行留下的状态；要判断模型答复成功与否，还要读助手消息的 `stopReason` 或 `state.errorMessage`。失败处理同样会进入收尾阶段。

回到第 1 章的官方 CLI 记录，文件末尾依次是第二条助手回复的 `message_end`、`turn_end`、`agent_end`、`agent_settled`。这给出一次真实运行中外部观察到的顺序。要知道 `waitForIdle()` 的 Promise 为什么一定有人完成，还得回到 `runWithLifecycle` 的 `finally` 分支：它在主流程收尾时调用 `finishRun()`。即使中途抛出错误，JavaScript 也会执行 `finally`。上游还单独用异步监听器的回归测试固定了“监听器没返回，就得继续等”的行为。[实录中的事件](https://github.com/Jialei-03/learn-pi-agent/blob/main/labs/ch01/recorded/pi-minimax-read.json) · [运行的 finally 分支](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/agent/src/agent.ts#L517-L540) · [上游监听器回归测试](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/agent/test/agent.test.ts#L374-L432)

## 常见问题

::: interview 工具读不到文件和模型 API 断线，循环处理有什么区别？
读文件失败发生在已有一条完整工具请求之后。Pi 能生成带相同 ID 的错误结果交给模型，模型仍有机会改正。模型响应本身若以 error 或 aborted 结束，Pi 结束当前运行，那条不完整回复中的工具不会执行。
:::

::: interview 一个工具的参数看起来完整，但整条回复标为 length，为什么也不执行？
length 表示整条回复超出输出上限。即使某一项的 JSON 可解析，也无法确定这批调用已经表达完整。Pi 给截断回复里的所有调用生成错误结果，不产生这些调用的实际副作用。
:::

::: interview 插话会打断已经运行的工具吗？
插话进队列。正常情况下，工具完成后，新用户消息会和工具结果一起进入下一次请求。如果需要此刻结束正在运行的操作，应沿取消控制器和工具的 signal 处理路径理解。
:::

::: interview Pi 写死了最多运行几轮吗？
这版 runLoop 没有固定轮数。正常情况下工具调用或插话可引出下一次请求，宿主可用 finishTurn 要求结束或额外继续；追加任务在内层本可结束时读取。
:::
