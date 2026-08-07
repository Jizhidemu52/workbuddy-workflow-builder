# WorkBuddy workflow requirements contract

This contract turns a request into an auditable build decision before files are generated. It is self-contained: it does not call or depend on `grill-me` or `grilling` at runtime.

## 方案合同

Create exactly these eleven first-stage fields. A field is complete only when it contains an observable value, a known boundary, or an explicit user decision—not a slogan.

1. **最终结果**: the business outcome and the user-visible/data-state evidence that proves it.
2. **选定组件**: each selected Skill, Command, Hook, Agent, or MCP component and its necessary role.
3. **未选组件及原因**: every considered component that is excluded, with its rejection reason.
4. **触发/事件**: the shortest verified native trigger or lifecycle event, including whether it is automatic or manual.
5. **输入**: source, required fields, formats, limits, and ownership of each input.
6. **输出**: destination, format, naming, and consumer of every result.
7. **权限/密钥**: least required capabilities, approval boundary, secret source, and the fact that literal credentials are never written.
8. **文件清单**: every file to create or modify under the approved plugin root.
9. **测试计划**: normal, empty/missing, boundary, and failure/recovery checks with expected observations.
10. **风险/假设**: unresolved facts, version limits, external dependencies, destructive effects, and rollback.
11. **公开入口**: exactly the public Skill/Command entry when one is needed; a pure Hook has no invented manual entry.

## Interview order and frontier

Use the following priority order, but do not batch it into a questionnaire: **最终结果**, **触发方式**, **输入来源**, **输出位置/格式**, **操作权限**, **成功标准**, **失败/恢复**, **安装范围**. First inspect attachments, the filesystem, the local WorkBuddy runtime, and authoritative documentation. Those are facts to discover, not questions to outsource.

Maintain a dependency-aware design tree. A decision may be asked only when its prerequisites are settled: for example, component choice waits for outcome and trigger; write permission waits for output location; an MCP decision waits for the external capability and its authentication boundary. Recompute the open frontier after every answer; ask only one question from it. Facts and user-owned tradeoffs are different: request choices such as whether a report may write to production, but independently verify a documented directory or installed CLI version.

Each turn contains: (1) a one-line component status naming the selected type or saying selection is pending the current decision, (2) a one-line evidence status separating verified facts from pending decisions and stating that no files have been generated when true, (3) the single decision, (4) two or three mutually exclusive options where feasible, (5) a recommendation, and (6) concise impact. Never silently choose an architecture-changing option for the user.

Low-risk defaults are permitted only when they do not alter architecture or side effects, and must be stated in the contract. There is no assumed default for destructive actions, real credentials, external writes, payments/messages, production data, irreversible effects, or broad permissions. For destructive or production cleanup, exact scope, explicit authorization/confirmation, recovery/rollback, and idempotent repeated execution are all contract gates; ask for them one decision at a time and generate nothing until all are settled.

## 停止追问 and confirmation

`停止追问` is true when the outcome, trigger, inputs and outputs, permissions/secrets, failure/recovery behavior, and business success evidence are known. A clear request that already supplies these facts receives no ceremonial question. If conversation cannot settle a choice, propose the smallest safe prototype or runtime check; resolve only the decisions that depend on that result, then recompute the frontier.

After summarizing the completed 方案合同, request **exactly one explicit user confirmation** before generating files. Do not create files before that gate. After confirmation, do not repeat the interview unless a new dependency becomes unknown.

## One-question example

User: “帮我自动处理报告。”

Assistant turn 1: “要决定触发方式: 报告应由 (A) 你手动启动、(B) 写入某类文件后自动运行，还是 (C) 定时/外部系统触发？推荐先选 A，影响是可先避免未经批准的自动写入。”

User: “手动启动，读取 `sales.csv`，同目录生成 Markdown。”

Assistant turn 2: “输出是否可以覆盖同名已有 Markdown，还是必须失败并保留原文件？推荐失败并提示改名，影响是避免静默数据丢失。”

After the overwrite/recovery and success evidence are settled, the predicate is true: stop asking rather than asking the remaining priority items ceremonially, summarize the eleven fields, and request the one confirmation.
