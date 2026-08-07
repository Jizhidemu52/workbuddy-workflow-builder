# WorkBuddy 工作流构建器

这是一个安装到 Codex 的 Skill。它根据需求选择最合适的 WorkBuddy 实现方式（Skill、Hook、Agent、MCP、Command 或组合），并生成可安装到 WorkBuddy 的文件包。

## 包含内容

- 需求澄清与组件决策规则
- WorkBuddy 插件目录和组件规范
- 可复用的脚手架与验证脚本
- 面向安全、触发方式和交付说明的检查清单

## 在 Codex 中使用

将 `skills/workbuddy-workflow-builder` 安装或复制到你的 Codex Skill 目录：

```text
~/.codex/skills/workbuddy-workflow-builder
```

随后在 Codex 中输入：

```text
$workbuddy-workflow-builder 为我制作一个 WorkBuddy 工作流：……
```

也可以直接用自然语言描述需求。Skill 会先在必要时逐项追问，然后输出最小、可验证、可安装的 WorkBuddy 包，并说明类型、触发方式和安装方法。

## Skill 信息

- 内部标识：`workbuddy-workflow-builder`
- 中文名称：WorkBuddy 工作流构建器
- 目标平台：Codex（用于生成 WorkBuddy 工件）

本仓库仅包含 Codex Skill 本体；它不是一个可直接安装的 WorkBuddy 插件。
