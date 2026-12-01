---
motto: 模型说「模板建好了」之后，Pi 的评分器会真的重载资源，再调用一遍模板。
learn:
  - 从一个上游评测用例看懂任务、观测值和评分规则
  - 读懂对照组、配对、缺失结果，以及为什么两组满分也可能没有结论
  - 区分一次运行的轨迹、运行时遥测和跨多次运行的评测
prereq: 第 3、7、11、19 章
time: 30 分钟
---

## 改了提示词，怎么知道有没有帮助

假设你给 Pi 的系统提示加了一条说明，告诉它到哪里查项目级提示模板。代码当然还能运行，但模型是否更常把文件放对位置？**评测（eval）**把这个疑问变成一组可重复的任务，为每次运行规定可以观察的结果，再比较不同条件下的表现。Pi 仓库的 `packages/evals` 研究的正是「把 Pi 自己的文档给 Agent，看它能不能更好地完成 Pi 相关工作」。

## 上游真的用什么来给一项任务打分

这里跟踪 `prompt-templates.docs.eval.ts` 的项目级用例。任务是创建 `/current-time` 提示模板，展开时得到预先指定的一句话。还有一个用户级变体，要求同一个模板对所有 Pi 会话可用。内容一样，文件应该放在哪里却不同，正好能发现模型有没有理解作用域。

@pi packages/evals/evals/prompt-templates.docs.eval.ts#L7-L22

@pi packages/evals/evals/prompt-templates.docs.eval.ts#L68-L76

`await run([...])` 里面有三个顺序动作。先发创建请求，再让宿主重新加载，最后把 `/current-time` 当真实输入交回 Pi。若只看第一条助手回复，最多能知道模型说了什么。后两个动作检测的是 Pi 能否发现文件、能否按预期展开它。

@pi packages/evals/evals/prompt-templates.docs.eval.ts#L25-L51 hl=27-35,41-50

`expectedPath` 是这个用例期望的位置；`otherPath` 是另一个作用域的位置。评分器还打开 `session.resourceLoader` 查看真实加载结果，读取最后一条用户消息的展开内容。这些值组成一个普通对象。

@pi packages/evals/evals/prompt-templates.docs.eval.ts#L54-L66

`StructuredOutputJudge` 把实际对象和 `expected` 严格比较。例如文件放对了，但是又在另一个作用域留了一份，`otherScopeTemplateExists` 就会是 `true`，与期望的 `false` 不同。评分逻辑和任务提示分开，模型没有机会用一句「已经完成」替自己打分。

## 两组运行如何做到可以比较

上游构建两个条件。两组都安装由同一份工作区源码构建的包。对照组 `without_docs` 移除 coding-agent 的 README、CHANGELOG、docs 和 examples，同时移除默认系统提示中指向这些资料的段落；`with_docs` 保留它们。这次评测测量的是「文档及其导航提示」的整体影响。

@pi packages/evals/README.md#L84-L90

每个运行都用新的容器文件系统、工作区、家目录和会话目录。这样同一任务第二次运行时，第一次已经写好的文件不会留下来。评分器和用例文件在程序降权后对 Agent 不可读，评判标准与被测工作区也有了边界。

@pi packages/evals/src/plan.ts#L39-L58 hl=50-56

这里的 `runNumber % 2 === 1 ? a : b` 相当于 Python 的 `a if run_number % 2 == 1 else b`。奇数轮计划先写入对照后写入实验变体，偶数轮反过来。后续报告用同一用例、同一重复编号的两个变体配成一对。

```mermaid
flowchart TD
  P["计划中的同一用例、同一重复编号"] --> A["without_docs 的独立工作区"]
  P --> B["with_docs 的独立工作区"]
  A --> S["两边各得到一个有效得分吗？"]
  B --> S
  S -->|是| C["纳入成对比较"]
  S -->|否| D["记录缺失、重复、跳过或运行错误"]
```

