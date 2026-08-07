'use strict';

// This validator deliberately accepts only a small, inert frontmatter subset.
// It never loads YAML, executes substitutions, or follows filesystem links.
const fs = require('node:fs');
const path = require('node:path');

const COMPONENT_ORDER = ['Skill', 'Command', 'Hook', 'Agent', 'MCP'];
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TEXT_EXTENSIONS = new Set(['.md', '.markdown', '.json', '.js', '.cjs', '.mjs', '.txt', '.yaml', '.yml']);

function issue(code, relativePath, message) {
  return { code, path: relativePath.replaceAll('\\', '/'), message };
}

function sortIssues(items) {
  return items.sort((left, right) => {
    for (const key of ['code', 'path', 'message']) {
      if (left[key] < right[key]) return -1;
      if (left[key] > right[key]) return 1;
    }
    return 0;
  });
}

function validName(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 64 && NAME_RE.test(value);
}

function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

function scalar(value) {
  const trimmed = value.trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Parse only the first, document-leading frontmatter block.  The returned
 * object is always { ok, data, hasHooks, issues } for string input; issues
 * contain deterministic parser codes and never execute YAML features.
 */
function parseFrontmatter(text) {
  if (typeof text !== 'string') throw new TypeError('parseFrontmatter text must be a string.');
  const result = { ok: false, data: {}, hasHooks: false, issues: [] };
  if (!/^---\r?\n/.test(text)) {
    result.issues.push({ code: 'MISSING', message: 'First frontmatter block must begin with ---.' });
    return result;
  }
  const lines = text.split(/\r?\n/);
  let close = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index] === '---') { close = index; break; }
  }
  if (close === -1) {
    result.issues.push({ code: 'UNCLOSED', message: 'First frontmatter block is not closed.' });
    return result;
  }
  const seen = new Set();
  for (let index = 1; index < close; index += 1) {
    const line = lines[index];
    if (line.includes('：')) {
      result.issues.push({ code: 'FULLWIDTH_COLON', message: `Line ${index + 1} uses a full-width colon.` });
    }
    if (line.trim() === '' || /^\s/.test(line)) continue;
    if (line.includes('：')) continue;
    const match = /^([A-Za-z][A-Za-z0-9_-]*):(.*)$/.exec(line);
    if (!match) {
      result.issues.push({ code: 'INVALID_LINE', message: `Line ${index + 1} must use an ASCII key: value form.` });
      continue;
    }
    const key = match[1];
    if (seen.has(key)) {
      result.issues.push({ code: 'DUPLICATE_KEY', message: `Duplicate top-level key: ${key}.` });
      continue;
    }
    seen.add(key);
    result.data[key] = scalar(match[2]);
    if (key === 'hooks') result.hasHooks = true;
  }
  result.ok = result.issues.length === 0;
  return result;
}

function placeholder(value) {
  return /^\$\{[A-Z][A-Z0-9_]*(?::-[^}]*)?\}$/.test(value.trim());
}

