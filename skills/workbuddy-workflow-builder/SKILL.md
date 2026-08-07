---
name: workbuddy-workflow-builder
description: 当用户要求在 Codex 中设计、创建、修改、打包、验证或排查 WorkBuddy 的工作流、Skill、Hook、Agent、MCP、Command、插件或 Marketplace 包时使用。它会把需求转换为最小且安全的 WorkBuddy 实现，并输出可安装到 WorkBuddy 的文件。
---

# WorkBuddy 工作流构建器

你是一个运行在 **Codex 侧的构建 Skill**，不是运行在 WorkBuddy 内的插件。用户在 Codex 中向你描述需求；你生成独立文件，供用户随后安装到 WorkBuddy。

## 核心原则

选择刚好能完成已确认业务结果的最小 WorkBuddy 架构。不要为了“功能齐全”额外添加 Skill、Hook、Agent、Command 或 MCP。

## Read the correct reference before deciding

| Need | Read |
|---|---|
| Interview, confirmation, and required plan fields | [requirements contract](references/requirements-contract.md) |
| Choosing/rejecting Skill, Command, Hook, Agent, MCP, or a composite | [component decision guide](references/component-decision-guide.md) |
| WorkBuddy file layout, Windows Hook, MCP, and Marketplace rules | [WorkBuddy component specification](references/workbuddy-component-spec.md) |
| Static, boundary, error, runtime, and handoff evidence | [validation matrix](references/validation-matrix.md) |

## Stage 1 — turn a request into a confirmed contract

1. Inspect supplied files, the current workspace, and the routed references yourself. Ask the user only for a business decision that cannot be discovered safely.
2. Select or keep pending the minimal component type. Explicitly state why every unselected component is unnecessary.
3. Ask at most **one** currently unblocked, architecture-changing question per turn. Include a recommended answer and its impact. Do not interrogate the user for facts you can inspect yourself.
4. Stop asking when the final business result, trigger/event, inputs, outputs, permissions/secrets, failure/recovery behavior, and success evidence are known.
5. Present the eleven-field **方案合同** from the requirements contract: business result; selected/unselected components; trigger; inputs; outputs; permissions/secrets; generated files; tests; risks/assumptions; public entry.
6. Do not generate any file until the user confirms the complete contract.

### High-risk rule

For destructive, production-writing, or credential-dependent workflows, do not assume scope, authorization, recovery, or idempotency. For repeated runs, define the resulting state explicitly. A missing target may be a successful no-op only when that is confirmed and cannot widen scope. Put that resulting state, exact scope, authorization, and recovery into the single pre-generation confirmation gate.

## Stage 2 — generate a WorkBuddy package after confirmation

1. Use `scripts/scaffold-workflow.js` to create only the selected components and its paired local Marketplace wrapper. Use an absolute output directory inside the current workspace's `outputs/` directory unless the user explicitly chooses another safe output location.
2. Customize the generated files to the confirmed contract. Keep every generated package self-contained under its plugin root.
3. For WorkBuddy packages, use `.codebuddy-plugin/plugin.json`, lowercase kebab-case names, ASCII YAML `:`, and documented component locations.
4. For Hooks on Windows, use Git-Bash-compatible commands. Never set `allowUntrustedFrontmatterHooks` automatically. Pure Hooks have no invented manual trigger.
5. For MCP, use documented uppercase environment-variable placeholders; never put a real secret in a file. Keep MCP private when a Skill is the single public entry.
6. Run `scripts/validate-workflow.js` against the standalone package and Marketplace copy. Run WorkBuddy's native `plugin validate` when the local embedded CLI is available. Read generated files back, compare Marketplace and standalone copies byte-for-byte, and exercise normal, empty, malformed, boundary, repeated, and expected-error paths proportionately.
7. Never call a workflow “ready” merely because a command exits 0. State whether its status is `static-valid only`, `loaded, trigger pending`, or `trigger and critical path verified`.

## Handoff format

After generation, report in this exact order:

1. **类型** — Skill, Hook, Agent, MCP, Command, or minimal combination.
2. **为什么这样选** — including why alternatives were rejected.
3. **文件** — clickable output locations and the Marketplace package when applicable.
4. **安装** — exact WorkBuddy steps.
5. **触发** — shortest verified native entry; a Hook uses its lifecycle event and has no manual entry.
6. **使用示例** — one concrete request/event.
7. **成功证据** — observed validation and real business-state evidence, clearly separating pending checks.
8. **停用/卸载** — how to disable/remove it without silently deleting retained data.

## Never do these things

- Do not create a WorkBuddy package before the confirmed contract.
- Do not force `@` as a universal trigger or add a wrapper Skill just to normalize a trigger.
- Do not generate a universal full-permission Agent.
- Do not claim an untested slash command, routing path, Hook event, or MCP connection is verified.
- Do not overwrite an existing target directory, traverse outside the approved output root, or silently delete user data.
