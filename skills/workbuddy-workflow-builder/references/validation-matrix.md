# WorkBuddy workflow validation matrix

Validate the approved 方案合同 through the shortest real user path, the **最短入口**. Every case records all three observations: (1) user message or visible feedback, (2) system/data state, and (3) side-effect cleanliness and recoverability. A process exit code is supporting evidence only; completion requires a user-visible or data-state **业务现象** matching the contract.

| Group | Cases to exercise | Required business observation |
| --- | --- | --- |
| Input | 正常输入; 空输入; missing fields; malformed format; overlong input; repeated input; special characters; localization and case differences. | Clear result or actionable validation message; no unintended output, duplicate action, or secret exposure. |
| 边界 | Minimum, maximum, zero, empty collection, single item, bulk volume, pagination/time limits where applicable, permission boundary, and state transitions. | Correct limit behavior, accurate state, and a recoverable message rather than a partial hidden effect. |
| 错误恢复 | Network failure, API/dependency failure, permission/login failure, missing resource, timeout, duplicate submit, concurrency conflict, and partial success. | Clear error, known final state, safe retry/rollback path, and no dirty or duplicated side effects. |

## Component-specific checks

| Component | Checks |
| --- | --- |
| Skill | Verify name/description discovery, model/manual visibility according to frontmatter, allowed-tools boundary, argument/input behavior, and fork handoff where `context: fork` is selected. |
| Command | Invoke the registered command manually with normal, empty, malformed, and repeated arguments; verify no automatic trigger was accidentally added. |
| Hook | Verify the documented event plus matcher positive and negative cases, command failure behavior, timeout/recovery where configured, and disable/deactivate behavior. On Windows, verify the command is Git-Bash compatible. |
| Agent | Verify specialization, tool limits, isolation or long-context handoff only when selected, and that the main flow receives an actionable final result. |
| MCP | Verify connection/auth failure without literal secrets, tool discovery/use, dependency loss recovery, and that existing/local capability was not duplicated. |
| Composite public entry | Start from exactly one approved public entry; prove hidden MCP/Agent roles are not separately advertised. Remove each component in review to confirm it is independently necessary. |

## Package-to-handoff sequence

1. **Static/package**: validate lowercase kebab-case names; plugin paths stay under the root; `.codebuddy-plugin/plugin.json` is used; no `.workbuddy-plugin/` or `.codex-plugin/`; parse JSON/YAML; scan for real secret values and unsupported substitutions.
2. **CLI/load**: run the embedded CLI’s `plugin validate` and a `--plugin-dir` load check appropriate to the approved component. Record warnings and confirm registered components, not just a zero exit code.
3. **Trigger**: exercise the 最短入口 as a real user would. For a Hook, exercise its event instead of inventing a manual entry.
4. **Business**: compare the resulting file, message, or data state against the final business result; read back every generated file and verify expected location, format, and content.
5. **Handoff**: state type, rationale, install, trigger, use, success evidence, and deactivate/uninstall. Confirm deactivate/uninstall removes the active behavior without silently deleting unapproved data; state retained data and recovery conditions.

For each row in the matrix, the test record must name the input, expected user feedback, expected state, expected side-effect cleanliness/recovery, actual observations, and evidence location. A successful command, HTTP status, or test runner alone never satisfies the business check.