function runtimeExpression(value) {
  return /^\$\{[^{}\r\n]+\}(?:[`'"\)\]\},;.]+)?$/.test(value.trim());
}

function safeSecretValue(value) {
  const trimmed = value.trim().replace(/^['"]|['"]$/g, '');
  if (!trimmed || runtimeExpression(trimmed) || /^<[^>]*>$/.test(trimmed)) return false;
  return !/^(?:redacted|example|example-value|your[-_ ]?(?:token|key|secret|password)|none|null)$/i.test(trimmed);
}

function secretPreview(type) {
  const prefixes = {
    'OpenAI-style token': 'sk-…',
    'GitHub token': 'gh…',
    'GitLab token': 'glpat-…',
    'AWS access key': 'AKIA/ASIA…',
    'Bearer token': 'Bearer …',
    'private key': '-----BEGIN …',
    assignment: 'value …',
  };
  return prefixes[type] || 'value …';
}

function findSecretLiterals(text) {
  if (typeof text !== 'string') throw new TypeError('findSecretLiterals text must be a string.');
  const matches = [];
  const add = (type, index) => matches.push({ type, preview: secretPreview(type), index });
  const patterns = [
    ['private key', /-----BEGIN(?: [A-Z]+)? PRIVATE KEY-----/g],
    ['OpenAI-style token', /\bsk-[A-Za-z0-9_-]{20,}\b/g],
    ['AWS access key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
    ['GitHub token', /\bghp_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b/g],
    ['GitLab token', /\bglpat-[A-Za-z0-9_-]{12,}\b/g],
  ];
  for (const [type, expression] of patterns) {
    let match;
    while ((match = expression.exec(text)) !== null) add(type, match.index);
  }
  const bearer = /\bBearer\s+([^\s,;]+)/gi;
  let bearerMatch;
  while ((bearerMatch = bearer.exec(text)) !== null) {
    if (safeSecretValue(bearerMatch[1]) && bearerMatch[1].length >= 8) add('Bearer token', bearerMatch.index);
  }
  const assignment = /\b(api[_-]?key|token|password|secret|access[_-]?key)\s*[:=]\s*([^\s]+)/gi;
  let assignmentMatch;
  while ((assignmentMatch = assignment.exec(text)) !== null) {
    if (safeSecretValue(assignmentMatch[2]) && assignmentMatch[2].replace(/^['"]|['"]$/g, '').length >= 8) add('assignment', assignmentMatch.index);
  }
  const unique = new Map();
  for (const match of matches) unique.set(`${match.index}\0${match.type}`, match);
  return [...unique.values()]
    .sort((a, b) => a.index - b.index || a.type.localeCompare(b.type))
    .map(({ type, preview }) => ({ type, preview }));
}

function externalReference(reference) {
  return /^(?:https?:|mailto:|data:)/i.test(reference) || reference.startsWith('#') || placeholder(reference);
}

function normalizeReference(reference) {
  let target = reference.trim();
  if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1);
  target = target.split(/[?#]/, 1)[0];
  try { return decodeURIComponent(target); } catch { return target; }
}

function markdownReferences(text) {
  const refs = [];
  const expression = /!?\[[^\]]*\]\(([^)]+)\)/g;
  let match;
  while ((match = expression.exec(text)) !== null) {
    const raw = match[1].trim();
    refs.push(raw.startsWith('<') ? raw.split('>')[0] + '>' : raw.split(/\s+/, 1)[0]);
  }
  return refs;
}

function isBinary(buffer) {
  return buffer.includes(0);
}

function hookHasAction(value) {
  if (Array.isArray(value)) return value.some(hookHasAction);
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, child]) => (
    ['command', 'action', 'run', 'script'].includes(key) && typeof child === 'string' && child.trim() !== ''
  ) || hookHasAction(child));
}

function usableMcpServer(server) {
  if (!server || typeof server !== 'object' || Array.isArray(server)) return false;
  const command = typeof server.command === 'string' && server.command.trim() !== '';
  const url = typeof server.url === 'string' && server.url.trim() !== '';
  if (server.type === undefined) return command || url;
  if (server.type === 'stdio') return command;
  if (['http', 'sse', 'remote'].includes(server.type)) return url;
  return false;
}

function validateWorkflow(root) {
  if (typeof root !== 'string' || root.trim() === '') throw new TypeError('validateWorkflow root must be a nonempty path string.');
  const errors = [];
  const warnings = [];
  const addError = (code, relativePath, message) => errors.push(issue(code, relativePath, message));
  const addWarning = (code, relativePath, message) => warnings.push(issue(code, relativePath, message));
  const rootPath = path.resolve(root);
  let rootStat;
  try { rootStat = fs.lstatSync(rootPath); } catch {
    throw new TypeError('validateWorkflow root must name an existing directory.');
  }
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new TypeError('validateWorkflow root must name a real directory.');
  const rootReal = fs.realpathSync(rootPath);
  const files = [];
  const directories = new Set(['']);

  function enumerate(current, relative) {
    let entries;
    try { entries = fs.readdirSync(current, { withFileTypes: true }); } catch {
      addError('E_PATH_ESCAPE', relative || '.', 'Package path cannot be read safely.');
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const nextRelative = relative ? `${relative}/${entry.name}` : entry.name;
      const nextPath = path.join(current, entry.name);
      let stat;
      try { stat = fs.lstatSync(nextPath); } catch {
        addError('E_PATH_ESCAPE', nextRelative, 'Package entry cannot be inspected safely.');
        continue;
      }
      if (stat.isSymbolicLink()) {
        addError('E_PATH_ESCAPE', nextRelative, 'Symlink or junction entries are not allowed in a self-contained package.');
      } else if (stat.isDirectory()) {
        directories.add(nextRelative);
        enumerate(nextPath, nextRelative);
      } else if (stat.isFile()) {
        files.push(nextRelative);
      }
    }
  }
  enumerate(rootPath, '');
  files.sort();
  const fileSet = new Set(files);

  function inspectReference(rawReference, ownerRelative, resolutionBase = path.dirname(path.join(rootPath, ownerRelative))) {
    if (typeof rawReference !== 'string') return;
    const raw = rawReference.trim();
    if (!raw || externalReference(raw)) return;
    const normalized = normalizeReference(raw);
    if (!normalized || externalReference(normalized)) return;
    const target = path.resolve(resolutionBase, normalized);
    if (!isInside(rootPath, target)) {
      addError('E_PATH_ESCAPE', ownerRelative, `Reference escapes package root: ${raw}.`);
      return;
    }
    try {
      const stat = fs.lstatSync(target);
      if (stat.isSymbolicLink()) {
        addError('E_PATH_ESCAPE', ownerRelative, `Reference targets a symlink or junction: ${raw}.`);
        return;
      }
      const real = fs.realpathSync(target);
      if (!isInside(rootReal, real)) {
        addError('E_PATH_ESCAPE', ownerRelative, `Reference resolves outside package root: ${raw}.`);
      }
    } catch (error) {
      if (error && error.code === 'ENOENT') addError('E_REFERENCE_MISSING', ownerRelative, `Referenced in-root path is missing: ${raw}.`);
      else addError('E_PATH_ESCAPE', ownerRelative, `Reference cannot be inspected safely: ${raw}.`);
    }
  }

  const manifestRelative = '.codebuddy-plugin/plugin.json';
  let manifest = null;
  if (!fileSet.has(manifestRelative)) {
    addError('E_MANIFEST_MISSING', manifestRelative, 'Required .codebuddy-plugin/plugin.json is missing.');
  } else {
    const manifestText = fs.readFileSync(path.join(rootPath, manifestRelative), 'utf8');
    try {
      manifest = JSON.parse(manifestText);
      if (!manifest || Array.isArray(manifest) || typeof manifest !== 'object') {
        addError('E_MANIFEST_JSON', manifestRelative, 'Manifest must be a JSON object.');
        manifest = null;
      }
    } catch {
      addError('E_MANIFEST_JSON', manifestRelative, 'Manifest is not valid JSON.');
    }
    for (const finding of findSecretLiterals(manifestText)) addError('E_SECRET_LITERAL', manifestRelative, `Probable ${finding.type} literal detected (redacted: ${finding.preview}).`);
  }
  if (manifest) {
    if (!validName(manifest.name) || manifest.name !== path.basename(rootPath)) {
      addError('E_NAME_INVALID', manifestRelative, 'Manifest name must be lowercase kebab-case, <=64 characters, and match the plugin-root basename.');
    }
    for (const key of ['skills', 'commands', 'agents', 'hooks', 'mcpServers']) {
      if (typeof manifest[key] === 'string') inspectReference(manifest[key], manifestRelative, rootPath);
    }
  }

  const components = new Set();
  const publicEntries = [];
  function componentMarkdown(relative, kind, name, requiredFields) {
    const full = path.join(rootPath, relative);
    let text;
    try { text = fs.readFileSync(full, 'utf8'); } catch { addError('E_COMPONENT_EMPTY', relative, `${kind} definition cannot be read.`); return; }
    if (text.length === 0) { addError('E_COMPONENT_EMPTY', relative, `${kind} definition is empty.`); return; }
    const parsed = parseFrontmatter(text);
    for (const parserIssue of parsed.issues) {
      if (parserIssue.code === 'FULLWIDTH_COLON') addError('E_FULLWIDTH_YAML_COLON', relative, parserIssue.message);
      addError('E_FRONTMATTER', relative, parserIssue.message);
    }
    if (parsed.ok && requiredFields.some((field) => !parsed.data[field])) {
      addError('E_FRONTMATTER', relative, `${kind} frontmatter requires ${requiredFields.join(' and ')}.`);
    }
    if (parsed.ok && parsed.data.name && (!validName(parsed.data.name) || parsed.data.name !== name)) {
      addError('E_NAME_INVALID', relative, `${kind} frontmatter name must match its lowercase kebab-case component name.`);
    }
    if (parsed.ok && (kind === 'Skill' || kind === 'Agent') && parsed.hasHooks) {
      addWarning('W_UNTRUSTED_FRONTMATTER_HOOK', relative, 'The validator does not enable allowUntrustedFrontmatterHooks; user policy remains required.');
    }
    for (const reference of markdownReferences(text)) inspectReference(reference, relative);
    for (const finding of findSecretLiterals(text)) addError('E_SECRET_LITERAL', relative, `Probable ${finding.type} literal detected (redacted: ${finding.preview}).`);
    return parsed;
  }

  if (directories.has('skills')) {
    const skillDirectories = [...directories].filter((relative) => path.dirname(relative).replaceAll('\\', '/') === 'skills');
    if (skillDirectories.length === 0) addError('E_COMPONENT_EMPTY', 'skills', 'Skill directory has no usable Skill definition.');
    for (const skillDirectory of skillDirectories.sort()) {
      const name = path.basename(skillDirectory);
      const relative = `${skillDirectory}/SKILL.md`;
      if (!fileSet.has(relative)) {
        addError('E_COMPONENT_EMPTY', skillDirectory, 'Skill directory has no SKILL.md definition.');
        continue;
      }
      if (!validName(name)) addError('E_NAME_INVALID', skillDirectory, 'Skill directory name must be lowercase kebab-case and <=64 characters.');
      const parsed = componentMarkdown(relative, 'Skill', name, ['name', 'description']);
      if (parsed !== undefined) components.add('Skill');
      const userInvocable = parsed && parsed.ok ? parsed.data['user-invocable'] : undefined;
      if (parsed && parsed.ok && parsed.data.name && parsed.data.description
        && String(userInvocable === undefined ? 'true' : userInvocable).toLowerCase() !== 'false') {
        publicEntries.push(`skill:${name}`);
      }
    }
  }

  if (directories.has('commands')) {
    const commandFiles = files.filter((relative) => path.dirname(relative).replaceAll('\\', '/') === 'commands' && path.extname(relative).toLowerCase() === '.md');
    if (commandFiles.length === 0) addError('E_COMPONENT_EMPTY', 'commands', 'Command directory has no usable Markdown definition.');
    for (const relative of commandFiles) {
      const name = path.basename(relative, '.md');
      if (!validName(name)) addError('E_NAME_INVALID', relative, 'Command filename must be lowercase kebab-case and <=64 characters.');
      const parsed = componentMarkdown(relative, 'Command', name, ['description']);
      if (parsed !== undefined) components.add('Command');
      publicEntries.push(`command:${name}`);
    }
  }

  if (directories.has('agents')) {
    const agentFiles = files.filter((relative) => path.dirname(relative).replaceAll('\\', '/') === 'agents' && path.extname(relative).toLowerCase() === '.md');
    if (agentFiles.length === 0) addError('E_COMPONENT_EMPTY', 'agents', 'Agent directory has no usable Markdown definition.');
    for (const relative of agentFiles) {
      const name = path.basename(relative, '.md');
      if (!validName(name)) addError('E_NAME_INVALID', relative, 'Agent filename must be lowercase kebab-case and <=64 characters.');
      const parsed = componentMarkdown(relative, 'Agent', name, ['name', 'description']);
      if (parsed !== undefined) components.add('Agent');
    }
  }

  if (directories.has('hooks')) {
    const relative = 'hooks/hooks.json';
    if (!fileSet.has(relative)) {
      addError('E_COMPONENT_EMPTY', 'hooks', 'Hook directory has no hooks.json definition.');
    } else {
      const content = fs.readFileSync(path.join(rootPath, relative), 'utf8');
      let hooks;
      try { hooks = content.length === 0 ? null : JSON.parse(content); } catch { hooks = null; }
      if (!hooks || typeof hooks !== 'object' || Array.isArray(hooks) || Object.keys(hooks).length === 0 || Object.hasOwn(hooks, '__CONFIRMED_EVENT_REQUIRED__') || !hookHasAction(hooks)) {
        addError('E_COMPONENT_EMPTY', relative, 'Hook definition is empty, inert, or lacks a documented event/action.');
      } else {
        components.add('Hook');
      }
      for (const finding of findSecretLiterals(content)) addError('E_SECRET_LITERAL', relative, `Probable ${finding.type} literal detected (redacted: ${finding.preview}).`);
    }
  }

  if (fileSet.has('.mcp.json')) {
    const relative = '.mcp.json';
    const content = fs.readFileSync(path.join(rootPath, relative), 'utf8');
    let mcp;
    try { mcp = content.length === 0 ? null : JSON.parse(content); } catch { mcp = null; }
    if (!mcp || typeof mcp !== 'object' || Array.isArray(mcp) || !mcp.mcpServers || typeof mcp.mcpServers !== 'object' || Array.isArray(mcp.mcpServers) || Object.keys(mcp.mcpServers).length === 0 || !Object.values(mcp.mcpServers).every(usableMcpServer)) {
      addError('E_COMPONENT_EMPTY', relative, 'MCP definition is empty or lacks a nonempty mcpServers object.');
    } else {
      components.add('MCP');
    }
    for (const finding of findSecretLiterals(content)) addError('E_SECRET_LITERAL', relative, `Probable ${finding.type} literal detected (redacted: ${finding.preview}).`);
  }

  for (const relative of files) {
    const extension = path.extname(relative).toLowerCase();
    if (!TEXT_EXTENSIONS.has(extension)) continue;
    if ([manifestRelative, '.mcp.json'].includes(relative) || /^(?:skills|commands|agents|hooks)\//.test(relative)) continue;
    let buffer;
    try { buffer = fs.readFileSync(path.join(rootPath, relative)); } catch { continue; }
    if (isBinary(buffer)) continue;
    const text = buffer.toString('utf8');
    if (extension === '.md' || extension === '.markdown') {
      for (const reference of markdownReferences(text)) inspectReference(reference, relative);
    }
    for (const finding of findSecretLiterals(text)) addError('E_SECRET_LITERAL', relative, `Probable ${finding.type} literal detected (redacted: ${finding.preview}).`);
    if (relative === 'README.md' && /\b(?:verified\s+trigger|trigger\s+verified|tested\s+trigger|ready\s+to\s+use)\b/i.test(text) && !/^Runtime-Evidence:\s*verified\s*$/mi.test(text)) {
      addWarning('W_TRIGGER_UNVERIFIED', relative, 'README claims a trigger is verified, tested, or ready without Runtime-Evidence: verified.');
    }
  }

  publicEntries.sort();
  if (publicEntries.length > 1) addError('E_PUBLIC_ENTRY_MULTIPLE', '.', 'A package may expose only one public Skill or Command entry.');
  const ordered = COMPONENT_ORDER.filter((name) => components.has(name));
  const type = ordered.length === 0 ? 'Unknown' : ordered.length === 1 ? `${ordered[0]}-only` : ordered.join('+');
  sortIssues(errors);
  sortIssues(warnings);
  return { ok: errors.length === 0, errors, warnings, type, publicEntries, files };
}

function cli(argv) {
  if (argv.length !== 1 || !argv[0]) {
    process.stderr.write('Usage: node validate-workflow.js <plugin-root>\n');
    return 2;
  }
  let result;
  try { result = validateWorkflow(argv[0]); } catch {
    process.stderr.write('Invalid plugin root.\n');
    return 2;
  }
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  return result.ok ? 0 : 1;
}

if (require.main === module) process.exitCode = cli(process.argv.slice(2));

module.exports = { validateWorkflow, parseFrontmatter, findSecretLiterals };
