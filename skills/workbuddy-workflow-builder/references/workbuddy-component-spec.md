# WorkBuddy component specification

## Evidence and scope

Verified on this local Windows environment: WorkBuddy desktop is **5.3.8** at `C:\Users\Administrator\AppData\Local\Programs\WorkBuddy\WorkBuddy.exe`; user data root is `C:\Users\Administrator\.workbuddy`; existing user Skills are under `C:\Users\Administrator\.workbuddy\skills`. The embedded CLI is `C:\Users\Administrator\AppData\Local\Programs\WorkBuddy\resources\app.asar.unpacked\cli\bin\codebuddy`, and `node "<that embedded CLI path>" --version` returned **2.115.0**.

These facts describe that installation and version, not an unbounded compatibility promise. User-provided prose mentions `.workbuddy-plugin/` and `.claude-plugin/` compatibility, but observed installed plugins and `plugin validate` use `.codebuddy-plugin/plugin.json`. For WorkBuddy plugin output, the authoritative decision is therefore **`.codebuddy-plugin/plugin.json` only**; never generate `.workbuddy-plugin/` or `.codex-plugin/`.

## Root layout and manifests

All component paths are inside the plugin root unless an explicitly labeled local-environment CLI path appears below.

| Component | Evidenced default location and required form |
| --- | --- |
| Plugin manifest | `.codebuddy-plugin/plugin.json`; `name` is required when a manifest exists and must be lowercase kebab-case. Generate `name` and `description` even where sources disagree about optionality. |
| Skill | `skills/<lowercase-kebab-case>/SKILL.md`; a directory containing `SKILL.md`. |
| Command | `commands/<lowercase-kebab-case>.md`; a Markdown command file. |
| Hook | `hooks/hooks.json`, or a documented inline `hooks` object in plugin manifest. |
| Agent | `agents/<lowercase-kebab-case>.md`; Markdown with frontmatter and role instructions. |
| MCP | `.mcp.json`, or a documented inline `mcpServers` object in plugin manifest. |
| Marketplace manifest | Marketplace root `.codebuddy-plugin/marketplace.json`; each plugin entry’s `source` is a relative path such as `./plugins/example`, as evidenced by the supplied marketplace document and installed marketplace. |

Components must be siblings of `.codebuddy-plugin/`, never nested inside it. Custom component paths in `plugin.json` are relative to the plugin root and begin `./`. Marketplace source is likewise a relative marketplace path, not a path that escapes a cached plugin.

## Skill and Agent frontmatter

Skill frontmatter documents these fields: `name`, `description`, `allowed-tools`, `disable-model-invocation`, `user-invocable`, `context: fork`, `agent`, `model`, and Skill-scoped `hooks`. Always generate both `name` and `description`; use ASCII YAML punctuation such as `description:` rather than a full-width colon. `allowed-tools` is an allowlist. `disable-model-invocation: true` makes a Skill manual-only; `user-invocable: false` hides it from the user menu. `agent` and `model` apply only with `context: fork`.

`context: fork` runs a Skill in an isolated subagent context without conversation history. Its frontmatter Hooks apply only to that fork lifecycle; supplied sources say `Stop` is rewritten to `SubagentStop`. Agent files live under `agents/`; supported plugin-Agent fields include `name`, `description`, `model`, `effort`, `maxTurns`, `tools`, `disallowedTools`, `skills`, `memory`, `background`, and `isolation` (`worktree` is the stated valid isolation value). Sources conflict on generic Agent `mcpServers`/`permissionMode`; plugin-specific reference says plugin Agents do not support them, so do not generate either for a plugin Agent.

Supported substitutions include `${CODEBUDDY_PLUGIN_ROOT}`, `${CODEBUDDY_PLUGIN_DATA}`, `${CODEBUDDY_PROJECT_DIR}`, `${CODEBUDDY_SKILL_DIR}`, `${CODEBUDDY_SESSION_ID}`, and documented uppercase environment-variable forms such as `${MY_ENV_VAR}` and `${MY_ENV_VAR:-default}`. Use a substitution only in the documented applicable source context; for example `${CODEBUDDY_SKILL_DIR}` is the current Skill directory, while plugin-root/data variables are plugin-source variables. Compatibility `CLAUDE_*` aliases are documented, but WorkBuddy output prefers the `CODEBUDDY_*` names.

## Hooks and MCP security

Hook configuration names a supported event and, where supported, a case-sensitive regular-expression `matcher`; `PreToolUse` and `PostToolUse` accept tool-name matchers. Do not invent events or matcher semantics. On Windows, Hook command actions run through Git Bash, not cmd.exe or PowerShell; commands must therefore be Bash-compatible. Invalid Hook definitions are skipped with warnings; Hook command failure/exit handling must be described only after checking the event’s documented behavior.

`allowUntrustedFrontmatterHooks` defaults to false for non-built-in Skill/Agent frontmatter Hooks. Never enable it automatically and never modify user settings to enable it. Plugin `hooks/hooks.json` is a separate enable-on-plugin path and is not governed by that frontmatter gate; treat it as an intentional automatic side effect and validate it explicitly.

MCP configuration uses `mcpServers` with documented transport fields. Put secrets in environment variables or documented substitutions such as `${API_TOKEN}`; do not write literal credentials. Project-scope MCP connection approval is a user/security boundary, not a default. Prefer an existing MCP when it already supplies the needed external capability.

## Exact local CLI commands

The desktop executable launches the WorkBuddy application; it is not the embedded CLI. The following are absolute local-environment examples, quoted for Windows paths. They do not claim a bare `workbuddy` command exists.

```powershell
node "C:\Users\Administrator\AppData\Local\Programs\WorkBuddy\resources\app.asar.unpacked\cli\bin\codebuddy" --version
node "C:\Users\Administrator\AppData\Local\Programs\WorkBuddy\resources\app.asar.unpacked\cli\bin\codebuddy" --plugin-dir "C:\absolute\path\to\plugin-root"
node "C:\Users\Administrator\AppData\Local\Programs\WorkBuddy\resources\app.asar.unpacked\cli\bin\codebuddy" plugin validate "C:\absolute\path\to\plugin-root"
```

The first command is verified for this environment. `--plugin-dir` and `plugin validate` syntax come from the supplied WorkBuddy/CodeBuddy documentation and must be executed against the target plugin before a completion claim.