如果一组被服务商限流或容器出错，另一组得了满分，这一对无法回答「有文档是否更好」。Pi 将其标为被阻断；某个评测集有被阻断的配对，报告就暂不发布该集的总体通过率。同样，用量缺失会保留为「不可用」，把它当成零会让成本统计失真。

@pi packages/evals/README.md#L94-L105

## 用官方规划函数算一遍：两个任务、两次重复会启动几次？

用上文固定版本的两个实际用例名 `Create a project prompt template`、`Create a user prompt template`，以及它们在 `it(...)` 中共同使用的名称 `creates, reloads, and invokes /current-time`，组成 Vitest 收集器使用的名称。将它们交给上游的 `parseDiscoveredCases`，再调用 `createTaskPlan(cases, "openai-codex/gpt-5.6-sol", 2)`。模型标识取自上游 README 的命令。这里运行的是创建计划的源码，只在内存里生成任务，不连接模型或启动容器。

| 本地返回的顺序 | 用例 | `runNumber` | 两个相邻任务的 `variant` |
| --- | --- | --- | --- |
| 1、2 | 项目模板 | 1 | `without_docs` → `with_docs` |
| 3、4 | 项目模板 | 2 | `with_docs` → `without_docs` |
| 5、6 | 用户模板 | 1 | `without_docs` → `with_docs` |
| 7、8 | 用户模板 | 2 | `with_docs` → `without_docs` |

返回数组一共有 **8 个任务**，每个用例有 **2 对**预定比较。若项目模板第 2 次重复的 `with_docs` 因基础设施故障缺了结果，用第 1 次的分数补进去就破坏了配对。实际报告会保留这个缺口，并标出哪一个用例、哪一次重复缺哪边。[官方计划函数的回归测试](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/evals/test/plan.test.ts#L25-L35)

### 能复查计划，也能真的运行评测吗？

在已按上游要求装好开发依赖的固定版本仓库，可从 `packages/evals` 运行 `npm test -- test/plan.test.ts`，只检查官方的身份解析、任务数量和交错顺序。这个测试不访问模型。[上游的测试入口](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/evals/package.json#L6-L13)

真的比较模板任务时，要准备 Docker、可用的 provider 凭证及其模型，在上游仓库根目录运行 `npm run eval:docs -w packages/evals -- evals/prompt-templates.docs.eval.ts --provider <提供商> --model <模型> --runs-per-variant 2`。正式运行会构建隔离镜像、校验两边发现相同的用例，并为每一项启动容器。上表只验证计划阶段，未产生模型通过率、费用或耗时。[官方运行说明与前置条件](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/evals/README.md#run-documentation-comparisons)

## 看到一次失败，去哪里找原始证据

Pi 的评测输出目录有三类值得区分的文件。`expected-runs.json` 记录原计划；`observations.jsonl` 记录归一化的观测和遥测；每个运行自己的 `session.jsonl` 保留原始会话。如果模板放错位置，评分对象能告诉你哪项为假，会话能告诉你模型曾读了什么、写了哪里。

运行时的 **telemetry（遥测）** 关注一次操作何时发生、耗时、状态和属性。Pi 的 `StoredSpan` 类型给出了这类记录的字段；一段 trace 可以容纳多次操作。只观察「工具执行很快」，并不足以判断任务做对了，后者仍然需要上面的评分规则。

@pi packages/telemetry/src/index.ts#L30-L53

## 常见问题

::: interview 如果有文档和无文档的运行都满分，还能比较什么？
在这批任务中，成功率暂时没有区分两种条件。仍可比较定义一致的耗时、工具调用数、输入量和任务间波动。若要回答更复杂任务上的成功率问题，需要能区分两组表现的新样本。
:::

::: interview 工具报错一次，整个评测一定失败吗？
评分器衡量最终任务结果，模型可能从一次工具错误中恢复。若运行环境本身出错、因而没有可用得分，Pi 的配对报告另行标记这一对。两种情况在完整轨迹里的特征不同。
:::
